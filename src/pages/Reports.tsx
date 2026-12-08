import React, { useState } from 'react';
import ReportGenerator from '../components/ReportGenerator';
import ReturnsReport from './ReturnsReport';
import { FileText, RotateCcw } from 'lucide-react';

const Reports: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'sales' | 'returns'>('sales');

  return (
    <div className="space-y-6">
      {/* Tab Switcher */}
      <div className="flex border-b border-gray-200 dark:border-gray-700">
        <button
          onClick={() => setActiveTab('sales')}
          className={`flex items-center px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'sales'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 hover:border-gray-300'
          }`}
        >
          <FileText size={16} className="mr-2" />
          Sales Reports
        </button>
        <button
          onClick={() => setActiveTab('returns')}
          className={`flex items-center px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'returns'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 hover:border-gray-300'
          }`}
        >
          <RotateCcw size={16} className="mr-2" />
          Returns & Refunds Report
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'sales' ? (
        <div className="space-y-8">
          <ReportGenerator />
        </div>
      ) : (
        <ReturnsReport />
      )}
    </div>
  );
};

export default Reports;
