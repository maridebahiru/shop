import React, { useState, useEffect } from 'react';
import { 
  Printer, 
  Paperclip, 
  User, 
  CreditCard, 
  Calendar, 
  RotateCcw, 
  Download, 
  Trash2, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCurrency } from '../contexts/CurrencyContext';
import { useAuth } from '../contexts/AuthContext';
import { generateSaleReceipt } from './PDFGenerator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { useToast } from "@/hooks/use-toast";
import ReturnModal from './ReturnModal';
import DeleteSaleModal from './DeleteSaleModal';

interface SaleRecord {
  id: string;
  productId?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  adjustedTotal?: number;
  refundAmount?: number;
  returnedQty?: number;
  status?: 'completed' | 'partially_returned' | 'fully_returned' | 'deleted';
  isDeleted?: boolean;
  buyerName: string;
  sellerName: string;
  timestamp: any;
  date: string;
  paymentMethod?: string;
  items?: any[];
}

const DailySalesRecords = () => {
  const [salesRecords, setSalesRecords] = useState<SaleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSeller, setSelectedSeller] = useState('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('');
  const [dateFilter, setDateFilter] = useState<'today' | 'all'>('today');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'partial' | 'returned'>('all');

  // Modals state
  const [selectedSaleForReturn, setSelectedSaleForReturn] = useState<SaleRecord | null>(null);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);

  const [selectedSaleForDelete, setSelectedSaleForDelete] = useState<SaleRecord | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const { formatCurrency } = useCurrency();
  const { toast } = useToast();
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin';

  useEffect(() => {
    // Real-time listener: instantly syncs on sale creation, returns, and deletions
    const salesQuery = query(
      collection(db, 'sales'),
      orderBy('timestamp', 'desc')
    );

    const unsubscribe = onSnapshot(
      salesQuery,
      (snapshot) => {
        const salesData = snapshot.docs
          .map(doc => ({
            id: doc.id,
            ...doc.data()
          })) as SaleRecord[];

        // Exclude soft-deleted sales from the list
        const activeSales = salesData.filter(s => !s.isDeleted);
        setSalesRecords(activeSales);
        setLoading(false);
      },
      (error) => {
        console.error('Error fetching sales records:', error);
        toast({
          title: "Error",
          description: "Failed to load sales records",
          variant: "destructive"
        });
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const isToday = (timestamp: any) => {
    if (!timestamp) return false;
    const saleDate = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    const today = new Date();
    return (
      saleDate.getDate() === today.getDate() &&
      saleDate.getMonth() === today.getMonth() &&
      saleDate.getFullYear() === today.getFullYear()
    );
  };

  const getRecordEffectiveTotal = (record: SaleRecord) => {
    if (record.adjustedTotal !== undefined) return record.adjustedTotal;
    if (record.refundAmount) return Math.max(0, record.totalPrice - record.refundAmount);
    return record.totalPrice || 0;
  };

  const getRecordStatus = (record: SaleRecord): 'completed' | 'partially_returned' | 'fully_returned' => {
    if (record.status === 'fully_returned') return 'fully_returned';
    if (record.status === 'partially_returned') return 'partially_returned';
    const returned = record.returnedQty || 0;
    if (returned >= record.quantity && record.quantity > 0) return 'fully_returned';
    if (returned > 0) return 'partially_returned';
    return 'completed';
  };

  const filteredSalesRecords = salesRecords.filter((record) => {
    // 1. Date Filter (Defaults to Today's sales only)
    if (dateFilter === 'today' && !isToday(record.timestamp)) {
      return false;
    }

    // 2. Seller Filter
    if (selectedSeller && record.sellerName !== selectedSeller) {
      return false;
    }

    // 3. Payment Method Filter
    if (selectedPaymentMethod && (record.paymentMethod || 'N/A') !== selectedPaymentMethod) {
      return false;
    }

    // 4. Return Status Filter
    if (statusFilter !== 'all') {
      const status = getRecordStatus(record);
      if (statusFilter === 'completed' && status !== 'completed') return false;
      if (statusFilter === 'partial' && status !== 'partially_returned') return false;
      if (statusFilter === 'returned' && status !== 'fully_returned') return false;
    }

    return true;
  });

  // Extract unique sellers & payment methods for filter dropdowns
  const uniqueSellers = Array.from(new Set(salesRecords.map(r => r.sellerName).filter(Boolean))).sort();
  const uniquePaymentMethods = Array.from(new Set(salesRecords.map(r => r.paymentMethod || 'N/A').filter(Boolean))).sort();

  const handleResetFilters = () => {
    setSelectedSeller('');
    setSelectedPaymentMethod('');
    setDateFilter('today');
    setStatusFilter('all');
  };

  const handlePrint = () => {
    const printContent = document.getElementById('sales-records-table');
    if (!printContent) return;

    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>Daily Sales Records</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
            th { background-color: #f2f2f2; font-weight: bold; }
            .header { text-align: center; margin-bottom: 20px; }
            .print-date { text-align: right; margin-bottom: 10px; }
            .badge { padding: 2px 6px; border-radius: 4px; font-size: 11px; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>Shop Management</h1>
            <h2>Daily Sales Records ${dateFilter === 'today' ? "(Today's Sales)" : "(All Records)"}</h2>
          </div>
          <div class="print-date">
            <p>Printed on: ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}</p>
          </div>
          ${printContent.innerHTML}
        </body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
  };

  const handleAttachment = () => {
    const csvHeaders = ['Date', 'Time', 'Product', 'Quantity', 'Returned Qty', 'Unit Price', 'Original Total', 'Adjusted Total', 'Customer', 'Seller', 'Payment Method', 'Status'];
    const csvRows = filteredSalesRecords.map(record => [
      new Date(record.timestamp?.toDate?.() || record.timestamp).toLocaleDateString(),
      new Date(record.timestamp?.toDate?.() || record.timestamp).toLocaleTimeString(),
      record.productName,
      record.quantity,
      record.returnedQty || 0,
      record.unitPrice,
      record.totalPrice,
      getRecordEffectiveTotal(record),
      record.buyerName || 'Walk-in Customer',
      record.sellerName,
      record.paymentMethod || 'N/A',
      getRecordStatus(record)
    ]);

    const csvContent = [
      csvHeaders.join(','),
      ...csvRows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `sales_history_${dateFilter}_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    toast({
      title: "Success",
      description: "Sales records exported to CSV successfully!"
    });
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border dark:border-gray-700">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  const hasActiveFilters = selectedSeller !== '' || selectedPaymentMethod !== '' || dateFilter !== 'today' || statusFilter !== 'all';
  const totalReportedRevenue = filteredSalesRecords.reduce((sum, record) => sum + getRecordEffectiveTotal(record), 0);

  return (
    <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border dark:border-gray-700 flex flex-col h-full">
      {/* Title & Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Sales History & Records</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {dateFilter === 'today' ? "Showing today's sales" : "Showing all-time sales records"}
          </p>
        </div>

        <div className="flex space-x-2">
          <button
            onClick={handlePrint}
            className="flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-xs font-medium"
          >
            <Printer size={14} className="mr-1.5" />
            Print
          </button>
          <button
            onClick={handleAttachment}
            className="flex items-center px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-xs font-medium"
          >
            <Paperclip size={14} className="mr-1.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filter Controls Bar */}
      <div className="bg-gray-50 dark:bg-gray-750 p-3 rounded-lg border dark:border-gray-700 mb-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
        {/* Date Filter */}
        <div className="relative">
          <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 flex items-center">
            <Calendar size={12} className="mr-1 text-blue-600" /> Date Scope
          </label>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as 'today' | 'all')}
            className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 dark:text-white"
          >
            <option value="today">Today's Sales Only</option>
            <option value="all">All Sales Records</option>
          </select>
        </div>

        {/* Status Filter */}
        <div className="relative">
          <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 flex items-center">
            <RotateCcw size={12} className="mr-1 text-amber-600" /> Return Status
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 dark:text-white"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed Only</option>
            <option value="partial">Partial Return</option>
            <option value="returned">Fully Returned</option>
          </select>
        </div>

        {/* Filter by Seller */}
        <div className="relative">
          <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 flex items-center">
            <User size={12} className="mr-1 text-indigo-600" /> Filter by Seller
          </label>
          <select
            value={selectedSeller}
            onChange={(e) => setSelectedSeller(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 dark:text-white"
          >
            <option value="">All Sellers</option>
            {uniqueSellers.map((seller) => (
              <option key={seller} value={seller}>
                {seller}
              </option>
            ))}
          </select>
        </div>

        {/* Filter by Payment Method */}
        <div className="relative">
          <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 flex items-center">
            <CreditCard size={12} className="mr-1 text-emerald-600" /> Filter by Payment
          </label>
          <div className="flex gap-2">
            <select
              value={selectedPaymentMethod}
              onChange={(e) => setSelectedPaymentMethod(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 dark:text-white"
            >
              <option value="">All Payment Methods</option>
              {uniquePaymentMethods.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                onClick={handleResetFilters}
                className="px-2 py-1.5 bg-gray-200 hover:bg-gray-300 dark:bg-gray-600 dark:hover:bg-gray-500 text-gray-700 dark:text-white rounded-md text-xs flex items-center transition-colors flex-shrink-0"
                title="Reset Filters"
              >
                <RotateCcw size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Table Container */}
      <div id="sales-records-table" className="flex-1">
        <Table containerClassName="max-h-[500px] overflow-auto border rounded-md">
          <TableHeader className="sticky top-0 bg-white dark:bg-gray-800 z-10 shadow-sm">
            <TableRow>
              <TableHead className="bg-white dark:bg-gray-800">Date</TableHead>
              <TableHead className="bg-white dark:bg-gray-800">Product</TableHead>
              <TableHead className="bg-white dark:bg-gray-800 text-center">Qty</TableHead>
              <TableHead className="bg-white dark:bg-gray-800">Unit Price</TableHead>
              <TableHead className="bg-white dark:bg-gray-800">Total Price</TableHead>
              <TableHead className="bg-white dark:bg-gray-800 text-center">Status</TableHead>
              <TableHead className="bg-white dark:bg-gray-800">Customer</TableHead>
              <TableHead className="bg-white dark:bg-gray-800">Seller</TableHead>
              <TableHead className="bg-white dark:bg-gray-800">Payment</TableHead>
              <TableHead className="bg-white dark:bg-gray-800 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSalesRecords.length > 0 ? (
              filteredSalesRecords.map((record) => {
                const status = getRecordStatus(record);
                const isFullyReturned = status === 'fully_returned';
                const hasRefund = (record.refundAmount || 0) > 0;
                const effectiveTotal = getRecordEffectiveTotal(record);

                return (
                  <TableRow key={record.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-750">
                    <TableCell className="text-xs">
                      {new Date(record.timestamp?.toDate?.() || record.timestamp).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="font-medium text-xs">
                      {record.productName}
                    </TableCell>
                    <TableCell className="text-center text-xs">
                      <span>{record.quantity}</span>
                      {record.returnedQty ? (
                        <span className="text-[10px] text-rose-500 font-semibold block">
                          (-{record.returnedQty} ret)
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatCurrency(record.unitPrice)}
                    </TableCell>
                    <TableCell className="text-xs font-semibold">
                      {hasRefund ? (
                        <div>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {formatCurrency(effectiveTotal)}
                          </span>
                          <span className="text-[10px] text-gray-400 line-through block font-normal">
                            {formatCurrency(record.totalPrice)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(record.totalPrice)}
                        </span>
                      )}
                    </TableCell>

                    {/* Status Badge */}
                    <TableCell className="text-center">
                      {status === 'fully_returned' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          Returned
                        </span>
                      ) : status === 'partially_returned' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          Partial Return
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                          Completed
                        </span>
                      )}
                    </TableCell>

                    <TableCell className="text-xs">{record.buyerName || 'Walk-in Customer'}</TableCell>
                    <TableCell className="text-xs">{record.sellerName}</TableCell>
                    <TableCell>
                      <span className="px-2 py-0.5 rounded text-[11px] bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium">
                        {record.paymentMethod || 'N/A'}
                      </span>
                    </TableCell>

                    {/* Action Buttons: PDF, Return, Delete */}
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end space-x-1">
                        {/* PDF Receipt */}
                        <button
                          onClick={() => generateSaleReceipt({
                            productName: record.productName,
                            quantity: record.quantity,
                            unitPrice: record.unitPrice,
                            totalPrice: record.totalPrice,
                            buyerName: record.buyerName || 'Walk-in Customer',
                            sellerName: record.sellerName,
                            timestamp: record.timestamp,
                            paymentMethod: record.paymentMethod
                          }, userProfile)}
                          className="inline-flex items-center px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 dark:text-blue-300 border border-blue-200 dark:border-blue-700 rounded text-xs font-medium transition-colors"
                          title="Download Receipt PDF"
                        >
                          <Download size={11} className="mr-0.5" />
                          PDF
                        </button>

                        {/* Return Action (Admin Only) */}
                        {isAdmin && (
                          <button
                            onClick={() => {
                              setSelectedSaleForReturn(record);
                              setIsReturnModalOpen(true);
                            }}
                            disabled={isFullyReturned}
                            className={`inline-flex items-center px-2 py-1 rounded text-xs font-medium transition-colors border ${
                              isFullyReturned
                                ? 'opacity-40 cursor-not-allowed bg-gray-100 dark:bg-gray-700 text-gray-400 border-gray-200 dark:border-gray-600'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:hover:bg-amber-900/50 dark:text-amber-300 border-amber-200 dark:border-amber-700'
                            }`}
                            title={isFullyReturned ? "Sale has already been fully returned" : "Process full or partial return"}
                          >
                            <RotateCcw size={11} className="mr-0.5" />
                            Return
                          </button>
                        )}

                        {/* Delete Action (Admin Only) */}
                        {isAdmin && (
                          <button
                            onClick={() => {
                              setSelectedSaleForDelete(record);
                              setIsDeleteModalOpen(true);
                            }}
                            className="inline-flex items-center px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:hover:bg-rose-900/50 dark:text-rose-300 border border-rose-200 dark:border-rose-700 rounded text-xs font-medium transition-colors"
                            title="Soft delete sale and restore inventory stock"
                          >
                            <Trash2 size={11} className="mr-0.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={10} className="text-center py-8 text-gray-500 text-xs">
                  No sales records found matching the active filters
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Summary Footer */}
      {filteredSalesRecords.length > 0 && (
        <div className="mt-4 pt-3 border-t dark:border-gray-700 text-xs text-gray-600 dark:text-gray-300 flex flex-wrap justify-between items-center gap-2">
          <span>
            Showing <strong>{filteredSalesRecords.length}</strong> active transaction(s)
          </span>
          <span className="font-semibold text-gray-900 dark:text-white text-sm">
            Total Revenue: {formatCurrency(totalReportedRevenue)}
          </span>
        </div>
      )}

      {/* Return Modal */}
      {selectedSaleForReturn && (
        <ReturnModal
          isOpen={isReturnModalOpen}
          onClose={() => {
            setIsReturnModalOpen(false);
            setSelectedSaleForReturn(null);
          }}
          sale={selectedSaleForReturn}
        />
      )}

      {/* Delete Modal */}
      {selectedSaleForDelete && (
        <DeleteSaleModal
          isOpen={isDeleteModalOpen}
          onClose={() => {
            setIsDeleteModalOpen(false);
            setSelectedSaleForDelete(null);
          }}
          sale={selectedSaleForDelete}
        />
      )}
    </div>
  );
};

export default DailySalesRecords;
