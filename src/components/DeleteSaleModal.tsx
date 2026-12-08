import React, { useState } from 'react';
import { 
  Trash2, 
  AlertTriangle, 
  X, 
  RotateCcw, 
  Package, 
  ShieldAlert 
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { 
  extractSaleItems, 
  deleteSale 
} from '../lib/salesReturnService';
import { useToast } from '@/hooks/use-toast';

interface DeleteSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: any;
  onSuccess?: () => void;
}

export const DeleteSaleModal: React.FC<DeleteSaleModalProps> = ({
  isOpen,
  onClose,
  sale,
  onSuccess,
}) => {
  const { userProfile } = useAuth();
  const { formatCurrency } = useCurrency();
  const { toast } = useToast();

  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !sale) return null;

  // Check admin authorization
  const isAdmin = userProfile?.role === 'admin';

  const items = extractSaleItems(sale);
  // Restorable calculation: sold quantity - already returned quantity
  const restorableItems = items.map(item => {
    const sold = item.quantity || 0;
    const returned = item.returnedQty || 0;
    const toRestore = Math.max(0, sold - returned);
    return {
      productName: item.productName,
      sold,
      returned,
      toRestore,
    };
  });

  const totalRestoredCount = restorableItems.reduce((sum, it) => sum + it.toRestore, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isAdmin) {
      setError('Unauthorized: Only administrators can delete sale records.');
      return;
    }

    if (!reason.trim()) {
      setError('Please provide a reason for deleting this sale transaction.');
      return;
    }

    setLoading(true);
    try {
      const result = await deleteSale({
        saleId: sale.id,
        reason: reason.trim(),
        user: {
          uid: userProfile.uid,
          name: userProfile.name,
          role: userProfile.role,
        },
      });

      if (result.warnings && result.warnings.length > 0) {
        result.warnings.forEach(w => {
          toast({
            title: 'Catalog Notice',
            description: w,
            variant: 'destructive',
          });
        });
      }

      toast({
        title: 'Sale Deleted Successfully',
        description: `Sale #${sale.id.slice(0, 8)} soft-deleted. ${totalRestoredCount} item(s) restored to inventory stock.`,
      });

      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Error in deleteSale:', err);
      setError(err.message || 'Failed to delete sale transaction.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden border border-red-200 dark:border-red-900/50">
        {/* Header */}
        <div className="px-6 py-4 bg-red-600 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-2 bg-white/20 rounded-lg">
              <Trash2 size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Delete Sale Transaction</h2>
              <p className="text-xs text-red-100">
                Sale #{sale.id.slice(0, 8)} • Total {formatCurrency(sale.totalPrice || 0)}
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

        {/* Content */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {!isAdmin ? (
            <div className="p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg text-red-800 dark:text-red-200 text-xs flex items-center space-x-2">
              <ShieldAlert size={18} className="text-red-600 flex-shrink-0" />
              <span>Permission Denied: Only users with the Admin role are allowed to delete sales.</span>
            </div>
          ) : (
            <>
              {/* Warning Notice */}
              <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-800 dark:text-red-300 space-y-1">
                <div className="font-bold flex items-center">
                  <AlertTriangle size={14} className="mr-1.5 text-red-600 flex-shrink-0" />
                  This action performs a soft delete and restores stock:
                </div>
                <ul className="list-disc list-inside space-y-0.5 pl-2 text-[11px] text-gray-700 dark:text-gray-300">
                  <li>This sale will be removed from all future revenue, profit, and reports.</li>
                  <li>Unsold stock will be automatically restored to the inventory catalog.</li>
                  <li>Items that were already returned will <strong>NOT</strong> be restored again.</li>
                </ul>
              </div>

              {/* Stock Restoration Breakdown */}
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400 block mb-2 flex items-center">
                  <Package size={13} className="mr-1 text-blue-600" />
                  Stock Restoration Summary
                </label>
                <div className="border dark:border-gray-700 rounded-lg overflow-hidden text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 dark:bg-gray-750 text-gray-600 dark:text-gray-300 border-b dark:border-gray-700 font-semibold">
                      <tr>
                        <th className="py-2 px-3">Product</th>
                        <th className="py-2 px-2 text-center">Sold</th>
                        <th className="py-2 px-2 text-center">Already Returned</th>
                        <th className="py-2 px-3 text-right">To Restore</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y dark:divide-gray-700">
                      {restorableItems.map((item, idx) => (
                        <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-gray-750">
                          <td className="py-2 px-3 font-medium text-gray-900 dark:text-white">
                            {item.productName}
                          </td>
                          <td className="py-2 px-2 text-center text-gray-600 dark:text-gray-400">
                            {item.sold}
                          </td>
                          <td className="py-2 px-2 text-center text-rose-600 dark:text-rose-400">
                            {item.returned}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            +{item.toRestore}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Required Reason Input */}
              <div>
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                  Reason for Deletion <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setError('');
                  }}
                  rows={3}
                  required
                  placeholder="e.g. Accidental duplicate transaction, order cancelled before pickup, cashier testing..."
                  className="w-full px-3 py-2 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-red-500"
                />
              </div>

              {/* Error Message */}
              {error && (
                <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg flex items-center">
                  <AlertTriangle size={15} className="mr-2 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </>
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
            {isAdmin && (
              <button
                type="submit"
                disabled={loading || !reason.trim()}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
              >
                {loading ? (
                  <>
                    <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white mr-2" />
                    Deleting Sale & Restoring Stock...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} className="mr-1.5" />
                    Confirm Delete & Restore Stock
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default DeleteSaleModal;

