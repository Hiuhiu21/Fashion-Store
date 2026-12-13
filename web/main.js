(function () {
  'use strict';

  const {
    apiRequest,
    formatVND,
    escapeHtml,
    getCart,
    saveCart,
    updateCartQty,
    removeFromCart,
    showToast,
  } = window.ShopApp;

  const container = document.getElementById('cart-container');
  const subtitle = document.getElementById('cart-subtitle');

  async function syncCartWithCatalog() {
    const cart = getCart();
    if (cart.length === 0) return [];
    try {
      const data = await apiRequest('/api/products');
      const map = new Map((data.products || []).map((p) => [p.id, p]));
      const synced = cart
        .filter((item) => map.has(item.productId))
        .map((item) => {
          const prod = map.get(item.productId);
          return {
            productId: prod.id,
            name: prod.name,
            price: prod.price,
            image: prod.image,
            color: prod.color,
            material: prod.material,
            care: prod.care,
            quantity: item.quantity,
          };
        });
      saveCart(synced);
      return synced;
    } catch {
      return cart;
    }
  }

  function renderCart() {
    const cart = getCart();
    const totalQty = cart.reduce((sum, item) => sum + item.quantity, 0);
    const totalAmount = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

    if (cart.length === 0) {
      subtitle.textContent = 'Hiện chưa có sản phẩm nào trong giỏ hàng';
      container.innerHTML = `
        <section class="panel empty-state" aria-label="Giỏ hàng trống">
          <i class="fas fa-shopping-bag" aria-hidden="true"></i>
          <h2>Giỏ hàng của bạn đang trống</h2>
          <p>Hãy quay lại cửa hàng để chọn những mẫu áo quần bạn yêu thích.</p>
          <a href="/index.html#products" class="btn btn-primary">Khám phá sản phẩm</a>
        </section>`;
      return;
    }

    subtitle.textContent = `Bạn đang có ${totalQty} sản phẩm trong giỏ hàng`;

    const itemsHtml = cart
      .map(
        (item) => `
        <article class="cart-item-card" data-id="${escapeHtml(item.productId)}">
          <img class="cart-item-image" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">
          <div class="cart-item-info">
            <h2>${escapeHtml(item.name)}</h2>
            <p>Màu sắc: ${escapeHtml(item.color || 'Tiêu chuẩn')} • Chất liệu: ${escapeHtml(item.material || '')}</p>
            <p class="cart-item-unit">Đơn giá: ${formatVND(item.price)}</p>
          </div>
          <div class="cart-item-controls">
            <div class="qty-stepper" aria-label="Điều chỉnh số lượng">
              <button type="button" class="qty-dec" aria-label="Giảm số lượng">−</button>
              <input type="number" class="qty-input" min="1" max="99" step="1" value="${item.quantity}" aria-label="Số lượng sản phẩm">
              <button type="button" class="qty-inc" aria-label="Tăng số lượng">+</button>
            </div>
            <span class="cart-line-total">${formatVND(item.price * item.quantity)}</span>
            <button type="button" class="btn btn-danger-outline remove-item-btn">
              <i class="fas fa-trash-alt" aria-hidden="true"></i> Xóa
            </button>
          </div>
        </article>`
      )
      .join('');

    container.innerHTML = `
      <div class="cart-layout">
        <section class="panel" aria-label="Danh sách sản phẩm trong giỏ">
          <div class="cart-list">${itemsHtml}</div>
        </section>

        <aside class="panel" aria-label="Tóm tắt thanh toán">
          <h2 style="font-size:1.15rem;color:var(--color-navy);margin-bottom:12px;">Tóm tắt đơn hàng</h2>
          <div class="summary-row">
            <span>Tổng số lượng</span>
            <strong>${totalQty} sản phẩm</strong>
          </div>
          <div class="summary-row">
            <span>Phí giao hàng (Demo)</span>
            <strong>Miễn phí</strong>
          </div>
          <div class="summary-row total">
            <span>Tổng cộng</span>
            <span class="amount">${formatVND(totalAmount)}</span>
          </div>
          <div class="summary-actions">
            <a href="/checkout/checkout.html" class="btn btn-accent">Tiến hành thanh toán</a>
            <a href="/index.html#products" class="btn btn-outline">Chọn thêm sản phẩm</a>
          </div>
        </aside>
      </div>`;

    container.querySelectorAll('.cart-item-card').forEach((card) => {
      const id = card.dataset.id;
      const input = card.querySelector('.qty-input');

      card.querySelector('.qty-dec').addEventListener('click', () => {
        const next = Math.max(1, (parseInt(input.value, 10) || 1) - 1);
        updateCartQty(id, next);
        renderCart();
      });

      card.querySelector('.qty-inc').addEventListener('click', () => {
        const next = Math.min(99, (parseInt(input.value, 10) || 1) + 1);
        updateCartQty(id, next);
        renderCart();
      });

      input.addEventListener('change', () => {
        const parsed = parseInt(input.value, 10);
        const valid = Number.isInteger(parsed) && parsed >= 1 ? Math.min(99, parsed) : 1;
        updateCartQty(id, valid);
        renderCart();
      });

      card.querySelector('.remove-item-btn').addEventListener('click', () => {
        removeFromCart(id);
        showToast('Đã xóa sản phẩm khỏi giỏ hàng');
        renderCart();
      });
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await syncCartWithCatalog();
    renderCart();
  });
})();
