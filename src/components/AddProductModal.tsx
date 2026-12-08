import React, { useState, useEffect } from 'react';
import { X, Plus, AlertTriangle, TrendingUp, TrendingDown } from 'lucide-react';
import { collection, addDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useToast } from "@/hooks/use-toast";
import { addCategory } from '../lib/categoryService';
import { useCategories } from '../contexts/CategoryContext';
import { calculatePricing } from '../lib/pricingCalculator';
import { useAuth } from '../contexts/AuthContext';
import { logActivity } from '../lib/activityLogger';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductAdded: () => void;
}

const AddProductModal = ({ isOpen, onClose, onProductAdded }: AddProductModalProps) => {
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    category: '',
    purchasePrice: 0,
    sellingPrice: 0,
    stock: 0,
    supplierName: '',
    invoiceNumber: ''
  });
  const { categories, refreshCategories } = useCategories();
  const [isAddingNewCategory, setIsAddingNewCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const { userProfile } = useAuth();

  useEffect(() => {
    if (isOpen) {
      refreshCategories();
    }
  }, [isOpen, refreshCategories]);

  // Live auto-calculation
  const pricing = calculatePricing(formData.purchasePrice, formData.sellingPrice);

  const handleCreateInlineCategory = async () => {
    if (!customCategoryInput.trim()) {
      toast({
        title: "Validation Error",
        description: "Category name cannot be empty",
        variant: "destructive"
      });
      return;
    }

    try {
      const addedCat = await addCategory(customCategoryInput.trim());
      await refreshCategories();
      setFormData(prev => ({ ...prev, category: addedCat }));
      setCustomCategoryInput('');
      setIsAddingNewCategory(false);
      toast({
        title: "Success",
        description: `Category "${addedCat}" added and selected!`
      });
    } catch (err: any) {
      toast({
        title: "Error",
        description: err?.message || "Failed to add category",
        variant: "destructive"
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate form data
    if (!formData.code.trim()) {
      toast({
        title: "Validation Error",
        description: "Product Code / SKU is required",
        variant: "destructive"
      });
      return;
    }

    if (!formData.name.trim()) {
      toast({
        title: "Validation Error",
        description: "Product name is required",
        variant: "destructive"
      });
      return;
    }

    if (!formData.category) {
      toast({
        title: "Validation Error", 
        description: "Please select a category",
        variant: "destructive"
      });
      return;
    }

    // Validation: Both prices required, numbers > 0
    if (formData.purchasePrice <= 0) {
      toast({
        title: "Validation Error",
        description: "Purchase price must be greater than 0",
        variant: "destructive"
      });
      return;
    }

    if (formData.sellingPrice <= 0) {
      toast({
        title: "Validation Error",
        description: "Selling price must be greater than 0",
        variant: "destructive"
      });
      return;
    }

    if (formData.stock < 0) {
      toast({
        title: "Validation Error",
        description: "Stock quantity cannot be negative",
        variant: "destructive"
      });
      return;
    }

    setLoading(true);

    try {
      const productCode = formData.code.trim() || `PRD-${Date.now().toString().slice(-6)}`;
      const calc = calculatePricing(formData.purchasePrice, formData.sellingPrice);

      // Save: purchasePrice, sellingPrice, profitPerUnit, interestPercent
      // Also save price for backward compatibility with existing code reading product.price
      const productRef = await addDoc(collection(db, 'products'), {
        code: productCode,
        name: formData.name.trim(),
        category: formData.category,
        purchasePrice: formData.purchasePrice,
        sellingPrice: formData.sellingPrice,
        price: formData.sellingPrice,
        profitPerUnit: calc.profitPerUnit ?? 0,
        interestPercent: calc.interestPercent ?? 0,
        stock: formData.stock,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await logActivity(
        'ADD_PRODUCT',
        `Added product "${formData.name.trim()}" (Code: ${productCode}, Category: ${formData.category}, Selling Price: Br ${formData.sellingPrice.toFixed(2)}, Stock: ${formData.stock})`,
        userProfile ? { uid: userProfile.uid, name: userProfile.name } : undefined,
        {
          productId: productRef.id,
          code: productCode,
          name: formData.name.trim(),
          category: formData.category,
          purchasePrice: formData.purchasePrice,
          sellingPrice: formData.sellingPrice,
          profitPerUnit: calc.profitPerUnit ?? 0,
          interestPercent: calc.interestPercent ?? 0,
          stock: formData.stock
        }
      );

      // Reset form
      setFormData({
        code: '',
        name: '',
        category: '',
        purchasePrice: 0,
        sellingPrice: 0,
        stock: 0,
        supplierName: '',
        invoiceNumber: ''
      });

      // Close modal and refresh products
      onClose();
      onProductAdded();

      toast({
        title: "Success",
        description: "Product added successfully!"
      });

    } catch (error) {
      console.error('Error adding product:', error);
      toast({
        title: "Error",
        description: "Failed to add product. Please try again.",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-bold">Add New Product</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Product Code / SKU *
            </label>
            <input
              type="text"
              value={formData.code}
              onChange={(e) => setFormData({ ...formData, code: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono text-sm"
              placeholder="e.g. PRD-1001 or scan barcode"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Product Name *
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              placeholder="Enter product name"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-gray-700">
                Category *
              </label>
              <button
                type="button"
                onClick={() => setIsAddingNewCategory(!isAddingNewCategory)}
                className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center"
              >
                <Plus size={12} className="mr-0.5" />
                {isAddingNewCategory ? 'Cancel' : 'New Category'}
              </button>
            </div>

            {isAddingNewCategory ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customCategoryInput}
                  onChange={(e) => setCustomCategoryInput(e.target.value)}
                  placeholder="Enter new category name..."
                  className="flex-1 px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
                />
                <button
                  type="button"
                  onClick={handleCreateInlineCategory}
                  className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700"
                >
                  Add
                </button>
              </div>
            ) : (
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                required
              >
                <option value="">Select Category</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Purchase Price (birr) *
            </label>
            <input
              type="number"
              value={formData.purchasePrice || ''}
              onChange={(e) => setFormData({ ...formData, purchasePrice: parseFloat(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              min="0"
              step="0.01"
              placeholder="0.00"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Selling Price (birr) *
            </label>
            <input
              type="number"
              value={formData.sellingPrice || ''}
              onChange={(e) => setFormData({ ...formData, sellingPrice: parseFloat(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              min="0"
              step="0.01"
              placeholder="0.00"
              required
            />
          </div>

          {/* Warning banner: Selling below cost (warns but does not block) */}
          {pricing.isBelowCost && (
            <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg flex items-center text-xs text-amber-800">
              <AlertTriangle size={15} className="mr-1.5 flex-shrink-0 text-amber-600" />
              <span>
                <strong>Warning:</strong> Selling below cost (Loss: -birr {Math.abs(pricing.profitPerUnit || 0).toFixed(2)} per unit).
              </span>
            </div>
          )}

          {/* Live Auto-calculated Read-only Box */}
          <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-lg space-y-2 text-sm">
            <div className="flex justify-between items-center">
              <span className="text-gray-600 font-medium text-xs uppercase tracking-wide">Profit per Unit:</span>
              <span className={`font-semibold text-sm ${
                pricing.profitPerUnit === null 
                  ? 'text-gray-400' 
                  : pricing.profitPerUnit > 0 
                  ? 'text-emerald-600' 
                  : pricing.profitPerUnit < 0 
                  ? 'text-rose-600' 
                  : 'text-gray-700'
              }`}>
                {pricing.profitPerUnit !== null ? `birr ${pricing.profitFormatted}` : '—'}
              </span>
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-gray-200">
              <span className="text-gray-600 font-medium text-xs uppercase tracking-wide">Interest Percentage:</span>
              <span className={`font-bold text-sm flex items-center ${
                pricing.interestPercent === null
                  ? 'text-gray-400'
                  : pricing.isPositive
                  ? 'text-emerald-600'
                  : 'text-rose-600'
              }`}>
                {pricing.isPositive && <TrendingUp size={14} className="mr-1" />}
                {pricing.isZeroOrNegative && <TrendingDown size={14} className="mr-1" />}
                {pricing.interestFormatted}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Initial Stock Quantity *
            </label>
            <input
              type="number"
              value={formData.stock || ''}
              onChange={(e) => setFormData({ ...formData, stock: parseInt(e.target.value) || 0 })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              min="0"
              placeholder="0"
              required
            />
          </div>

          <div className="flex space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Adding...' : 'Add Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddProductModal;
