/**
 * firebase.js — Local Storage Implementation
 * 
 * Data is stored in browser's localStorage.
 * No Firebase account required.
 */

const STORAGE_KEY = 'gestion-stock-products';

// ─── Helper Functions ───────────────────────────────────────────────────────

export function getProducts() {
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? JSON.parse(data) : [];
}

export function saveProducts(products) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
}

export function addProduct(product) {
  const products = getProducts();
  const newProduct = {
    ...product,
    id: generateId(),
    createdAt: new Date().toISOString(),
  };
  products.unshift(newProduct);
  saveProducts(products);
  return newProduct;
}

export function updateProduct(id, data) {
  const products = getProducts();
  const index = products.findIndex(p => p.id === id);
  if (index !== -1) {
    products[index] = { ...products[index], ...data };
    saveProducts(products);
    return products[index];
  }
  return null;
}

export function deleteProduct(id) {
  const products = getProducts();
  const filtered = products.filter(p => p.id !== id);
  saveProducts(filtered);
  return true;
}

function generateId() {
  return 'prod_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// Compatibility shims for old Firestore API usage
export const db = null;
export const collection = () => ({ withConverter: () => null });
export const addDoc = (col, data) => addProduct(data);
export const updateDoc = (docRef, data) => updateProduct(docRef.id || docRef, data);
export const deleteDoc = (docRef) => deleteProduct(docRef.id || docRef);
export const doc = (db, col, id) => ({ id });
export const onSnapshot = (q, callback) => {
  // Initial load
  const products = getProducts();
  callback({ docs: products.map(p => ({ id: p.id, data: () => p })) });

  // Listen for storage changes
  const handler = (e) => {
    if (e.key === STORAGE_KEY) {
      const products = getProducts();
      callback({ docs: products.map(p => ({ id: p.id, data: () => p })) });
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
};
export const query = (col, ...args) => col;
export const orderBy = (field, dir) => field;
export const serverTimestamp = () => new Date().toISOString();
