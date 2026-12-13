(function () {
  'use strict';

  const {
    apiRequest,
    formatVND,
    escapeHtml,
    getCart,
    clearCart,
    getCurrentUser,
    showToast,
  } = window.ShopApp;

  const root = document.getElementById('checkout-root');

  function renderEmpty() {
    root.innerHTML = `
      <section class="panel empty-state">
        <i class="fas fa-shopping-basket" aria-hidden="true"></i>
        <h2>Chưa có sản phẩm để thanh toán</h2>
        <p>Giỏ hàng của bạn đang trống. Hãy chọn ít nhất 1 sản phẩm trước khi đặt hàng.</p>
        <a href="/index.html#products" class="btn btn-primary">Quay lại cửa hàng</a>
      </section>`;
  }

  function renderConfirmation(order) {
    const itemsHtml = order.items
      .map(
        (item) => `
        <div class="checkout-mini-item">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">
          <div class="checkout-mini-info">
            <strong>${escapeHtml(item.name)}</strong>
            <span>Số lượng: ${item.quantity} × ${formatVND(item.unitPrice)}</span>
          </div>
          <span class="checkout-mini-price">${formatVND(item.lineTotal)}</span>
        </div>`
      )
      .join('');

    root.innerHTML = `
      <section class="panel confirm-box" aria-live="polite">
        <div class="confirm-banner">
          <i class="fas fa-check-circle" aria-hidden="true"></i>
          <h2 class="page-title">Đặt hàng thành công!</h2>
          <p class="page-subtitle">Đơn hàng demo đã được lưu trên hệ thống máy chủ.</p>
          <div class="confirm-code">Mã đơn hàng: ${escapeHtml(order.id)}</div>
        </div>

        <div class="summary-row">
          <span>Người nhận</span>
          <strong>${escapeHtml(order.customer.fullName)} — ${escapeHtml(order.customer.phone)}</strong>
        </div>
        <div class="summary-row">
          <span>Địa chỉ giao hàng</span>
          <strong>${escapeHtml(order.customer.address)}, ${escapeHtml(order.customer.region)}</strong>
        </div>
        <div class="summary-row">
          <span>Hình thức thanh toán</span>
          <strong>${escapeHtml(order.paymentLabel)}</strong>
        </div>

        <h3 class="section-heading" style="margin-top:20px;">Chi tiết sản phẩm</h3>
        <div class="checkout-summary-list">${itemsHtml}</div>

        <div class="summary-row total">
          <span>Tổng thanh toán</span>
          <span class="amount">${formatVND(order.total)}</span>
        </div>

        <div class="confirm-actions">
          <a href="/orders/orders.html" class="btn btn-primary">Xem lịch sử đơn hàng</a>
          <a href="/index.html#products" class="btn btn-outline">Tiếp tục mua sắm</a>
        </div>
      </section>`;
  }

  async function renderCheckoutForm() {
    const cart = getCart();
    if (cart.length === 0) {
      renderEmpty();
      return;
    }

    const user = await getCurrentUser();
    const total = cart.reduce((sum, i) => sum + i.price * i.quantity, 0);

    const summaryHtml = cart
      .map(
        (item) => `
        <div class="checkout-mini-item">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">
          <div class="checkout-mini-info">
            <strong>${escapeHtml(item.name)}</strong>
            <span>SL: ${item.quantity} × ${formatVND(item.price)}</span>
          </div>
          <span class="checkout-mini-price">${formatVND(item.price * item.quantity)}</span>
        </div>`
      )
      .join('');

    root.innerHTML = `
      <div class="checkout-grid">
        <section class="panel" aria-label="Thông tin nhận hàng">
          <div id="checkout-alert"></div>
          <form id="checkout-form" novalidate>
            <h2 class="section-heading">1. Địa chỉ nhận hàng</h2>

            <div class="form-group">
              <label for="fullName"><i class="fas fa-user" aria-hidden="true"></i> Họ và tên</label>
              <input class="form-control" type="text" id="fullName" name="fullName" required
                placeholder="Nguyễn Văn A" value="${escapeHtml(user ? user.fullName : '')}">
              <div class="field-error" data-error="fullName"></div>
            </div>

            <div class="form-group">
              <label for="phone"><i class="fas fa-phone" aria-hidden="true"></i> Số điện thoại</label>
              <input class="form-control" type="tel" id="phone" name="phone" required
                placeholder="0901234567" value="${escapeHtml(user ? user.phone : '')}">
              <div class="field-error" data-error="phone"></div>
            </div>

            <div class="form-group">
              <label for="region"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> Tỉnh/Thành phố — Quận/Huyện</label>
              <input class="form-control" type="text" id="region" name="region" required
                placeholder="Thành phố Hà Nội - Quận Cầu Giấy">
              <div class="field-error" data-error="region"></div>
            </div>

            <div class="form-group">
              <label for="address"><i class="fas fa-home" aria-hidden="true"></i> Địa chỉ cụ thể</label>
              <input class="form-control" type="text" id="address" name="address" required
                placeholder="Số 12, Đường Xuân Thủy" value="${escapeHtml(user ? user.address : '')}">
              <div class="field-error" data-error="address"></div>
            </div>

            <h2 class="section-heading" style="margin-top:24px;">2. Hình thức thanh toán</h2>
            <div class="payment-options" role="radiogroup" aria-label="Hình thức thanh toán">
              <label class="payment-option">
                <input type="radio" name="paymentMethod" value="cod" checked>
                <div>
                  <strong>Thanh toán khi nhận hàng (COD)</strong>
                  <span>Thanh toán bằng tiền mặt khi nhận sản phẩm.</span>
                </div>
              </label>
              <label class="payment-option">
                <input type="radio" name="paymentMethod" value="online">
                <div>
                  <strong>Thanh toán online (Chế độ demo)</strong>
                  <span>Mô phỏng xác nhận thanh toán trực tuyến — không thu phí thật.</span>
                </div>
              </label>
            </div>
            <div class="field-error" data-error="paymentMethod"></div>

            <button type="submit" class="btn btn-accent submit-btn-full" id="submit-order-btn">
              Xác nhận đặt hàng (${formatVND(total)})
            </button>
          </form>
        </section>

        <aside class="panel" aria-label="Tóm tắt đơn hàng">
          <h2 class="section-heading">Đơn hàng (${cart.reduce((s, i) => s + i.quantity, 0)} sản phẩm)</h2>
          <div class="checkout-summary-list">${summaryHtml}</div>
          <div class="summary-row">
            <span>Phí vận chuyển</span>
            <strong>Miễn phí</strong>
          </div>
          <div class="summary-row total">
            <span>Tổng cộng</span>
            <span class="amount">${formatVND(total)}</span>
          </div>
        </aside>
      </div>`;

    const form = document.getElementById('checkout-form');
    const alertBox = document.getElementById('checkout-alert');
    const submitBtn = document.getElementById('submit-order-btn');

    function clearErrors() {
      alertBox.innerHTML = '';
      form.querySelectorAll('.field-error').forEach((el) => {
        el.textContent = '';
      });
    }

    function showFieldErrors(fields) {
      for (const [key, msg] of Object.entries(fields || {})) {
        const el = form.querySelector(`[data-error="${key}"]`);
        if (el) el.textContent = msg;
      }
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErrors();

      const fullName = form.fullName.value.trim();
      const phone = form.phone.value.replace(/[\s.-]/g, '').trim();
      const region = form.region.value.trim();
      const address = form.address.value.trim();
      const paymentRadio = form.querySelector('input[name="paymentMethod"]:checked');
      const paymentMethod = paymentRadio ? paymentRadio.value : '';

      const clientErrors = {};
      if (fullName.length < 2) clientErrors.fullName = 'Vui lòng nhập họ và tên (tối thiểu 2 ký tự).';
      if (!/^0\d{9,10}$/.test(phone)) clientErrors.phone = 'Số điện thoại cần 10–11 chữ số và bắt đầu bằng 0.';
      if (region.length < 2) clientErrors.region = 'Vui lòng nhập Tỉnh/Thành phố và Quận/Huyện.';
      if (address.length < 4) clientErrors.address = 'Vui lòng nhập địa chỉ cụ thể.';
      if (!paymentMethod) clientErrors.paymentMethod = 'Vui lòng chọn hình thức thanh toán.';

      if (Object.keys(clientErrors).length > 0) {
        showFieldErrors(clientErrors);
        alertBox.innerHTML = '<div class="alert alert-error">Vui lòng kiểm tra lại các trường bị thiếu hoặc chưa đúng định dạng.</div>';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang gửi đơn hàng...';

      try {
        const latestCart = getCart();
        const payload = {
          customer: { fullName, phone, region, address },
          paymentMethod,
          items: latestCart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        };
        const data = await apiRequest('/api/orders', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        clearCart();
        showToast('Đặt hàng thành công!');
        renderConfirmation(data.order);
      } catch (err) {
        showFieldErrors(err.fields);
        alertBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        submitBtn.disabled = false;
        submitBtn.textContent = `Xác nhận đặt hàng (${formatVND(total)})`;
      }
    });
  }

  document.addEventListener('DOMContentLoaded', renderCheckoutForm);
})();
