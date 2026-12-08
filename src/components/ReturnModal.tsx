import React, { useState, useEffect } from 'react';
import { 
  RotateCcw, 
  AlertTriangle, 
  CheckCircle2, 
  X, 
  HelpCircle, 
  Package, 
  DollarSign 
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { 
  extractSaleItems, 
  processSaleReturn, 
  ReturnReason, 
  ReturnItemRequest, 
  SaleItemData 
} from '../lib/salesReturnService';
import { useToast } from '@/hooks/use-toast';

interface ReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: any;
  onSuccess?: () => void;
}

export const ReturnModal: React.FC<ReturnModalProps> = ({
  isOpen,
  onClose,
  sale,
  onSuccess,
}) => {
  const { userProfile } = useAuth();
  const { formatCurrency } = useCurrency();
  const { toast } = useToast();

  const [saleItems, setSaleItems] = useState<SaleItemData[]>([]);
  // Map of productId (or fallback key) -> return quantity
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason>('customer_changed_mind');
  const [reasonNote, setReasonNote] = useState('');
  // Checkbox for damaged reason: "Restock this item?" (default true)
  const [restockDamaged, setRestockDamaged] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (sale) {
      const items = extractSaleItems(sale);
      setSaleItems(items);

      // Default: If only 1 item and returnable, initialize with 1 or 0
      const initialQtys: Record<string, number> = {};
      items.forEach((item, idx) => {
        const key = item.productId || `item-${idx}`;
        const returnable = Math.max(0, item.quantity - (item.returnedQty || 0));
        // Default to returning all returnable quantity if single item, or 0
        initialQtys[key] = returnable > 0 ? (items.length === 1 ? returnable : 0) : 0;
      });
      setReturnQuantities(initialQtys);
      setReason('customer_changed_mind');
      setReasonNote('');
      setRestockDamaged(true);
      setValidationError('');
    }
  }, [sale, isOpen]);

  if (!isOpen || !sale) return null;

  const handleQuantityChange = (key: string, valStr: string, maxReturnable: number) => {
    let val = parseInt(valStr, 10);
    if (isNaN(val) || val < 0) val = 0;
    if (val > maxReturnable) val = maxReturnable;
    setReturnQuantities(prev => ({ ...prev, [key]: val }));
    setValidationError('');
  };

  const handleReturnAll = (key: string, maxReturnable: number) => {
    setReturnQuantities(prev => ({ ...prev, [key]: maxReturnable }));
    setValidationError('');
  };

  // Calculations
  const vatRate = Number(sale.vatRate) || 0;
  let subtotalRefund = 0;
  let totalItemsCountToReturn = 0;

  const returnItemRequests: ReturnItemRequest[] = [];

  saleItems.forEach((item, idx) => {
    const key = item.productId || `item-${idx}`;
    const qty = returnQuantities[key] || 0;
    if (qty > 0) {
      totalItemsCountToReturn += qty;
      subtotalRefund += (item.unitPrice * qty);
      returnItemRequests.push({
        productId: item.productId,
        productName: item.productName,
        quantity: qty,
        unitPrice: item.unitPrice,
        restock: reason === 'damaged' ? restockDamaged : true,
      });
    }
  });

  const estimatedRefundAmount = subtotalRefund * (1 + vatRate / 100);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    if (totalItemsCountToReturn <= 0) {
      setValidationError('Please select at least 1 item and quantity to return.');
      return;
    }

    if (reason === 'other' && !reasonNote.trim()) {
      setValidationError('Please provide an explanatory note when choosing "Other" as the reason.');
      return;
    }

    if (!userProfile || userProfile.role !== 'admin') {
      setValidationError('Unauthorized: Only administrators are permitted to process returns.');
      return;
    }

    setLoading(true);
    try {
      const result = await processSaleReturn({
        saleId: sale.id,
        itemsToReturn: returnItemRequests,
        reason,
        reasonNote: reasonNote.trim(),
        user: {
          uid: userProfile.uid,
          name: userProfile.name,
          role: userProfile.role,
        },
      });

      if (result.warnings && result.warnings.length > 0) {
        result.warnings.forEach(w => {
          toast({
            title: 'Inventory Warning',
            description: w,
            variant: 'destructive',
          });
        });
      }

      toast({
        title: 'Return Processed Successfully',
        description: `Refund of ${formatCurrency(result.refundAmount)} recorded. Sale status: ${result.status.replace('_', ' ')}.`,
      });

      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Error in processSaleReturn:', err);
      setValidationError(err.message || 'Failed to process return transaction.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden border dark:border-gray-700">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-2 bg-white/20 rounded-lg">
              <RotateCcw size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Process Sale Return</h2>
              <p className="text-xs text-blue-100">
                Sale #{sale.id.slice(0, 8)} • {sale.buyerName || 'Walk-in Customer'} • {new Date(sale.timestamp?.toDate?.() || sale.timestamp).toLocaleDateString()}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={loading}
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Sale Items Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 flex items-center">
                <Package size={14} className="mr-1.5 text-blue-600" />
                Select Items & Return Quantity
              </label>
              <span className="text-xs text-gray-500">
                Original Total: <strong className="text-gray-800 dark:text-gray-200">{formatCurrency(sale.totalPrice || 0)}</strong>
              </span>
            </div>

            <div className="border dark:border-gray-700 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 dark:bg-gray-750 text-gray-600 dark:text-gray-300 font-semibold border-b dark:border-gray-700">
                  <tr>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-2 text-right">Price</th>
                    <th className="py-2.5 px-2 text-center">Sold</th>
                    <th className="py-2.5 px-2 text-center">Returned</th>
                    <th className="py-2.5 px-2 text-center">Returnable</th>
                    <th className="py-2.5 px-3 text-right">Qty to Return</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-gray-700">
                  {saleItems.map((item, idx) => {
                    const key = item.productId || `item-${idx}`;
                    const alreadyReturned = item.returnedQty || 0;
                    const returnable = Math.max(0, item.quantity - alreadyReturned);
                    const currentQty = returnQuantities[key] || 0;
                    const isFullyReturned = returnable === 0;

                    return (
                      <tr key={key} className={isFullyReturned ? 'bg-gray-50/70 dark:bg-gray-800/40 opacity-60' : 'hover:bg-blue-50/30'}>
                        <td className="py-2.5 px-3 font-medium text-gray-900 dark:text-white">
                          {item.productName}
                        </td>
                        <td className="py-2.5 px-2 text-right text-gray-600 dark:text-gray-300">
                          {formatCurrency(item.unitPrice)}
                        </td>
                        <td className="py-2.5 px-2 text-center text-gray-600 dark:text-gray-400">
                          {item.quantity}
                        </td>
                        <td className="py-2.5 px-2 text-center text-rose-600 dark:text-rose-400 font-medium">
                          {alreadyReturned}
                        </td>
                        <td className="py-2.5 px-2 text-center font-semibold text-emerald-600 dark:text-emerald-400">
                          {returnable}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {isFullyReturned ? (
                            <span className="text-[11px] text-gray-400 italic">Fully Returned</span>
                          ) : (
                            <div className="flex items-center justify-end space-x-1">
                              <input
                                type="number"
                                min="0"
                                max={returnable}
                                value={currentQty}
                                onChange={(e) => handleQuantityChange(key, e.target.value, returnable)}
                                className="w-16 px-2 py-1 text-center font-bold border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => handleReturnAll(key, returnable)}
                                className="px-1.5 py-1 text-[10px] bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded transition-colors"
                                title="Return all available"
                              >
                                Max
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Refund Summary Banner */}
          <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg flex items-center justify-between">
            <div className="flex items-center text-xs text-blue-900 dark:text-blue-200">
              <DollarSign size={16} className="mr-1 text-blue-600" />
              <span>
                Items selected: <strong>{totalItemsCountToReturn}</strong> unit(s)
              </span>
            </div>
            <div className="text-right">
              <span className="text-xs text-gray-500 dark:text-gray-400 mr-2">Estimated Refund:</span>
              <span className="text-base font-bold text-blue-700 dark:text-blue-300">
                {formatCurrency(estimatedRefundAmount)}
              </span>
            </div>
          </div>

          {/* Return Reason Field */}
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 flex items-center">
              <HelpCircle size={14} className="mr-1.5 text-indigo-600" />
              Return Reason (Required)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'damaged', label: 'Damaged / Defective' },
                { id: 'wrong_item', label: 'Wrong Item' },
                { id: 'customer_changed_mind', label: 'Changed Mind' },
                { id: 'other', label: 'Other...' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReason(opt.id as ReturnReason)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border text-center transition-all ${
                    reason === opt.id
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Note requirement for 'other' or optional for others */}
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">
                {reason === 'other' ? 'Reason Note (Required):' : 'Additional Note (Optional):'}
              </label>
              <textarea
                value={reasonNote}
                onChange={(e) => setReasonNote(e.target.value)}
                rows={2}
                placeholder={reason === 'other' ? 'Please describe the reason for return...' : 'Optional return details...'}
                className="w-full px-3 py-2 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Damaged condition: Checkbox for Restock item (default YES) */}
            {reason === 'damaged' && (
              <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg space-y-1">
                <label className="flex items-center space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={restockDamaged}
                    onChange={(e) => setRestockDamaged(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                  />
                  <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Restock this item? (Increase inventory count)
                  </span>
                </label>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 pl-6.5">
                  {restockDamaged
                    ? 'Returned quantity will be added back into available stock.'
                    : 'Unchecked: Stock will NOT be increased. This return will be logged as a damaged inventory loss.'}
                </p>
              </div>
            )}
          </div>

          {/* Validation Alert */}
          {validationError && (
            <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg flex items-center">
              <AlertTriangle size={16} className="mr-2 flex-shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-4 border-t dark:border-gray-700 flex justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || totalItemsCountToReturn <= 0}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
            >
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white mr-2" />
                  Processing Return...
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} className="mr-1.5" />
                  Confirm Return ({formatCurrency(estimatedRefundAmount)})
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ReturnModal;

