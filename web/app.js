(function () {
  'use strict';

  const CART_KEY = 'th_cart_v1';
  let cachedUserPromise = null;

  function formatVND(amount) {
    return `${Number(amount || 0).toLocaleString('vi-VN')} VNĐ`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function apiRequest(url, options = {}) {
    const config = {
      credentials: 'same-origin',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      ...options,
    };
    const res = await fetch(url, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Yêu cầu thất bại (${res.status})`);
      err.status = res.status;
      err.fields = data.fields || {};
      throw err;
    }
    return data;
  }

  function getCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item) =>
          item &&
          typeof item.productId === 'string' &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0
      );
    } catch {
      return [];
    }
  }

  function saveCart(items) {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent('cart:updated'));
    updateCartBadge();
  }

  function addToCart(product, qty = 1) {
    const cart = getCart();
    const existing = cart.find((i) => i.productId === product.id);
    if (existing) {
      existing.quantity = Math.min(99, existing.quantity + qty);
    } else {
      cart.push({
        productId: product.id,
        name: product.name,
        price: product.price,
        image: product.image,
        color: product.color || '',
        material: product.material || '',
        care: product.care || '',
        quantity: Math.min(99, Math.max(1, qty)),
      });
    }
    saveCart(cart);
    return cart;
  }

  function updateCartQty(productId, qty) {
    const cleanQty = Math.min(99, Math.max(1, Math.floor(Number(qty) || 1)));
    const cart = getCart().map((item) =>
      item.productId === productId ? { ...item, quantity: cleanQty } : item
    );
    saveCart(cart);
    return cart;
  }

  function removeFromCart(productId) {
    const cart = getCart().filter((item) => item.productId !== productId);
    saveCart(cart);
    return cart;
  }

  function clearCart() {
    saveCart([]);
  }

  function getCartCount() {
    return getCart().reduce((sum, item) => sum + item.quantity, 0);
  }

  function updateCartBadge() {
    const badge = document.getElementById('cart-count');
    if (!badge) return;
    const count = getCartCount();
    badge.textContent = String(count);
    badge.dataset.count = String(count);
  }

  function getCurrentUser(forceRefresh = false) {
    if (!cachedUserPromise || forceRefresh) {
      cachedUserPromise = apiRequest('/api/auth/me')
        .then((data) => data.user || null)
        .catch(() => null);
    }
    return cachedUserPromise;
  }

  let toastTimer = null;
  function showToast(message, type = 'success') {
    let el = document.getElementById('app-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'app-toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = `toast ${type === 'error' ? 'error' : ''} show`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  async function initHeader() {
    updateCartBadge();
    window.addEventListener('storage', (e) => {
      if (e.key === CART_KEY) updateCartBadge();
    });

    const navbar = document.querySelector('.navbar');
    const searchBar = document.querySelector('.search-bar');
    const menuBtn = document.getElementById('menu-btn');
    const searchBtn = document.getElementById('search-btn');
    const headerSearchForm = document.getElementById('header-search-form');
    const headerSearchInput = document.getElementById('header-search-input');

    if (menuBtn && navbar) {
      menuBtn.addEventListener('click', () => {
        const isOpen = navbar.classList.toggle('active');
        menuBtn.setAttribute('aria-expanded', String(isOpen));
        if (searchBar) searchBar.classList.remove('active');
      });
    }

    if (searchBtn && searchBar) {
      searchBtn.addEventListener('click', () => {
        const isOpen = searchBar.classList.toggle('active');
        searchBtn.setAttribute('aria-expanded', String(isOpen));
        if (navbar) navbar.classList.remove('active');
        if (isOpen && headerSearchInput) headerSearchInput.focus();
      });
    }

    if (headerSearchForm && headerSearchInput) {
      headerSearchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = headerSearchInput.value.trim();
        window.location.href = q ? `/index.html?q=${encodeURIComponent(q)}#products` : '/index.html#products';
      });
    }

    const user = await getCurrentUser();
    const userLabel = document.getElementById('account-nav-label');
    if (userLabel && user) {
      const shortName = user.fullName.trim().split(/\s+/).slice(-1)[0];
      userLabel.textContent = shortName;
    }
  }

  document.addEventListener('DOMContentLoaded', initHeader);

  window.ShopApp = {
    formatVND,
    escapeHtml,
    apiRequest,
    getCart,
    saveCart,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    getCartCount,
    updateCartBadge,
    getCurrentUser,
    showToast,
  };
})();
