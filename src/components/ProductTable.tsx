import React, { useState, useEffect } from 'react';
import { Package, Plus, Edit, Trash2, FileSpreadsheet, Tag, X } from 'lucide-react';
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useToast } from "@/hooks/use-toast";
import AddProductModal from './AddProductModal';
import EditProductModal from './EditProductModal';
import ImportProductsModal from './ImportProductsModal';
import CategoryManager from './CategoryManager';
import { useAuth } from '../contexts/AuthContext';
import { useCategories } from '../contexts/CategoryContext';
import { logActivity } from '../lib/activityLogger';

interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  purchasePrice?: number;
  sellingPrice?: number;
  interestPercent?: number;
  profitPerUnit?: number;
  stock: number;
  price: number;
}

const ProductTable = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const { categories, refreshCategories } = useCategories();
  const { userProfile } = useAuth();

  useEffect(() => {
    refreshCategories();

    // Real-time synchronization: product list and stock counts reflect new numbers immediately
    const unsubscribe = onSnapshot(collection(db, 'products'), (snapshot) => {
      const productsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Product[];
      setProducts(productsData);
      setLoading(false);
    }, (error) => {
      console.error('Error listening to products:', error);
      setLoading(false);
    });

    const handleInventoryUpdate = () => {
      fetchProducts();
    };
    window.addEventListener('inventory-updated', handleInventoryUpdate);

    return () => {
      unsubscribe();
      window.removeEventListener('inventory-updated', handleInventoryUpdate);
    };
  }, []);

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const productsSnapshot = await getDocs(collection(db, 'products'));
      const productsData = productsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Product[];
      setProducts(productsData);
    } catch (error) {
      console.error('Error fetching products:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    const productToDelete = products.find(product => product.id === productId);
    if (confirm('Are you sure you want to delete this product?')) {
      try {
        await deleteDoc(doc(db, 'products', productId));
        setProducts(products.filter(product => product.id !== productId));

        await logActivity(
          'DELETE_PRODUCT',
          `Deleted product "${productToDelete?.name || 'Unknown'}" (Code: ${productToDelete?.code || 'N/A'}, Category: ${productToDelete?.category || 'N/A'}, Price: Br ${(productToDelete?.price || 0).toFixed(2)}, Stock: ${productToDelete?.stock ?? 0})`,
          userProfile ? { uid: userProfile.uid, name: userProfile.name } : undefined,
          {
            productId,
            code: productToDelete?.code,
            name: productToDelete?.name,
            category: productToDelete?.category,
            price: productToDelete?.price,
            stock: productToDelete?.stock
          }
        );
      } catch (error) {
        console.error('Error deleting product:', error);
      }
    }
  };

  const handleEditProduct = (product: Product) => {
    setSelectedProduct(product);
    setIsEditModalOpen(true);
  };

  const filteredProducts = products.filter(product => {
    const term = searchTerm.toLowerCase();
    const nameMatch = product.name.toLowerCase().includes(term);
    const codeMatch = product.code ? product.code.toLowerCase().includes(term) : false;
    const searchMatch = nameMatch || codeMatch;
    const categoryMatch = selectedCategory
      ? product.category?.trim().toLowerCase() === selectedCategory.trim().toLowerCase()
      : true;
    return searchMatch && categoryMatch;
  });

  return (
    <>
      <div className="bg-white rounded-lg shadow-sm border">
        <div className="p-6 border-b">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center">
              <Package className="text-blue-600 mr-3" size={24} />
              <h3 className="text-lg font-semibold text-gray-900">Products</h3>
            </div>
            
            <div className="flex items-center space-x-3">
              <button
                onClick={() => setIsCategoryModalOpen(true)}
                className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors flex items-center shadow-sm text-sm font-medium"
              >
                <Tag size={16} className="mr-2" />
                Categories
              </button>
              <button
                onClick={() => setIsImportModalOpen(true)}
                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center shadow-sm text-sm font-medium"
              >
                <FileSpreadsheet size={16} className="mr-2" />
                Import Excel
              </button>
              <button 
                onClick={() => setIsAddModalOpen(true)}
                className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors flex items-center shadow-sm text-sm font-medium"
              >
                <Plus size={16} className="mr-2" />
                Add Product
              </button>
            </div>
          </div>
        </div>

        <div className="p-4">
          <div className="mb-4 flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <input
                type="text"
                placeholder="Search products by code or name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white min-w-[200px]"
            >
              <option value="">All Categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Code</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Product</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Price</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Interest %</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Stock</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredProducts.map((product) => (
                <tr key={product.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="font-mono text-xs px-2 py-1 bg-gray-100 text-gray-700 rounded border border-gray-200">
                      {product.code || 'N/A'}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-medium text-gray-900">{product.name}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-gray-900">
                    {product.category}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-gray-900">
                    birr {product.price?.toFixed(2)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-xs">
                    {product.interestPercent !== undefined && product.interestPercent !== null ? (
                      <span className={`font-semibold ${
                        product.interestPercent > 0 
                          ? 'text-emerald-600' 
                          : product.interestPercent < 0 
                          ? 'text-rose-600' 
                          : 'text-gray-600'
                      }`}>
                        {product.interestPercent >= 0 ? '+' : ''}{product.interestPercent.toFixed(2)}%
                      </span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`px-2 py-1 text-xs rounded-full ${
                      product.stock < 10 
                        ? 'bg-red-100 text-red-800' 
                        : product.stock < 50 
                        ? 'bg-yellow-100 text-yellow-800'
                        : 'bg-green-100 text-green-800'
                    }`}>
                      {product.stock} units
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex space-x-2">
                      <button 
                        onClick={() => handleEditProduct(product)}
                        className="text-blue-600 hover:text-blue-800"
                        title="Edit product"
                      >
                        <Edit size={16} />
                      </button>
                      <button 
                        onClick={() => handleDeleteProduct(product.id)}
                        className="text-red-600 hover:text-red-800"
                        title="Delete product"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredProducts.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            {searchTerm || selectedCategory ? 'No products found matching your search.' : 'No products found.'}
          </div>
        )}
      </div>

      {userProfile?.role === 'admin' && (
        <>
          <AddProductModal 
            isOpen={isAddModalOpen}
            onClose={() => setIsAddModalOpen(false)}
            onProductAdded={fetchProducts}
          />

          <EditProductModal 
            isOpen={isEditModalOpen}
            onClose={() => setIsEditModalOpen(false)}
            onProductUpdated={fetchProducts}
            product={selectedProduct}
          />

          <ImportProductsModal
            isOpen={isImportModalOpen}
            onClose={() => setIsImportModalOpen(false)}
            onProductsImported={fetchProducts}
          />

          {isCategoryModalOpen && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white dark:bg-gray-800 rounded-lg w-full max-w-3xl max-h-[90vh] overflow-y-auto relative p-2">
                <button
                  onClick={() => {
                    setIsCategoryModalOpen(false);
                    fetchProducts();
                    refreshCategories();
                  }}
                  className="absolute top-4 right-4 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 z-10"
                >
                  <X size={24} />
                </button>
                <CategoryManager onCategoriesChanged={() => {
                  fetchProducts();
                  refreshCategories();
                }} />
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
};

export default ProductTable;
