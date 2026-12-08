import React, { useState, useEffect } from 'react';
import { 
  RotateCcw, 
  Printer, 
  Paperclip, 
  Calendar, 
  Filter, 
  Search, 
  DollarSign, 
  Package, 
  AlertTriangle, 
  CheckCircle2, 
  User 
} from 'lucide-react';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCurrency } from '../contexts/CurrencyContext';
import { useToast } from '@/hooks/use-toast';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';

interface ReturnRecord {
  id: string;
  saleId: string;
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    restocked: boolean;
  }>;
  quantities: Record<string, number>;
  refundAmount: number;
  reason: 'damaged' | 'wrong_item' | 'customer_changed_mind' | 'other';
  reasonNote?: string;
  restocked: boolean;
  date: string;
  timestamp: any;
  processedBy: string;
  processedByName: string;
  buyerName?: string;
  sellerName?: string;
}

const ReturnsReport: React.FC = () => {
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [datePreset, setDatePreset] = useState<'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom'>('month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reasonFilter, setReasonFilter] = useState<string>('all');
  const [restockedFilter, setRestockedFilter] = useState<'all' | 'restocked' | 'loss'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const { formatCurrency } = useCurrency();
  const { toast } = useToast();

  useEffect(() => {
    // Setup preset dates on mount
    applyPreset('month');

    const returnsQuery = query(
      collection(db, 'returns'),
      orderBy('timestamp', 'desc')
    );

    const unsubscribe = onSnapshot(
      returnsQuery,
      (snapshot) => {
        const records = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as ReturnRecord[];
        setReturns(records);
        setLoading(false);
      },
      (error) => {
        console.error('Error listening to returns:', error);
        toast({
          title: 'Error',
          description: 'Failed to load returns data.',
          variant: 'destructive',
        });
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const applyPreset = (preset: 'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom') => {
    setDatePreset(preset);
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const toYMD = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    if (preset === 'today') {
      const todayStr = toYMD(now);
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === 'yesterday') {
      const yest = new Date();
      yest.setDate(now.getDate() - 1);
      const yestStr = toYMD(yest);
      setStartDate(yestStr);
      setEndDate(yestStr);
    } else if (preset === 'week') {
      const weekAgo = new Date();
      weekAgo.setDate(now.getDate() - 7);
      setStartDate(toYMD(weekAgo));
      setEndDate(toYMD(now));
    } else if (preset === 'month') {
      setStartDate(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`);
      setEndDate(toYMD(now));
    } else if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    }
  };

  const getRecordDateString = (timestamp: any, dateStr?: string) => {
    if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const dateObj = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    if (!isNaN(dateObj.getTime())) {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
    }
    return '';
  };

  const filteredReturns = returns.filter((item) => {
    // 1. Date Range Filter
    if (startDate || endDate) {
      const d = getRecordDateString(item.timestamp, item.date);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
    }

    // 2. Reason Filter
    if (reasonFilter !== 'all' && item.reason !== reasonFilter) {
      return false;
    }

    // 3. Restocked Filter
    if (restockedFilter === 'restocked' && !item.restocked) return false;
    if (restockedFilter === 'loss' && item.restocked) return false;

    // 4. Search Filter
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchSaleId = item.saleId.toLowerCase().includes(term);
      const matchCustomer = (item.buyerName || '').toLowerCase().includes(term);
      const matchProcessor = (item.processedByName || '').toLowerCase().includes(term);
      const matchProduct = item.items?.some(it => it.productName.toLowerCase().includes(term));
      if (!matchSaleId && !matchCustomer && !matchProcessor && !matchProduct) {
        return false;
      }
    }

    return true;
  });

  // Aggregated Summary Metrics
  const totalReturnsCount = filteredReturns.length;
  const totalRefundAmount = filteredReturns.reduce((sum, r) => sum + (Number(r.refundAmount) || 0), 0);
  const totalItemsReturned = filteredReturns.reduce((sum, r) => {
    const itemsCount = r.items?.reduce((iSum, it) => iSum + (it.quantity || 0), 0) || 0;
    return sum + itemsCount;
  }, 0);

  const damagedLossCount = filteredReturns.reduce((sum, r) => {
    if (r.reason === 'damaged' && !r.restocked) {
      return sum + (r.items?.reduce((iSum, it) => iSum + (it.quantity || 0), 0) || 0);
    }
    return sum;
  }, 0);

  const formatReasonText = (reason: string) => {
    switch (reason) {
      case 'damaged': return 'Damaged / Defective';
      case 'wrong_item': return 'Wrong Item';
      case 'customer_changed_mind': return 'Changed Mind';
      case 'other': return 'Other';
      default: return reason;
    }
  };

  const handlePrint = () => {
    const printContent = document.getElementById('returns-report-table');
    if (!printContent) return;

    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>Returns & Refunds Report</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; color: #1e293b; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }
            th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
            th { background-color: #f1f5f9; font-weight: bold; }
            .header { text-align: center; margin-bottom: 20px; }
            .metrics { display: flex; justify-content: space-between; margin-bottom: 15px; padding: 12px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; }
            .print-date { text-align: right; font-size: 11px; color: #64748b; margin-bottom: 10px; }
            .badge { padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1 style="margin: 0; font-size: 20px;">Shop Management</h1>
            <h2 style="margin: 5px 0; font-size: 15px; color: #475569;">Returns & Refunds Report</h2>
            <p style="margin: 0; font-size: 12px; color: #64748b;">
              Scope: ${startDate || 'Earliest'} to ${endDate || 'Latest'}
            </p>
          </div>
          <div class="print-date">
            Generated on: ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}
          </div>
          <div class="metrics">
            <div><strong>Total Returns:</strong> ${totalReturnsCount}</div>
            <div><strong>Total Refund Amount:</strong> ${formatCurrency(totalRefundAmount)}</div>
            <div><strong>Items Returned:</strong> ${totalItemsReturned}</div>
            <div><strong>Damaged Losses:</strong> ${damagedLossCount} unit(s)</div>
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

  const handleExportCSV = () => {
    const csvHeaders = [
      'Return Date',
      'Return Time',
      'Sale ID',
      'Items Returned',
      'Total Qty',
      'Refund Amount',
      'Reason',
      'Reason Note',
      'Restocked',
      'Customer',
      'Processed By'
    ];

    const csvRows = filteredReturns.map(r => {
      const dateObj = r.timestamp?.toDate ? r.timestamp.toDate() : new Date(r.timestamp);
      const itemsStr = r.items?.map(it => `${it.productName} (x${it.quantity})`).join('; ') || 'N/A';
      const totalQty = r.items?.reduce((s, it) => s + (it.quantity || 0), 0) || 0;

      return [
        dateObj.toLocaleDateString(),
        dateObj.toLocaleTimeString(),
        r.saleId,
        `"${itemsStr}"`,
        totalQty,
        r.refundAmount,
        formatReasonText(r.reason),
        `"${r.reasonNote || ''}"`,
        r.restocked ? 'Yes' : 'No (Damaged Loss)',
        `"${r.buyerName || 'Walk-in Customer'}"`,
        `"${r.processedByName || 'Staff'}"`
      ];
    });

    const csvContent = [
      csvHeaders.join(','),
      ...csvRows.map(row => row.join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `returns_report_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: 'Success',
      description: 'Returns report exported to CSV successfully!'
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
            <RotateCcw className="mr-2 text-blue-600" size={26} />
            Returns & Refunds Report
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
            Track product returns, inventory restocks, customer refunds, and damaged write-offs.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={handlePrint}
            className="flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-xs font-medium shadow-sm"
          >
            <Printer size={14} className="mr-1.5" />
            Print Report
          </button>
          <button
            onClick={handleExportCSV}
            className="flex items-center px-3 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-xs font-medium shadow-sm"
          >
            <Paperclip size={14} className="mr-1.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border dark:border-gray-700 flex items-center space-x-3">
          <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg">
            <RotateCcw size={22} />
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Return Transactions</p>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">{totalReturnsCount}</h3>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border dark:border-gray-700 flex items-center space-x-3">
          <div className="p-3 bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 rounded-lg">
            <DollarSign size={22} />
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Total Refund Amount</p>
            <h3 className="text-xl font-bold text-rose-600 dark:text-rose-400">{formatCurrency(totalRefundAmount)}</h3>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border dark:border-gray-700 flex items-center space-x-3">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg">
            <Package size={22} />
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Items Returned</p>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">{totalItemsReturned}</h3>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border dark:border-gray-700 flex items-center space-x-3">
          <div className="p-3 bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-lg">
            <AlertTriangle size={22} />
          </div>
          <div>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Damaged Losses (Unrestocked)</p>
            <h3 className="text-xl font-bold text-amber-600 dark:text-amber-400">{damagedLossCount} unit(s)</h3>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-sm border dark:border-gray-700 space-y-4">
        {/* Preset Range Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 mr-1 flex items-center">
            <Calendar size={13} className="mr-1 text-blue-600" />
            Quick Range:
          </span>
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: 'week', label: 'Last 7 Days' },
            { id: 'month', label: 'This Month' },
            { id: 'all', label: 'All Time' },
          ].map(p => (
            <button
              key={p.id}
              onClick={() => applyPreset(p.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                datePreset === p.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Granular Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t dark:border-gray-700 items-end">
          {/* Start Date */}
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDatePreset('custom');
              }}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white"
            />
          </div>

          {/* End Date */}
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">
              End Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDatePreset('custom');
              }}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white"
            />
          </div>

          {/* Reason Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">
              Return Reason
            </label>
            <select
              value={reasonFilter}
              onChange={(e) => setReasonFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white"
            >
              <option value="all">All Reasons</option>
              <option value="damaged">Damaged / Defective</option>
              <option value="wrong_item">Wrong Item</option>
              <option value="customer_changed_mind">Customer Changed Mind</option>
              <option value="other">Other</option>
            </select>
          </div>

          {/* Restocked Filter */}
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">
              Restock Status
            </label>
            <select
              value={restockedFilter}
              onChange={(e) => setRestockedFilter(e.target.value as any)}
              className="w-full px-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white"
            >
              <option value="all">All Restock Types</option>
              <option value="restocked">Restocked to Inventory</option>
              <option value="loss">Damaged Loss (Not Restocked)</option>
            </select>
          </div>

          {/* Search Box */}
          <div className="relative">
            <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 transform -translate-y-1/2 text-gray-400" size={13} />
              <input
                type="text"
                placeholder="Product, sale ID, customer..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Returns Table */}
      <div id="returns-report-table" className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border dark:border-gray-700 overflow-hidden">
        <Table>
          <TableHeader className="bg-gray-50 dark:bg-gray-750">
            <TableRow>
              <TableHead className="text-xs">Date & Time</TableHead>
              <TableHead className="text-xs">Sale Ref</TableHead>
              <TableHead className="text-xs">Returned Items</TableHead>
              <TableHead className="text-xs">Reason</TableHead>
              <TableHead className="text-xs text-center">Restocked?</TableHead>
              <TableHead className="text-xs text-right">Refund Amount</TableHead>
              <TableHead className="text-xs">Customer</TableHead>
              <TableHead className="text-xs">Processed By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredReturns.length > 0 ? (
              filteredReturns.map((record) => {
                const dateObj = record.timestamp?.toDate ? record.timestamp.toDate() : new Date(record.timestamp);

                return (
                  <TableRow key={record.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-750">
                    <TableCell className="text-xs">
                      <span className="font-medium text-gray-900 dark:text-white block">
                        {dateObj.toLocaleDateString()}
                      </span>
                      <span className="text-[10px] text-gray-400">
                        {dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </TableCell>

                    <TableCell className="text-xs font-mono text-blue-600 dark:text-blue-400 font-semibold">
                      #{record.saleId.slice(0, 8)}
                    </TableCell>

                    {/* Returned Items */}
                    <TableCell className="text-xs">
                      <div className="space-y-1">
                        {record.items && record.items.length > 0 ? (
                          record.items.map((it, idx) => (
                            <div key={idx} className="flex items-center space-x-1.5">
                              <span className="font-semibold text-gray-900 dark:text-white">
                                {it.productName}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300 font-bold">
                                x{it.quantity}
                              </span>
                              <span className="text-[10px] text-gray-400">
                                @ {formatCurrency(it.unitPrice)}
                              </span>
                            </div>
                          ))
                        ) : (
                          <span className="text-gray-400 italic">No item details</span>
                        )}
                      </div>
                    </TableCell>

                    {/* Reason & Note */}
                    <TableCell className="text-xs">
                      <span className="font-medium text-gray-800 dark:text-gray-200 block">
                        {formatReasonText(record.reason)}
                      </span>
                      {record.reasonNote && (
                        <span className="text-[11px] text-gray-500 italic block">
                          "{record.reasonNote}"
                        </span>
                      )}
                    </TableCell>

                    {/* Restocked Badge */}
                    <TableCell className="text-center">
                      {record.restocked ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                          <CheckCircle2 size={11} className="mr-1" />
                          Restocked
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                          <AlertTriangle size={11} className="mr-1" />
                          Damaged Loss
                        </span>
                      )}
                    </TableCell>

                    {/* Refund Amount */}
                    <TableCell className="text-right text-xs font-bold text-rose-600 dark:text-rose-400">
                      -{formatCurrency(record.refundAmount)}
                    </TableCell>

                    <TableCell className="text-xs text-gray-700 dark:text-gray-300">
                      {record.buyerName || 'Walk-in Customer'}
                    </TableCell>

                    <TableCell className="text-xs text-gray-600 dark:text-gray-400">
                      {record.processedByName || 'Staff'}
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-10 text-gray-500 text-xs">
                  No return records found matching the active filters
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>

        {/* Footer Summary */}
        {filteredReturns.length > 0 && (
          <div className="p-4 bg-gray-50 dark:bg-gray-750 border-t dark:border-gray-700 flex flex-wrap justify-between items-center text-xs text-gray-600 dark:text-gray-300 gap-2">
            <span>
              Showing <strong>{filteredReturns.length}</strong> return record(s)
            </span>
            <span className="text-sm font-bold text-gray-900 dark:text-white">
              Total Refunded: <span className="text-rose-600 dark:text-rose-400">-{formatCurrency(totalRefundAmount)}</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export default ReturnsReport;

