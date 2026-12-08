import { 
  collection, 
  doc, 
  runTransaction, 
  getDocs, 
  query, 
  orderBy, 
  where 
} from 'firebase/firestore';
import { db } from './firebase';
import { logActivity } from './activityLogger';

export type ReturnReason = 'damaged' | 'wrong_item' | 'customer_changed_mind' | 'other';

export interface ReturnItemRequest {
  productId: string;
  productName: string;
  quantity: number; // Quantity to return in this transaction (> 0)
  unitPrice: number;
  restock: boolean; // default true, false if damaged and chosen not to restock
}

export interface SaleItemData {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number;
  returnedQty?: number;
}

export interface ReturnResult {
  success: boolean;
  warnings: string[];
  refundAmount: number;
  status: 'completed' | 'partially_returned' | 'fully_returned';
}

export interface DeleteResult {
  success: boolean;
  warnings: string[];
  restoredItems: Array<{ productName: string; quantity: number }>;
}

export interface ProcessReturnParams {
  saleId: string;
  itemsToReturn: ReturnItemRequest[];
  reason: ReturnReason;
  reasonNote?: string;
  user: {
    uid: string;
    name: string;
    role?: string;
  };
}

export interface DeleteSaleParams {
  saleId: string;
  reason: string;
  user: {
    uid: string;
    name: string;
    role?: string;
  };
}

/**
 * Normalizes sale items whether stored as an items array or as single-item root fields
 */
export const extractSaleItems = (saleData: any): SaleItemData[] => {
  if (Array.isArray(saleData.items) && saleData.items.length > 0) {
    return saleData.items.map((it: any) => ({
      productId: it.productId || it.id || '',
      productName: it.productName || it.name || 'Unnamed Product',
      quantity: Number(it.quantity) || 0,
      unitPrice: Number(it.unitPrice ?? it.price ?? 0),
      unitCost: Number(it.unitCost ?? 0),
      returnedQty: Number(it.returnedQty ?? 0),
    }));
  }
  return [{
    productId: saleData.productId || '',
    productName: saleData.productName || 'Unnamed Product',
    quantity: Number(saleData.quantity) || 0,
    unitPrice: Number(saleData.unitPrice ?? 0),
    unitCost: Number(saleData.unitCost ?? 0),
    returnedQty: Number(saleData.returnedQty ?? 0),
  }];
};

/**
 * Triggers a custom window event so all open views (POS, product tables, inventory)
 * instantly re-render with updated stock numbers without page reload.
 */
export const notifyInventoryUpdated = (details?: Record<string, any>) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('inventory-updated', { detail: details }));
  }
};

/**
 * Atomically processes a full or partial return for a sale.
 * - Re-reads sale inside transaction to ensure not deleted / not already fully returned.
 * - Validates returnable quantity per item.
 * - Restores stock if restock === true (skips deleted products with warning).
 * - Records stock movements for each restocked item.
 * - Adds record to 'returns'.
 * - Updates the sale with returned quantities, status, and adjusted total.
 * - Records audit log.
 */
export const processSaleReturn = async (params: ProcessReturnParams): Promise<ReturnResult> => {
  const { saleId, itemsToReturn, reason, reasonNote, user } = params;

  if (user.role !== 'admin') {
    throw new Error('Unauthorized: Only administrators are permitted to process returns.');
  }

  if (!itemsToReturn || itemsToReturn.length === 0) {
    throw new Error('No items selected for return.');
  }

  // Filter out any 0-quantity items
  const validReturnItems = itemsToReturn.filter(it => it.quantity > 0);
  if (validReturnItems.length === 0) {
    throw new Error('Return quantity must be greater than zero for at least one item.');
  }

  const warnings: string[] = [];
  let calculatedRefund = 0;
  let finalStatus: 'completed' | 'partially_returned' | 'fully_returned' = 'completed';

  await runTransaction(db, async (transaction) => {
    // 1. Re-read the sale inside transaction (Rule: READS FIRST)
    const saleRef = doc(db, 'sales', saleId);
    const saleSnap = await transaction.get(saleRef);

    if (!saleSnap.exists()) {
      throw new Error(`Sale transaction (ID: ${saleId}) was not found.`);
    }

    const saleData = saleSnap.data();

    if (saleData.isDeleted) {
      throw new Error('Cannot process return: This sale transaction has already been deleted.');
    }

    if (saleData.status === 'fully_returned') {
      throw new Error('Cannot process return: This sale has already been fully returned.');
    }

    const existingItems = extractSaleItems(saleData);

    // 2. Validate returnable quantities
    for (const req of validReturnItems) {
      const match = existingItems.find(it => it.productId === req.productId || it.productName === req.productName);
      if (!match) {
        throw new Error(`Item "${req.productName}" is not part of this sale.`);
      }
      const alreadyReturned = match.returnedQty || 0;
      const returnable = match.quantity - alreadyReturned;
      if (req.quantity > returnable) {
        throw new Error(
          `Cannot return ${req.quantity} of "${req.productName}". Only ${returnable} can be returned (${match.quantity} sold, ${alreadyReturned} already returned).`
        );
      }
    }

    // 3. Pre-read all product documents for items to restock (READS FIRST)
    const productReads: Array<{
      req: ReturnItemRequest;
      prodRef: any;
      exists: boolean;
      currentStock: number;
    }> = [];

    for (const req of validReturnItems) {
      if (req.restock && req.productId) {
        const prodRef = doc(db, 'products', req.productId);
        const prodSnap = await transaction.get(prodRef);
        if (prodSnap.exists()) {
          const currentStock = Number(prodSnap.data().stock) || 0;
          productReads.push({ req, prodRef, exists: true, currentStock });
        } else {
          productReads.push({ req, prodRef, exists: false, currentStock: 0 });
          warnings.push(
            `Product "${req.productName}" (ID: ${req.productId}) no longer exists in the catalog. Stock restoration skipped.`
          );
        }
      }
    }

    // 4. PERFORM ALL WRITES (Now all reads are complete)
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    // 4a. Update product stock and write stock movements
    for (const pRead of productReads) {
      if (pRead.exists) {
        const newStock = pRead.currentStock + pRead.req.quantity;
        transaction.update(pRead.prodRef, {
          stock: newStock,
          updatedAt: now,
        });

        const movementRef = doc(collection(db, 'stock_movements'));
        transaction.set(movementRef, {
          productId: pRead.req.productId,
          productName: pRead.req.productName,
          change: pRead.req.quantity,
          reason: 'return',
          saleId,
          previousStock: pRead.currentStock,
          newStock,
          date: todayStr,
          timestamp: now,
          userId: user.uid,
          userName: user.name,
          returnReason: reason,
        });
      }
    }

    // If an item was damaged and restock was false, log damaged loss movement with 0 stock change
    for (const req of validReturnItems) {
      if (!req.restock) {
        const lossMovementRef = doc(collection(db, 'stock_movements'));
        transaction.set(lossMovementRef, {
          productId: req.productId,
          productName: req.productName,
          change: 0,
          damagedLossQty: req.quantity,
          restocked: false,
          reason: 'return_damaged_loss',
          saleId,
          date: todayStr,
          timestamp: now,
          userId: user.uid,
          userName: user.name,
          returnReason: reason,
        });
      }
    }

    // 4b. Calculate refund amount
    const vatRate = Number(saleData.vatRate) || 0;
    let itemsRefundSubtotal = 0;
    for (const req of validReturnItems) {
      itemsRefundSubtotal += (req.unitPrice * req.quantity);
    }
    calculatedRefund = itemsRefundSubtotal * (1 + vatRate / 100);

    // 4c. Update items on sale document
    const updatedItems = existingItems.map(item => {
      const match = validReturnItems.find(
        r => r.productId === item.productId || r.productName === item.productName
      );
      if (match) {
        return {
          ...item,
          returnedQty: (item.returnedQty || 0) + match.quantity,
        };
      }
      return item;
    });

    const totalSold = updatedItems.reduce((sum, it) => sum + it.quantity, 0);
    const totalReturned = updatedItems.reduce((sum, it) => sum + (it.returnedQty || 0), 0);

    if (totalReturned >= totalSold) {
      finalStatus = 'fully_returned';
    } else if (totalReturned > 0) {
      finalStatus = 'partially_returned';
    } else {
      finalStatus = 'completed';
    }

    const previousRefund = Number(saleData.refundAmount) || 0;
    const newTotalRefund = previousRefund + calculatedRefund;
    const originalTotal = Number(saleData.totalPrice) || (itemsRefundSubtotal * (1 + vatRate / 100));
    const newAdjustedTotal = Math.max(0, originalTotal - newTotalRefund);

    // Update sale record
    const saleUpdatePayload: Record<string, any> = {
      items: updatedItems,
      status: finalStatus,
      returnedQty: totalReturned,
      refundAmount: newTotalRefund,
      adjustedTotal: newAdjustedTotal,
      lastReturnedAt: now,
      updatedAt: now,
    };

    // Keep single-item fields in sync if applicable
    if (updatedItems.length === 1) {
      saleUpdatePayload.returnedQty = updatedItems[0].returnedQty || 0;
    }

    transaction.update(saleRef, saleUpdatePayload);

    // 4d. Create record in 'returns' collection
    const returnRef = doc(collection(db, 'returns'));
    const returnPayload = {
      saleId,
      items: validReturnItems.map(i => ({
        productId: i.productId,
        productName: i.productName,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        restocked: i.restock,
      })),
      quantities: validReturnItems.reduce((acc, curr) => {
        acc[curr.productId || curr.productName] = curr.quantity;
        return acc;
      }, {} as Record<string, number>),
      refundAmount: calculatedRefund,
      reason,
      reasonNote: reasonNote || '',
      restocked: validReturnItems.every(i => i.restock),
      date: todayStr,
      timestamp: now,
      processedBy: user.uid,
      processedByName: user.name,
      buyerName: saleData.buyerName || 'Walk-in Customer',
      sellerName: saleData.sellerName || '',
      paymentMethod: saleData.paymentMethod || 'N/A',
    };

    transaction.set(returnRef, returnPayload);
  });

  // 5. Post-transaction audit log and UI notification
  const returnSummary = validReturnItems
    .map(i => `${i.productName} (x${i.quantity}${!i.restock ? ', not restocked' : ''})`)
    .join(', ');

  await logActivity(
    'RETURN_SALE',
    `Return processed for sale ${saleId.slice(0, 8)}... (${returnSummary}) - Refund: Br ${calculatedRefund.toFixed(2)} - Reason: ${reason}${reasonNote ? ` (${reasonNote})` : ''}`,
    { uid: user.uid, name: user.name },
    {
      saleId,
      refundAmount: calculatedRefund,
      status: finalStatus,
      reason,
      reasonNote,
    }
  );

  notifyInventoryUpdated({ saleId, type: 'return', refundAmount: calculatedRefund });

  return {
    success: true,
    warnings,
    refundAmount: calculatedRefund,
    status: finalStatus,
  };
};

/**
 * Soft deletes a sale transaction (Admin only).
 * - Enforces admin role check.
 * - Restores unsold stock: (sold quantity - already returned quantity) for each item.
 * - Never adds back items that were already returned.
 * - Skips deleted products with a warning.
 * - Writes stock movement entries for all restored stock.
 * - Soft deletes sale: isDeleted: true, deletedBy, deletedByName, deletedAt, deleteReason.
 * - Adds audit log entry.
 */
export const deleteSale = async (params: DeleteSaleParams): Promise<DeleteResult> => {
  const { saleId, reason, user } = params;

  if (user.role !== 'admin') {
    throw new Error('Unauthorized: Only administrators are permitted to delete sale records.');
  }

  if (!reason || !reason.trim()) {
    throw new Error('A reason for deletion is required.');
  }

  const warnings: string[] = [];
  const restoredItems: Array<{ productName: string; quantity: number }> = [];

  await runTransaction(db, async (transaction) => {
    // 1. Re-read sale inside transaction (READS FIRST)
    const saleRef = doc(db, 'sales', saleId);
    const saleSnap = await transaction.get(saleRef);

    if (!saleSnap.exists()) {
      throw new Error(`Sale transaction (ID: ${saleId}) was not found.`);
    }

    const saleData = saleSnap.data();

    if (saleData.isDeleted) {
      throw new Error('This sale has already been deleted.');
    }

    const items = extractSaleItems(saleData);

    // 2. Calculate restorable quantity per item (sold - already returned)
    const restorableItems = items
      .map(item => {
        const soldQty = item.quantity || 0;
        const returnedQty = item.returnedQty || 0;
        const toRestore = Math.max(0, soldQty - returnedQty);
        return {
          ...item,
          toRestore,
        };
      })
      .filter(item => item.toRestore > 0);

    // 3. Pre-read all product documents to restore stock (READS FIRST)
    const productReads: Array<{
      item: SaleItemData & { toRestore: number };
      prodRef: any;
      exists: boolean;
      currentStock: number;
    }> = [];

    for (const item of restorableItems) {
      if (item.productId) {
        const prodRef = doc(db, 'products', item.productId);
        const prodSnap = await transaction.get(prodRef);
        if (prodSnap.exists()) {
          const currentStock = Number(prodSnap.data().stock) || 0;
          productReads.push({ item, prodRef, exists: true, currentStock });
        } else {
          productReads.push({ item, prodRef, exists: false, currentStock: 0 });
          warnings.push(
            `Product "${item.productName}" (ID: ${item.productId}) no longer exists in catalog. Stock restoration skipped.`
          );
        }
      }
    }

    // 4. PERFORM ALL WRITES (Now all reads are complete)
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    // 4a. Update product stock and write stock movements
    for (const pRead of productReads) {
      if (pRead.exists) {
        const newStock = pRead.currentStock + pRead.item.toRestore;
        transaction.update(pRead.prodRef, {
          stock: newStock,
          updatedAt: now,
        });

        const movementRef = doc(collection(db, 'stock_movements'));
        transaction.set(movementRef, {
          productId: pRead.item.productId,
          productName: pRead.item.productName,
          change: pRead.item.toRestore,
          reason: 'delete',
          saleId,
          previousStock: pRead.currentStock,
          newStock,
          date: todayStr,
          timestamp: now,
          userId: user.uid,
          userName: user.name,
          deleteReason: reason.trim(),
        });

        restoredItems.push({
          productName: pRead.item.productName,
          quantity: pRead.item.toRestore,
        });
      }
    }

    // 4b. Soft delete the sale document
    transaction.update(saleRef, {
      isDeleted: true,
      deletedBy: user.uid,
      deletedByName: user.name,
      deletedAt: now,
      deleteReason: reason.trim(),
      status: 'deleted',
      updatedAt: now,
    });
  });

  // 5. Audit log and UI notification
  const restoredSummary = restoredItems.length > 0
    ? restoredItems.map(i => `${i.productName} (+${i.quantity})`).join(', ')
    : 'No stock restored';

  await logActivity(
    'DELETE_SALE',
    `Sale ${saleId.slice(0, 8)}... soft-deleted by Admin ${user.name}. Reason: "${reason.trim()}". Restored stock: ${restoredSummary}`,
    { uid: user.uid, name: user.name },
    {
      saleId,
      deleteReason: reason.trim(),
      restoredItems,
    }
  );

  notifyInventoryUpdated({ saleId, type: 'delete' });

  return {
    success: true,
    warnings,
    restoredItems,
  };
};

