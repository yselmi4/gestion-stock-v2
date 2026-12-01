/**
 * app.js — Renderer Logic (Local Storage)
 *
 * Direct localStorage access for data persistence.
 * Excel export via Electron IPC.
 */

// ─── State ────────────────────────────────────────────────────────────────────
let allProducts      = [];
let editingProductId = null;
let currentView      = 'dashboard';

// ─── DOM Refs ─────────────────────────────────────────────────────────────────
const searchInput = document.getElementById('search-input');

// ─────────────────────────────────────────────────────────────────────────────
//  REAL-TIME FIRESTORE LISTENER
// ─────────────────────────────────────────────────────────────────────────────

(function startRealtimeListener() {
  // For localStorage, we use periodic polling for cross-tab sync
  const loadProducts = () => {
    // Dynamic import to get the getProducts function
    import('./firebase.js').then(({ getProducts }) => {
      allProducts = getProducts();
      renderCurrentView();
    });
  };

  // Initial load
  loadProducts();

  // Poll for changes every 2 seconds (for cross-tab sync)
  setInterval(loadProducts, 2000);
})();

// ─────────────────────────────────────────────────────────────────────────────
//  NAVIGATION
// ─────────────────────────────────────────────────────────────────────────────

document.querySelectorAll('.nav-link').forEach((link) => {
  link.addEventListener('click', () => navigateTo(link.dataset.view));
});

function navigateTo(viewName) {
  currentView = viewName;
  document.querySelectorAll('.nav-link').forEach((l) =>
    l.classList.toggle('active', l.dataset.view === viewName));
  document.querySelectorAll('.view').forEach((v) =>
    v.classList.toggle('active', v.id === `view-${viewName}`));
  renderCurrentView();
}

function renderCurrentView() {
  switch (currentView) {
    case 'dashboard': renderDashboard(); break;
    case 'products':  renderProductsTable(getFilteredProducts()); break;
    case 'alerts':    renderAlerts(); break;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  DASHBOARD
// ─────────────────────────────────────────────────────────────────────────────

function renderDashboard() {
  const total    = allProducts.length;
  const lowStock = allProducts.filter((p) => p.quantity <= p.minStock);
  const totalVal = allProducts.reduce((s, p) => s + (p.price * p.quantity), 0);
  const cats     = new Set(allProducts.map((p) => p.category)).size;

  document.getElementById('stat-total').textContent  = total;
  document.getElementById('stat-alerts').textContent = lowStock.length;
  document.getElementById('stat-value').textContent  = formatCurrency(totalVal);
  document.getElementById('stat-cats').textContent   = cats;

  const recentEl = document.getElementById('recent-products');
  if (!recentEl) return;

  if (allProducts.length === 0) {
    recentEl.innerHTML = `<p class="empty-state">Aucun produit. Cliquez sur "+ Ajouter un produit" pour commencer.</p>`;
    return;
  }

  recentEl.innerHTML = allProducts.slice(0, 6).map((p) => `
    <div class="recent-item ${p.quantity <= p.minStock ? 'low' : ''}">
      <div class="recent-info">
        <span class="recent-name">${escHtml(p.name)}</span>
        <span class="recent-cat">${escHtml(p.category)}</span>
      </div>
      <div class="recent-stats">
        <span class="recent-qty ${p.quantity <= p.minStock ? 'danger' : ''}">
          ${p.quantity <= p.minStock ? '⚠ ' : ''}${p.quantity} unités
        </span>
        <span class="recent-price">${formatCurrency(p.price)}</span>
      </div>
    </div>
  `).join('');
}

// ─────────────────────────────────────────────────────────────────────────────
//  PRODUCTS TABLE
// ─────────────────────────────────────────────────────────────────────────────

function getFilteredProducts() {
  const q = (searchInput?.value || '').toLowerCase().trim();
  return q ? allProducts.filter((p) => p.name.toLowerCase().includes(q)) : allProducts;
}

function renderProductsTable(products) {
  const tbody = document.getElementById('products-tbody');
  if (!tbody) return;

  if (products.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="8" class="empty-state">
        ${searchInput?.value ? 'Aucun résultat pour votre recherche.' : 'Aucun produit. Ajoutez-en un !'}
      </td></tr>`;
    return;
  }

  tbody.innerHTML = products.map((p) => {
    const isLow     = p.quantity <= p.minStock;
    const stockVal  = (p.price || 0) * (p.quantity || 0);
    return `
    <tr class="${isLow ? 'row-alert' : ''}">
      <td>
        <span class="product-name">${escHtml(p.name)}</span>
        ${isLow ? `<span class="badge-alert">⚠ Stock bas</span>` : ''}
      </td>
      <td><span class="cat-pill cat-${slugify(p.category)}">${escHtml(p.category)}</span></td>
      <td class="text-right mono">${formatCurrency(p.price)}</td>
      <td class="text-right mono ${isLow ? 'text-danger fw-bold' : ''}">${p.quantity}</td>
      <td class="text-right mono">${p.minStock}</td>
      <td class="text-right mono">${formatCurrency(stockVal)}</td>
      <td class="text-muted">${formatDate(p.createdAt)}</td>
      <td class="actions-cell">
        <button class="btn-icon btn-edit" type="button" data-action="edit" data-id="${escHtml(p.id)}" title="Modifier" aria-label="Modifier">
          <span aria-hidden="true">&#9998;&#65039;</span>
        </button>
        <button class="btn-icon btn-delete" type="button" data-action="delete" data-id="${escHtml(p.id)}" title="Supprimer" aria-label="Supprimer">
          <span aria-hidden="true">&#128465;&#65039;</span>
        </button>
      </td>
    </tr>`;
  }).join('');
}

// Live search
searchInput?.addEventListener('input', () => {
  if (currentView === 'products') renderProductsTable(getFilteredProducts());
});

// ─────────────────────────────────────────────────────────────────────────────
//  ALERTS VIEW
// ─────────────────────────────────────────────────────────────────────────────

function renderAlerts() {
  const alertEl     = document.getElementById('alerts-list');
  if (!alertEl) return;
  const lowProducts = allProducts.filter((p) => p.quantity <= p.minStock);

  if (lowProducts.length === 0) {
    alertEl.innerHTML = `<div class="alert-empty">✅ Tous les stocks sont suffisants !</div>`;
    return;
  }

  alertEl.innerHTML = lowProducts.map((p) => `
    <div class="alert-card">
      <div class="alert-icon">⚠️</div>
      <div class="alert-body">
        <h3>${escHtml(p.name)}</h3>
        <p class="alert-cat">${escHtml(p.category)}</p>
        <div class="alert-meters">
          <span class="meter-label">Actuel : <strong class="text-danger">${p.quantity}</strong></span>
          <span class="meter-sep">|</span>
          <span class="meter-label">Minimum : <strong>${p.minStock}</strong></span>
          <span class="meter-sep">|</span>
          <span class="meter-label">Manque : <strong class="text-danger">${Math.max(0, p.minStock - p.quantity + 1)}</strong> unités</span>
        </div>
      </div>
      <div class="alert-actions">
        <button class="btn-sm" type="button" data-action="edit" data-id="${escHtml(p.id)}">Mettre à jour</button>
      </div>
    </div>
  `).join('');
}

// ─────────────────────────────────────────────────────────────────────────────
//  PRODUCT MODAL
// ─────────────────────────────────────────────────────────────────────────────



const modal       = document.getElementById('product-modal');
const modalTitle  = document.getElementById('modal-title');
const productForm = document.getElementById('product-form');

function closeModal() {
  modal.classList.remove('open');
  editingProductId = null;
  productForm.reset();
}
window.closeModal = closeModal;

function openAddModal() {
  editingProductId = null;
  modalTitle.textContent = 'Ajouter un produit';
  productForm.reset();
  modal.classList.add('open');
  document.getElementById('field-name').focus();
}
window.openAddModal = openAddModal;

document.getElementById('btn-add-product')?.addEventListener('click', openAddModal);
document.getElementById('btn-add-product-dash')?.addEventListener('click', openAddModal);

window.openEditModal = function(id) {
  const p = allProducts.find((x) => x.id === id);
  if (!p) return;
  editingProductId = id;
  modalTitle.textContent = 'Modifier le produit';
  document.getElementById('field-name').value     = p.name     || '';
  document.getElementById('field-category').value = p.category || '';
  document.getElementById('field-price').value    = p.price    || 0;
  document.getElementById('field-qty').value      = p.quantity || 0;
  document.getElementById('field-min').value      = p.minStock || 0;
  modal.classList.add('open');
};

document.getElementById('btn-modal-close').addEventListener('click', closeModal);
document.getElementById('btn-modal-cancel')?.addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

productForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = productForm.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Enregistrement…';

  const data = {
    name:     document.getElementById('field-name').value.trim(),
    category: document.getElementById('field-category').value,
    price:    parseFloat(document.getElementById('field-price').value) || 0,
    quantity: parseInt(document.getElementById('field-qty').value)     || 0,
    minStock: parseInt(document.getElementById('field-min').value)     || 0,
  };

  if (!data.name || !data.category) {
    showToast('Veuillez remplir tous les champs obligatoires.', 'error');
    btn.disabled = false;
    btn.textContent = 'Enregistrer';
    return;
  }

  try {
    if (editingProductId) {
      const { updateProduct, getProducts } = await import('./firebase.js');
      updateProduct(editingProductId, data);
      allProducts = getProducts();
      showToast('Produit mis à jour avec succès.', 'success');
    } else {
      const { addProduct, getProducts } = await import('./firebase.js');
      addProduct(data);
      allProducts = getProducts();
      showToast('Produit ajouté avec succès !', 'success');
    }
    renderCurrentView();
    closeModal();
  } catch (err) {
    console.error(err);
    showToast('Erreur : ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enregistrer';
  }
});

// ─────────────────────────────────────────────────────────────────────────────
//  DELETE
// ─────────────────────────────────────────────────────────────────────────────

const deleteDialog      = document.getElementById('delete-dialog');
const deleteProductName = document.getElementById('delete-product-name');
let pendingDeleteId     = null;

window.confirmDelete = function(id, name) {
  pendingDeleteId = id;
  deleteProductName.textContent = name;
  deleteDialog.classList.add('open');
};

document.addEventListener('click', (e) => {
  const actionButton = e.target.closest('[data-action]');
  if (!actionButton) return;

  const { action, id } = actionButton.dataset;
  if (!id) return;

  if (action === 'edit') {
    window.openEditModal(id);
    return;
  }

  if (action === 'delete') {
    const product = allProducts.find((p) => p.id === id);
    window.confirmDelete(id, product?.name || '');
  }
});

document.getElementById('btn-delete-confirm').addEventListener('click', async () => {
  if (!pendingDeleteId) return;
  try {
    const { deleteProduct, getProducts } = await import('./firebase.js');
    deleteProduct(pendingDeleteId);
    allProducts = getProducts();
    renderCurrentView();
    showToast('Produit supprimé.', 'info');
  } catch (err) {
    showToast('Erreur de suppression.', 'error');
  } finally {
    deleteDialog.classList.remove('open');
    pendingDeleteId = null;
  }
});

document.getElementById('btn-delete-cancel').addEventListener('click', () => {
  deleteDialog.classList.remove('open');
  pendingDeleteId = null;
});

// ─────────────────────────────────────────────────────────────────────────────
//  EXPORTS
// ─────────────────────────────────────────────────────────────────────────────

// Excel export — sends serializable data to main process
document.getElementById('btn-export-excel').addEventListener('click', async () => {
  if (allProducts.length === 0) { showToast('Aucun produit à exporter.', 'info'); return; }

  showToast('Génération du fichier Excel…', 'info');

  // Serialize products (Firestore Timestamps aren't plain objects)
  const serialized = allProducts.map((p) => ({
    ...p,
    createdAt: p.createdAt?.toDate
      ? { toDate: null, _serialized: p.createdAt.toDate().toLocaleDateString('fr-FR') }
      : null,
  }));

  const result = await window.electronAPI.exportExcel(serialized);
  if (result.success) {
    showToast(`Excel exporté → ${result.filePath.split(/[\\/]/).pop()}`, 'success');
  } else if (result.error) {
    showToast('Erreur export Excel : ' + result.error, 'error');
  }
});

// JSON export
document.getElementById('btn-export-json').addEventListener('click', async () => {
  if (allProducts.length === 0) { showToast('Aucun produit à exporter.', 'info'); return; }

  const serialized = allProducts.map((p) => ({
    ...p,
    createdAt: p.createdAt?.toDate ? p.createdAt.toDate().toISOString() : null,
  }));

  const result = await window.electronAPI.exportJSON(serialized);
  if (result.success) {
    showToast(`JSON exporté → ${result.filePath.split(/[\\/]/).pop()}`, 'success');
  } else if (result.error) {
    showToast('Erreur export JSON : ' + result.error, 'error');
  }
});

// ─────────────────────────────────────────────────────────────────────────────
//  WINDOW CONTROLS
// ─────────────────────────────────────────────────────────────────────────────

document.getElementById('btn-win-min').addEventListener('click',   () => window.electronAPI.minimizeWindow());
document.getElementById('btn-win-max').addEventListener('click',   () => window.electronAPI.maximizeWindow());
document.getElementById('btn-win-close').addEventListener('click', () => window.electronAPI.closeWindow());

// ─────────────────────────────────────────────────────────────────────────────
//  TOAST NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast     = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || 'ℹ'}</span>
    <span class="toast-msg">${escHtml(message)}</span>
  `;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));
  setTimeout(() => {
    toast.classList.remove('show');
    toast.addEventListener('transitionend', () => toast.remove());
  }, 3500);
}

// ─────────────────────────────────────────────────────────────────────────────
//  UTILITIES
// ─────────────────────────────────────────────────────────────────────────────

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('fr-TN', {
    style: 'currency', currency: 'TND', minimumFractionDigits: 3,
  }).format(amount || 0);
}

function formatDate(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function slugify(str) {
  return (str || '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}
