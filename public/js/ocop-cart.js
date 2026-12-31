/**
 * LECO-LINK Unified E-Commerce Shopping Cart
 * Shared across City Portal (/, /ocop, /ocop/:id) & all Locality Microsites (/dia-phuong/:slug/shop)
 * Uses inline SVGs so icons render crisply regardless of Font Awesome / Bootstrap Icons.
 */
(function () {
  'use strict';

  const FREESHIP_THRESHOLD = 300000;
  const DEFAULT_SHIP_FEE = 25000;

  function getAuth() {
    return (window.LECO_AUTH && window.LECO_AUTH.loggedIn) ? window.LECO_AUTH : { loggedIn: false };
  }

  function isLoggedIn() {
    return Boolean(getAuth().loggedIn);
  }

  function loginUrl() {
    const next = window.location.pathname + window.location.search;
    return '/dang-nhap?next=' + encodeURIComponent(next);
  }

  function storageKey() {
    const auth = getAuth();
    return auth.loggedIn && auth.id ? ('leco_ocop_cart_' + auth.id) : 'leco_ocop_cart_guest';
  }

  function historyKey() {
    const auth = getAuth();
    return auth.loggedIn && auth.id ? ('leco_ocop_orders_' + auth.id) : 'leco_ocop_orders_guest';
  }

  function requireLogin(msg) {
    showToast(msg || 'Vui lòng đăng nhập tài khoản để thêm vào giỏ và mua hàng!', false, true);
    setTimeout(() => {
      window.location.href = loginUrl();
    }, 950);
  }

  const SVG = {
    cart: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    store: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1-5h16l1 5"/><path d="M3 9v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V9"/><path d="M9 21V13h6v8"/></svg>',
    check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="8 12.5 10.8 15.2 16 9.5"/></svg>',
    checkBig: '<svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="8 12.5 10.8 15.2 16 9.5"/></svg>',
    truck: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
    receipt: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/></svg>'
  };

  function fmtVnd(val) {
    const n = Number(val) || 0;
    return n > 0 ? new Intl.NumberFormat('vi-VN').format(n) + 'đ' : 'Liên hệ';
  }

  function escHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadCart() {
    if (!isLoggedIn()) return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey()) || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.map((i) => ({
        ...i,
        selected: i.selected !== false,
        qty: Math.max(1, parseInt(i.qty, 10) || 1),
        price: Math.max(0, parseInt(i.price, 10) || 0)
      }));
    } catch {
      return [];
    }
  }

  function saveCart(items) {
    if (!isLoggedIn()) return;
    try {
      localStorage.setItem(storageKey(), JSON.stringify(items));
    } catch (_) {}
    updateBadges();
  }

  function loadOrderHistory() {
    if (!isLoggedIn()) return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(historyKey()) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveOrderHistory(order) {
    if (!isLoggedIn()) return;
    try {
      const list = loadOrderHistory();
      list.unshift(order);
      localStorage.setItem(historyKey(), JSON.stringify(list.slice(0, 15)));
    } catch (_) {}
  }

  function totalCount(items) {
    return (items || loadCart()).reduce((s, i) => s + (parseInt(i.qty, 10) || 1), 0);
  }

  function selectedItems(items) {
    return (items || loadCart()).filter((i) => i.selected !== false);
  }

  function selectedSubtotal(items) {
    return selectedItems(items).reduce((s, i) => s + ((parseInt(i.price, 10) || 0) * (parseInt(i.qty, 10) || 1)), 0);
  }

  function injectStyles() {
    if (document.getElementById('leco-cart-styles')) return;
    const style = document.createElement('style');
    style.id = 'leco-cart-styles';
    style.textContent = `
      .ocop-cart-nav-btn { position: relative; cursor: pointer; }
      .ocop-cart-badge {
        position: absolute;
        top: -5px;
        right: -5px;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 999px;
        background: #922724;
        color: #ffffff;
        font-size: 0.68rem;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        box-shadow: 0 2px 6px rgba(146,39,36,0.35);
      }
      .ocop-cart-badge[hidden] { display: none !important; }
      .leco-cart-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.52);
        backdrop-filter: blur(3px);
        z-index: 100080;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.25s ease;
      }
      .leco-cart-backdrop.open { opacity: 1; pointer-events: auto; }
      .leco-cart-drawer {
        position: fixed;
        top: 0;
        right: 0;
        width: min(470px, 100vw);
        height: 100vh;
        background: #f8fafc;
        z-index: 100090;
        box-shadow: -14px 0 42px rgba(0, 0, 0, 0.2);
        transform: translateX(105%);
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
        display: flex;
        flex-direction: column;
        font-family: 'Archivo', system-ui, -apple-system, sans-serif;
        color: #1e293b;
      }
      .leco-cart-drawer.open { transform: translateX(0); }
      .leco-cart-header {
        padding: 16px 20px 12px;
        border-bottom: 1px solid #e2e8f0;
        background: #ffffff;
      }
      .leco-cart-header-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .leco-cart-header h3 {
        margin: 0;
        font-size: 1.05rem;
        font-weight: 800;
        color: #1c0b0a;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .leco-cart-tabs {
        display: flex;
        gap: 6px;
        margin-top: 12px;
      }
      .leco-cart-tab {
        flex: 1;
        padding: 7px 10px;
        border-radius: 999px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        color: #475569;
        font-size: 0.78rem;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: all 0.2s;
      }
      .leco-cart-tab.active {
        background: #922724;
        color: #ffffff;
        border-color: #922724;
      }
      .leco-cart-close {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: 1px solid #e2e8f0;
        background: #fff;
        color: #1c0b0a;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .leco-cart-close:hover { background: #922724; color: #fff; border-color: #922724; }
      .leco-freeship-bar {
        background: #ecfdf5;
        border-bottom: 1px solid #bbf7d0;
        padding: 9px 20px;
        font-size: 0.76rem;
        font-weight: 600;
        color: #166534;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .leco-freeship-track {
        height: 5px;
        background: #dcfce7;
        border-radius: 999px;
        overflow: hidden;
      }
      .leco-freeship-fill {
        height: 100%;
        background: linear-gradient(90deg, #16a34a, #1e5a3e);
        border-radius: 999px;
        transition: width 0.3s ease;
      }
      .leco-cart-selectbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 20px;
        background: #ffffff;
        border-bottom: 1px solid #e2e8f0;
        font-size: 0.8rem;
      }
      .leco-cart-selectbar label {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        font-weight: 700;
        color: #1e293b;
        margin: 0;
      }
      .leco-cart-check {
        width: 17px;
        height: 17px;
        accent-color: #922724;
        cursor: pointer;
        flex-shrink: 0;
      }
      .leco-cart-body {
        flex: 1 1 auto;
        overflow-y: auto;
        padding: 14px 16px;
      }
      .leco-cart-empty {
        text-align: center;
        padding: 48px 18px;
        color: #64748b;
        background: #ffffff;
        border-radius: 16px;
        border: 1px dashed #cbd5e1;
      }
      .leco-shop-group {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        margin-bottom: 12px;
        overflow: hidden;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
      }
      .leco-shop-group-head {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 9px 14px;
        background: #fcf7f7;
        border-bottom: 1px solid #f1e6e6;
        font-size: 0.76rem;
        font-weight: 800;
        color: #922724;
      }
      .leco-cart-item {
        display: flex;
        gap: 10px;
        padding: 12px 14px;
        border-bottom: 1px solid #f1f5f9;
        align-items: center;
      }
      .leco-cart-item:last-child { border-bottom: none; }
      .leco-cart-item img {
        width: 66px;
        height: 66px;
        border-radius: 12px;
        object-fit: cover;
        border: 1px solid #e2e8f0;
        flex-shrink: 0;
      }
      .leco-cart-item-info { flex: 1; min-width: 0; }
      .leco-cart-item-title {
        font-weight: 700;
        font-size: 0.88rem;
        color: #0f172a;
        margin: 0 0 2px;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        line-height: 1.3;
      }
      .leco-cart-item-meta { font-size: 0.72rem; color: #64748b; margin-bottom: 6px; }
      .leco-cart-item-bottom { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .leco-cart-item-price { font-weight: 800; font-size: 0.92rem; color: #922724; }
      .leco-qty-ctrl {
        display: inline-flex;
        align-items: center;
        border: 1px solid #cbd5e1;
        border-radius: 999px;
        overflow: hidden;
        background: #ffffff;
      }
      .leco-qty-ctrl button {
        width: 26px;
        height: 26px;
        border: none;
        background: transparent;
        cursor: pointer;
        font-weight: 800;
        color: #1e293b;
        line-height: 1;
      }
      .leco-qty-ctrl button:hover { background: #922724; color: #fff; }
      .leco-qty-ctrl span { min-width: 24px; text-align: center; font-size: 0.8rem; font-weight: 700; }
      .leco-cart-del {
        border: none;
        background: transparent;
        color: #94a3b8;
        cursor: pointer;
        padding: 4px;
        display: inline-flex;
        align-items: center;
      }
      .leco-cart-del:hover { color: #dc2626; }
      .leco-cart-footer {
        border-top: 1px solid #e2e8f0;
        padding: 14px 18px 18px;
        background: #ffffff;
        box-shadow: 0 -6px 20px rgba(15, 23, 42, 0.05);
      }
      .leco-sum-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.82rem;
        color: #475569;
        margin-bottom: 5px;
      }
      .leco-sum-row.total {
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px dashed #e2e8f0;
        font-size: 0.92rem;
        font-weight: 700;
        color: #0f172a;
        margin-bottom: 12px;
      }
      .leco-sum-row.total strong { font-size: 1.2rem; color: #922724; font-weight: 800; }
      .leco-checkout-box {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        padding: 16px;
        margin-top: 8px;
      }
      .leco-checkout-box label.fld-lbl {
        display: block;
        font-size: 0.74rem;
        font-weight: 700;
        color: #475569;
        margin-bottom: 4px;
      }
      .leco-checkout-box input[type="text"],
      .leco-checkout-box input[type="tel"],
      .leco-checkout-box textarea {
        width: 100%;
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        padding: 9px 12px;
        font-size: 0.84rem;
        margin-bottom: 10px;
        font-family: inherit;
        box-sizing: border-box;
      }
      .leco-checkout-box input:focus, .leco-checkout-box textarea:focus {
        outline: none;
        border-color: #922724;
        box-shadow: 0 0 0 3px rgba(146, 39, 36, 0.1);
      }
      .leco-pay-options {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        margin-bottom: 12px;
      }
      .leco-pay-opt {
        border: 1.5px solid #cbd5e1;
        border-radius: 10px;
        padding: 8px 10px;
        font-size: 0.76rem;
        font-weight: 700;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 6px;
        background: #f8fafc;
      }
      .leco-pay-opt:has(input:checked) {
        border-color: #922724;
        background: #fcf7f7;
        color: #922724;
      }
      .leco-cart-btn-primary {
        width: 100%;
        padding: 12px 16px;
        border-radius: 999px;
        border: none;
        background: linear-gradient(135deg, #922724, #b8322e);
        color: #fff;
        font-weight: 700;
        font-size: 0.9rem;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
      }
      .leco-cart-btn-primary:hover { filter: brightness(1.06); }
      .leco-cart-btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
      .leco-history-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        padding: 12px 14px;
        margin-bottom: 10px;
      }
      .leco-cart-toast {
        position: fixed;
        bottom: 24px;
        left: 50%;
        transform: translateX(-50%) translateY(20px);
        background: #0f172a;
        color: #ffffff;
        padding: 11px 18px;
        border-radius: 999px;
        font-size: 0.85rem;
        font-weight: 600;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.25);
        z-index: 100100;
        opacity: 0;
        pointer-events: none;
        transition: all 0.25s ease;
        display: flex;
        align-items: center;
        gap: 10px;
        font-family: 'Archivo', system-ui, sans-serif;
      }
      .leco-cart-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); pointer-events: auto; }
      .leco-cart-toast button {
        background: #f0a500;
        color: #14120c;
        border: none;
        border-radius: 999px;
        padding: 5px 12px;
        font-size: 0.76rem;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
      }
    `;
    document.head.appendChild(style);
  }

  let _activeTab = 'cart'; // 'cart' | 'history'
  let _checkoutOpen = false;
  let _lastOrderSuccess = null;

  function ensureDrawer() {
    if (document.getElementById('lecoCartDrawer')) return;
    injectStyles();

    const backdrop = document.createElement('div');
    backdrop.id = 'lecoCartBackdrop';
    backdrop.className = 'leco-cart-backdrop';
    backdrop.addEventListener('click', closeDrawer);

    const drawer = document.createElement('aside');
    drawer.id = 'lecoCartDrawer';
    drawer.className = 'leco-cart-drawer';
    drawer.setAttribute('aria-label', 'Giỏ hàng LECO-LINK');
    drawer.innerHTML = `
      <div class="leco-cart-header">
        <div class="leco-cart-header-top">
          <h3><span style="color:#922724;display:inline-flex;">${SVG.cart}</span> Giỏ Hàng (<span id="lecoCartHeaderCount">0</span>)</h3>
          <button type="button" class="leco-cart-close" aria-label="Đóng giỏ hàng" onclick="window.LecoOcopCart.close()">
            ${SVG.close}
          </button>
        </div>
        <div class="leco-cart-tabs">
          <button type="button" id="lecoTabCart" class="leco-cart-tab active" onclick="window.LecoOcopCart.setTab('cart')">
            ${SVG.cart} Giỏ hàng
          </button>
          <button type="button" id="lecoTabHistory" class="leco-cart-tab" onclick="window.LecoOcopCart.setTab('history')">
            ${SVG.receipt} Đơn đã đặt (<span id="lecoHistoryCount">0</span>)
          </button>
        </div>
      </div>
      <div id="lecoCartSubbar"></div>
      <div class="leco-cart-body" id="lecoCartBody"></div>
      <div class="leco-cart-footer" id="lecoCartFooter"></div>
    `;

    const toast = document.createElement('div');
    toast.id = 'lecoCartToast';
    toast.className = 'leco-cart-toast';

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);
    document.body.appendChild(toast);
  }

  let _toastTimer = null;
  function showToast(msg, showOpenBtn, showLoginBtn) {
    ensureDrawer();
    const toast = document.getElementById('lecoCartToast');
    if (!toast) return;
    const actionBtn = showLoginBtn
      ? `<button type="button" onclick="window.location.href='${escHtml(loginUrl())}'">Đăng nhập ngay</button>`
      : (showOpenBtn ? `<button type="button" onclick="window.LecoOcopCart.open()">Xem giỏ hàng</button>` : '');
    toast.innerHTML = `<span style="display:inline-flex;align-items:center;gap:8px;">${SVG.check}<span>${escHtml(msg)}</span></span>${actionBtn}`;
    toast.classList.add('show');
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => toast.classList.remove('show'), 3400);
  }

  function updateBadges() {
    const count = totalCount();
    document.querySelectorAll('[data-cart-badge]').forEach((el) => {
      el.textContent = String(count);
      if (el.hasAttribute('data-always-show')) {
        el.hidden = false;
      } else {
        el.hidden = count <= 0;
      }
    });
    const hdr = document.getElementById('lecoCartHeaderCount');
    if (hdr) hdr.textContent = String(count);
    const hc = document.getElementById('lecoHistoryCount');
    if (hc) hc.textContent = String(loadOrderHistory().length);
  }

  function renderDrawer() {
    ensureDrawer();
    const items = loadCart();
    const history = loadOrderHistory();
    const subbar = document.getElementById('lecoCartSubbar');
    const body = document.getElementById('lecoCartBody');
    const footer = document.getElementById('lecoCartFooter');

    document.getElementById('lecoTabCart')?.classList.toggle('active', _activeTab === 'cart');
    document.getElementById('lecoTabHistory')?.classList.toggle('active', _activeTab === 'history');
    updateBadges();

    if (!isLoggedIn()) {
      subbar.innerHTML = '';
      footer.innerHTML = '';
      body.innerHTML = `
        <div class="leco-cart-empty" style="padding:42px 20px;">
          <div style="color:#922724;margin-bottom:14px;">${SVG.cart}</div>
          <h4 style="margin:0 0 8px;color:#0f172a;font-weight:800;">Đăng nhập để mua sắm</h4>
          <p style="font-size:0.86rem;line-height:1.6;margin:0 0 20px;color:#475569;">
            Vui lòng đăng nhập tài khoản Du khách hoặc Thành viên LECO-LINK để thêm sản phẩm vào giỏ hàng, đặt mua đặc sản OCOP và theo dõi đơn hàng của bạn.
          </p>
          <a href="${escHtml(loginUrl())}" class="leco-cart-btn-primary" style="text-decoration:none;">
            Đăng Nhập Ngay →
          </a>
        </div>
      `;
      return;
    }

    if (_activeTab === 'history') {
      subbar.innerHTML = '';
      footer.innerHTML = '';
      if (history.length === 0) {
        body.innerHTML = `
          <div class="leco-cart-empty">
            <h4 style="margin:0 0 6px;color:#0f172a;font-weight:700;">Chưa có đơn hàng nào</h4>
            <p style="font-size:0.84rem;margin:0 0 16px;">Đơn đặt sản phẩm OCOP &amp; đặc sản địa phương sẽ hiển thị tại đây.</p>
            <button type="button" class="leco-cart-btn-primary" onclick="window.LecoOcopCart.setTab('cart')">Quay lại giỏ hàng</button>
          </div>
        `;
        return;
      }
      body.innerHTML = history.map((o) => `
        <div class="leco-history-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:0.82rem;color:#922724;">#${escHtml(o.code || '')}</strong>
            <span style="font-size:0.7rem;font-weight:700;background:#dcfce7;color:#166534;padding:3px 9px;border-radius:999px;">Đã xác nhận</span>
          </div>
          <div style="font-size:0.8rem;color:#334155;margin-bottom:4px;">${(o.items || []).map((i) => `${escHtml(i.name)} ×${i.qty}`).join(', ')}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.76rem;color:#64748b;border-top:1px dashed #e2e8f0;padding-top:6px;margin-top:6px;">
            <span>${escHtml(o.createdAt || '')} · ${escHtml(o.paymentMethod || 'COD')}</span>
            <strong style="color:#0f172a;font-size:0.86rem;">${fmtVnd(o.totalAmount)}</strong>
          </div>
        </div>
      `).join('');
      return;
    }

    if (_lastOrderSuccess) {
      subbar.innerHTML = '';
      footer.innerHTML = '';
      body.innerHTML = `
        <div class="leco-cart-empty" style="padding:36px 18px;border-style:solid;border-color:#bbf7d0;">
          <div style="margin-bottom:10px;">${SVG.checkBig}</div>
          <h4 style="margin:0 0 8px;color:#0f172a;font-weight:800;">Đặt Hàng Thành Công!</h4>
          <p style="font-size:0.86rem;line-height:1.6;margin:0 0 18px;color:#334155;">${escHtml(_lastOrderSuccess)}</p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="leco-cart-btn-primary" onclick="window.LecoOcopCart.setTab('history')">
              Xem lịch sử đơn hàng
            </button>
            <button type="button" onclick="window.LecoOcopCart.resetOrderView()" style="background:none;border:none;color:#64748b;font-weight:700;font-size:0.82rem;cursor:pointer;padding:6px;">
              Tiếp tục mua sắm
            </button>
          </div>
        </div>
      `;
      return;
    }

    if (items.length === 0) {
      subbar.innerHTML = '';
      footer.innerHTML = '';
      body.innerHTML = `
        <div class="leco-cart-empty">
          <div style="color:#cbd5e1;margin-bottom:12px;">${SVG.cart}</div>
          <h4 style="margin:0 0 6px;color:#0f172a;font-weight:700;">Giỏ hàng của bạn đang trống</h4>
          <p style="font-size:0.84rem;margin:0 0 18px;">Khám phá các sản phẩm OCOP 3-5 sao và đặc sản địa phương chính gốc TP.HCM.</p>
          <a href="/ocop" class="leco-cart-btn-primary" style="text-decoration:none;">Khám phá Sản phẩm OCOP</a>
        </div>
      `;
      return;
    }

    const selItems = selectedItems(items);
    const sub = selectedSubtotal(items);
    const shipFee = selItems.length === 0 ? 0 : (sub >= FREESHIP_THRESHOLD ? 0 : DEFAULT_SHIP_FEE);
    const grandTotal = sub + shipFee;
    const pct = Math.min(100, Math.round((sub / FREESHIP_THRESHOLD) * 100));
    const remain = Math.max(0, FREESHIP_THRESHOLD - sub);
    const allSelected = items.every((i) => i.selected !== false);

    subbar.innerHTML = `
      <div class="leco-freeship-bar">
        <div style="display:flex;align-items:center;gap:6px;">
          ${SVG.truck}
          <span>${remain === 0 ? 'Chúc mừng! Đơn hàng của bạn được <strong>Miễn phí vận chuyển</strong> nội thành TP.HCM' : `Mua thêm <strong>${fmtVnd(remain)}</strong> để được Miễn phí vận chuyển`}</span>
        </div>
        <div class="leco-freeship-track"><div class="leco-freeship-fill" style="width:${pct}%"></div></div>
      </div>
      ${!_checkoutOpen ? `
        <div class="leco-cart-selectbar">
          <label>
            <input type="checkbox" class="leco-cart-check" ${allSelected ? 'checked' : ''} onchange="window.LecoOcopCart.toggleAll(this.checked)" />
            Chọn tất cả (${items.length} mặt hàng)
          </label>
          <button type="button" onclick="window.LecoOcopCart.clearSelected()" style="border:none;background:none;color:#dc2626;font-size:0.76rem;font-weight:700;cursor:pointer;">Xóa mục đã chọn</button>
        </div>
      ` : ''}
    `;

    // Group items by origin/store (Shopee/Lazada style)
    const groups = new Map();
    items.forEach((it) => {
      const key = it.origin || 'Sản phẩm OCOP TP.HCM';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it);
    });

    let itemsHtml = '';
    groups.forEach((groupItems, shopLabel) => {
      itemsHtml += `<div class="leco-shop-group">
        <div class="leco-shop-group-head">${SVG.store} <span>${escHtml(shopLabel)}</span></div>`;
      groupItems.forEach((item) => {
        itemsHtml += `
          <div class="leco-cart-item">
            <input type="checkbox" class="leco-cart-check" ${item.selected !== false ? 'checked' : ''}
                   aria-label="Chọn ${escHtml(item.name)}"
                   onchange="window.LecoOcopCart.toggleItem('${escHtml(item.id)}', this.checked)" />
            <img src="${escHtml(item.image || '/images/hero/hcmc-skyline.jpg')}" alt="${escHtml(item.name)}"
                 onerror="this.onerror=null;this.src='/images/hero/hcmc-skyline.jpg';" />
            <div class="leco-cart-item-info">
              <div class="leco-cart-item-title" title="${escHtml(item.name)}">${escHtml(item.name)}</div>
              <div class="leco-cart-item-meta">${escHtml(item.unit || 'Sản phẩm')} · ${fmtVnd(item.price)}</div>
              <div class="leco-cart-item-bottom">
                <span class="leco-cart-item-price">${fmtVnd((item.price || 0) * (item.qty || 1))}</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  <div class="leco-qty-ctrl">
                    <button type="button" aria-label="Giảm số lượng" onclick="window.LecoOcopCart.changeQty('${escHtml(item.id)}', -1)">−</button>
                    <span>${item.qty || 1}</span>
                    <button type="button" aria-label="Tăng số lượng" onclick="window.LecoOcopCart.changeQty('${escHtml(item.id)}', 1)">+</button>
                  </div>
                  <button type="button" class="leco-cart-del" title="Xóa khỏi giỏ" onclick="window.LecoOcopCart.remove('${escHtml(item.id)}')">
                    ${SVG.trash}
                  </button>
                </div>
              </div>
            </div>
          </div>
        `;
      });
      itemsHtml += `</div>`;
    });

    const auth = getAuth();
    const checkoutHtml = _checkoutOpen ? `
      <form id="lecoOcopCheckoutForm" class="leco-checkout-box">
        <div style="font-weight:800;font-size:0.9rem;color:#922724;margin-bottom:10px;display:flex;align-items:center;gap:6px;">
          ${SVG.truck} <span>Thông tin giao hàng &amp; thanh toán</span>
        </div>
        <label class="fld-lbl">Họ và tên người nhận *</label>
        <input type="text" name="customer_name" value="${escHtml(auth.name || '')}" placeholder="VD: Nguyễn Văn An" required />
        <label class="fld-lbl">Số điện thoại liên hệ *</label>
        <input type="tel" name="customer_phone" value="${escHtml(auth.phone || '')}" placeholder="VD: 0909 123 456" required />
        <label class="fld-lbl">Địa chỉ giao hàng *</label>
        <input type="text" name="customer_address" placeholder="Số nhà, tên đường, phường/xã, TP.HCM..." required />
        <label class="fld-lbl">Phương thức thanh toán</label>
        <div class="leco-pay-options">
          <label class="leco-pay-opt"><input type="radio" name="payment_method" value="Thanh toán khi nhận hàng (COD)" checked /> Thanh toán COD</label>
          <label class="leco-pay-opt"><input type="radio" name="payment_method" value="Chuyển khoản VietQR" /> Chuyển khoản QR</label>
        </div>
        <label class="fld-lbl">Ghi chú cho người bán</label>
        <textarea name="note" rows="2" placeholder="Khung giờ nhận hàng, đóng gói quà tặng..."></textarea>
        <div id="lecoCheckoutErr" style="color:#dc2626;font-size:0.78rem;font-weight:700;margin-bottom:8px;display:none;"></div>
        <button type="submit" id="lecoCheckoutSubmitBtn" class="leco-cart-btn-primary" ${selItems.length === 0 ? 'disabled' : ''}>
          Đặt Hàng Ngay (${fmtVnd(grandTotal)})
        </button>
      </form>
    ` : '';

    body.innerHTML = _checkoutOpen ? (checkoutHtml + itemsHtml) : itemsHtml;

    if (_checkoutOpen) {
      const form = document.getElementById('lecoOcopCheckoutForm');
      if (form) form.addEventListener('submit', handleCheckoutSubmit);
    }

    footer.innerHTML = `
      <div class="leco-sum-row">
        <span>Tạm tính (${selItems.reduce((s, i) => s + i.qty, 0)} sản phẩm chọn)</span>
        <span>${fmtVnd(sub)}</span>
      </div>
      <div class="leco-sum-row">
        <span>Phí vận chuyển</span>
        <span style="color:${shipFee === 0 ? '#16a34a' : '#475569'};font-weight:700;">${shipFee === 0 ? 'Miễn phí' : fmtVnd(shipFee)}</span>
      </div>
      <div class="leco-sum-row total">
        <span>Tổng thanh toán</span>
        <strong>${fmtVnd(grandTotal)}</strong>
      </div>
      ${!_checkoutOpen ? `
        <button type="button" class="leco-cart-btn-primary" ${selItems.length === 0 ? 'disabled' : ''} onclick="window.LecoOcopCart.toggleCheckout(true)">
          Mua Hàng (${selItems.reduce((s, i) => s + i.qty, 0)})
        </button>
      ` : `
        <button type="button" onclick="window.LecoOcopCart.toggleCheckout(false)"
                style="width:100%;padding:7px;border:none;background:transparent;color:#64748b;font-size:0.8rem;font-weight:700;cursor:pointer;">
          ← Quay lại chỉnh sửa giỏ hàng
        </button>
      `}
    `;
  }

  async function handleCheckoutSubmit(e) {
    e.preventDefault();
    if (!isLoggedIn()) {
      requireLogin('Vui lòng đăng nhập tài khoản để xác nhận đặt hàng!');
      return;
    }
    const form = e.target;
    const btn = document.getElementById('lecoCheckoutSubmitBtn');
    const errEl = document.getElementById('lecoCheckoutErr');
    const allItems = loadCart();
    const selItems = selectedItems(allItems);
    if (!selItems.length) return;
    if (errEl) errEl.style.display = 'none';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang xác nhận đơn hàng...';
    }
    try {
      const fd = new FormData(form);
      const payMethod = fd.get('payment_method') || 'COD';
      const noteText = [payMethod, fd.get('note') || ''].filter(Boolean).join(' | ');
      const resp = await fetch('/api/ocop/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: fd.get('customer_name'),
          customer_phone: fd.get('customer_phone'),
          customer_address: fd.get('customer_address'),
          note: noteText,
          items: selItems
        })
      });
      if (resp.status === 401) {
        requireLogin('Vui lòng đăng nhập tài khoản để xác nhận đặt hàng!');
        return;
      }
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.message || 'Không thể tạo đơn hàng lúc này.');
      }
      const remaining = allItems.filter((i) => i.selected === false);
      saveCart(remaining);
      const now = new Date();
      saveOrderHistory({
        code: (data.orderId || '').slice(0, 8).toUpperCase(),
        items: selItems,
        totalAmount: data.totalAmount || selectedSubtotal(selItems),
        paymentMethod: payMethod,
        createdAt: `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      });
      _checkoutOpen = false;
      _lastOrderSuccess = data.message || 'Đặt hàng thành công!';
      renderDrawer();
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message;
        errEl.style.display = 'block';
      }
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Thử đặt hàng lại';
      }
    }
  }

  function addItem(item, qty) {
    if (!item || !item.id) return false;
    if (!isLoggedIn()) {
      requireLogin('Vui lòng đăng nhập tài khoản để thêm sản phẩm vào giỏ hàng!');
      return false;
    }
    _lastOrderSuccess = null;
    _activeTab = 'cart';
    const addQty = Math.max(1, parseInt(qty, 10) || 1);
    const items = loadCart();
    const existing = items.find((i) => i.id === item.id);
    if (existing) {
      existing.qty = Math.min(99, (parseInt(existing.qty, 10) || 1) + addQty);
      existing.selected = true;
      if (item.price) existing.price = parseInt(item.price, 10) || existing.price;
    } else {
      items.push({
        id: String(item.id),
        name: String(item.name || 'Sản phẩm OCOP'),
        origin: String(item.origin || 'Sản phẩm OCOP TP.HCM'),
        price: parseInt(item.price, 10) || 0,
        unit: String(item.unit || 'Sản phẩm'),
        image: String(item.image || '/images/hero/hcmc-skyline.jpg'),
        qty: addQty,
        selected: true
      });
    }
    saveCart(items);
    if (document.getElementById('lecoCartDrawer')?.classList.contains('open')) {
      renderDrawer();
    }
    showToast(`Đã thêm "${item.name}" vào giỏ hàng!`, true);
    return true;
  }

  function changeQty(id, delta) {
    const items = loadCart();
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return;
    const next = (parseInt(items[idx].qty, 10) || 1) + delta;
    if (next <= 0) items.splice(idx, 1);
    else items[idx].qty = Math.min(99, next);
    saveCart(items);
    renderDrawer();
  }

  function toggleItem(id, checked) {
    const items = loadCart();
    const found = items.find((i) => i.id === id);
    if (found) found.selected = Boolean(checked);
    saveCart(items);
    renderDrawer();
  }

  function toggleAll(checked) {
    const items = loadCart().map((i) => ({ ...i, selected: Boolean(checked) }));
    saveCart(items);
    renderDrawer();
  }

  function clearSelected() {
    const items = loadCart().filter((i) => i.selected === false);
    saveCart(items);
    renderDrawer();
  }

  function removeItem(id) {
    const items = loadCart().filter((i) => i.id !== id);
    saveCart(items);
    renderDrawer();
  }

  function setTab(tab) {
    _activeTab = tab === 'history' ? 'history' : 'cart';
    renderDrawer();
  }

  function openDrawer() {
    ensureDrawer();
    renderDrawer();
    document.getElementById('lecoCartBackdrop')?.classList.add('open');
    document.getElementById('lecoCartDrawer')?.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    document.getElementById('lecoCartBackdrop')?.classList.remove('open');
    document.getElementById('lecoCartDrawer')?.classList.remove('open');
    document.body.style.overflow = '';
  }

  function toggleCheckout(open) {
    _checkoutOpen = Boolean(open);
    renderDrawer();
  }

  function resetOrderView() {
    _lastOrderSuccess = null;
    closeDrawer();
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-cart]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const qtyInputId = btn.getAttribute('data-qty-input');
    let qty = parseInt(btn.getAttribute('data-qty') || '1', 10) || 1;
    if (qtyInputId) {
      const inp = document.getElementById(qtyInputId);
      if (inp) qty = Math.max(1, parseInt(inp.value, 10) || 1);
    }
    const added = addItem({
      id: btn.getAttribute('data-id'),
      name: btn.getAttribute('data-name'),
      origin: btn.getAttribute('data-origin'),
      price: parseInt(btn.getAttribute('data-price') || '0', 10) || 0,
      unit: btn.getAttribute('data-unit') || 'Sản phẩm',
      image: btn.getAttribute('data-image') || '/images/hero/hcmc-skyline.jpg'
    }, qty);
    if (added && btn.getAttribute('data-buy-now') === '1') {
      _checkoutOpen = true;
      openDrawer();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
  });

  document.addEventListener('DOMContentLoaded', () => {
    injectStyles();
    updateBadges();
  });

  window.LecoOcopCart = {
    add: addItem,
    changeQty,
    toggleItem,
    toggleAll,
    clearSelected,
    remove: removeItem,
    setTab,
    open: openDrawer,
    close: closeDrawer,
    toggleCheckout,
    resetOrderView,
    getItems: loadCart
  };
})();
