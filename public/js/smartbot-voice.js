/* ============================================================================
   LECO-LINK TP.HCM — Merchant Registration AI Assistant Dock
   (Chỉ hiển thị tại trang Đăng ký kinh doanh /dia-phuong/:slug/merchant)
   Góc dưới phải gồm 2 nút xếp chồng gọn:
   - Trên: AI Voice (hỏi từng thông tin -> nghe & điền -> đọc lại xác nhận từng mục
     -> qua mục tiếp theo cho đến hết -> nhắc check lại toàn bộ & xác nhận)
   - Dưới: Chatbot Hỗ trợ 24/7 (VNPT SmartBot + RAG OCOP)
   ============================================================================ */
(function () {
  'use strict';

  if (window.__LECO_SMARTBOT_VOICE_INIT__) return;
  window.__LECO_SMARTBOT_VOICE_INIT__ = true;

  // ── Helpers ───────────────────────────────────────────────────────────────
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatBotHtml(text) {
    return escHtml(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  function stripDiacritics(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }

  function vnWordsToDigits(raw) {
    const map = {
      'không': '0', 'khong': '0', 'linh': '0', 'lẻ': '0',
      'một': '1', 'mot': '1', 'mốt': '1',
      'hai': '2', 'ba': '3', 'bốn': '4', 'bon': '4', 'tư': '4', 'tu': '4',
      'năm': '5', 'nam': '5', 'lăm': '5',
      'sáu': '6', 'sau': '6', 'bảy': '7', 'bay': '7', 'bẩy': '7',
      'tám': '8', 'tam': '8', 'chín': '9', 'chin': '9'
    };
    return String(raw || '')
      .toLowerCase()
      .split(/[\s,.-]+/)
      .map((tok) => (map[tok] !== undefined ? map[tok] : tok))
      .join('');
  }

  function normalizeSpokenValue(raw, field) {
    let val = String(raw || '').trim();
    if (!val) return '';
    const vtype = field.voiceType || field.type || 'text';

    if (vtype === 'email') {
      val = val.toLowerCase()
        .replace(/\b(a\s*còng|a\s*móc|at|a\s*cong|a\s*moc)\b/gi, '@')
        .replace(/\b(chấm|cham|dot)\b/gi, '.')
        .replace(/\b(gạch\s*dưới|gach\s*duoi)\b/gi, '_')
        .replace(/\b(gạch\s*ngang|gach\s*ngang)\b/gi, '-');
      return stripDiacritics(val).replace(/\s+/g, '');
    }

    if (vtype === 'phone' || vtype === 'tel' || vtype === 'id_card' || vtype === 'number') {
      const converted = vnWordsToDigits(val);
      const digits = converted.replace(/[^\d]/g, '');
      return digits || val.replace(/\s+/g, '');
    }

    if (vtype === 'date') {
      const mYmd = val.match(/(\d{4})[-/\s]+(\d{1,2})[-/\s]+(\d{1,2})/);
      if (mYmd) {
        return `${mYmd[1]}-${String(mYmd[2]).padStart(2, '0')}-${String(mYmd[3]).padStart(2, '0')}`;
      }
      const nums = val.match(/\d+/g);
      if (nums && nums.length >= 3) {
        let [d, m, y] = nums.map((n) => parseInt(n, 10));
        if (y < 100) y = y > 30 ? 1900 + y : 2000 + y;
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2100) {
          return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
      }
      return val;
    }

    if (vtype === 'select' && field.el && field.el.tagName === 'SELECT') {
      const clean = stripDiacritics(val).toLowerCase();
      const opts = Array.from(field.el.options);
      let best = opts.find((o) => stripDiacritics(o.text).toLowerCase().includes(clean));
      if (!best) {
        const words = clean.split(/\s+/).filter((w) => w.length >= 2);
        let bestScore = 0;
        for (const o of opts) {
          const ot = stripDiacritics(o.text).toLowerCase();
          const sc = words.reduce((acc, w) => acc + (ot.includes(w) ? 1 : 0), 0);
          if (sc > bestScore) { bestScore = sc; best = o; }
        }
      }
      return best ? best.value : (field.el.value || '');
    }

    if (/name|full_name/i.test(field.name || '')) {
      val = val.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    }
    return val;
  }

  function buildNaturalQuestion(field) {
    const n = field.name || '';
    if (n === 'full_name') return 'Họ và tên của bạn là gì?';
    if (n === 'dob') return 'Ngày tháng năm sinh của bạn là bao nhiêu?';
    if (n === 'id_card') return 'Số Căn cước công dân của bạn là gì?';
    if (n === 'shop_phone' || n === 'phone') return 'Số điện thoại liên hệ của bạn là gì?';
    if (n === 'shop_name') return 'Tên gian hàng hoặc hợp tác xã của bạn là gì?';
    if (n === 'shop_category') return 'Nhóm sản phẩm hoặc dịch vụ kinh doanh của bạn là gì?';
    if (n === 'shop_address') return 'Địa chỉ cơ sở kinh doanh của bạn ở đâu?';
    if (n === 'shop_desc') return 'Bạn hãy đọc mô tả ngắn gọn về sản phẩm dự kiến đăng bán.';
    return `Mời bạn đọc ${field.label}.`;
  }

  function readableValueForSpeech(field, val) {
    if (!val) return 'đang bỏ trống';
    if (field.voiceType === 'phone' || field.voiceType === 'tel' || field.voiceType === 'id_card') {
      return String(val).split('').join(' ');
    }
    if (field.voiceType === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const [y, m, d] = val.split('-');
      return `ngày ${parseInt(d, 10)} tháng ${parseInt(m, 10)} năm ${y}`;
    }
    if (field.voiceType === 'select' && field.el && field.el.selectedOptions?.[0]) {
      return field.el.selectedOptions[0].text;
    }
    return String(val);
  }

  // ── Inline SVGs ───────────────────────────────────────────────────────────
  const SVG_BOT = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="4"/><path d="M12 2v6"/><circle cx="12" cy="2" r="1.2" fill="currentColor"/><circle cx="9" cy="14" r="1.4" fill="currentColor"/><circle cx="15" cy="14" r="1.4" fill="currentColor"/><path d="M8 18h8"/></svg>`;
  const SVG_MIC = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 19v3"/><path d="M8 22h8"/></svg>`;
  const SVG_SEND = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>`;
  const SVG_CLOSE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
  const SVG_CHECK = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;

  // ── Inject CSS ────────────────────────────────────────────────────────────
  function injectStyles() {
    if (document.getElementById('lecoMerchantAiDockStyles')) return;
    const style = document.createElement('style');
    style.id = 'lecoMerchantAiDockStyles';
    style.textContent = `
      /* Stacked Bottom-Right AI Dock (AI Voice on top, Chatbot Hỗ trợ 24/7 below) */
      .leco-ai-dock {
        position: fixed;
        right: 22px;
        bottom: 22px;
        z-index: 9992;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 10px;
        font-family: 'Archivo', system-ui, sans-serif;
      }
      .leco-dock-fab {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 12px 18px;
        border-radius: 999px;
        border: 2px solid rgba(255, 255, 255, 0.92);
        color: #ffffff;
        font-family: 'Archivo', system-ui, sans-serif;
        font-size: 0.84rem;
        font-weight: 700;
        cursor: pointer;
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.25);
        transition: transform 0.2s ease, box-shadow 0.2s ease;
      }
      .leco-dock-fab:hover {
        transform: translateY(-2px) scale(1.02);
      }
      .leco-dock-fab--voice {
        background: linear-gradient(135deg, #922724 0%, #c2410c 100%);
        box-shadow: 0 12px 28px rgba(146, 39, 36, 0.34);
      }
      .leco-dock-fab--voice.is-listening {
        box-shadow: 0 0 0 6px rgba(146, 39, 36, 0.26), 0 14px 32px rgba(146, 39, 36, 0.42);
      }
      .leco-dock-fab--chat {
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #922724 100%);
      }
      .leco-aibot-dot {
        width: 8px; height: 8px; border-radius: 50%;
        background: #4ade80;
        box-shadow: 0 0 0 4px rgba(74, 222, 128, 0.26);
        flex-shrink: 0;
      }
      @media (max-width: 767px) {
        .leco-ai-dock { right: 14px; bottom: 16px; }
        .leco-dock-fab { padding: 10px 14px; font-size: 0.78rem; }
      }

      /* Chatbot Hỗ trợ 24/7 Drawer */
      .leco-aibot-drawer {
        position: fixed;
        right: 22px;
        bottom: 148px;
        width: 378px;
        max-width: calc(100vw - 24px);
        max-height: min(520px, calc(100vh - 175px));
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 22px;
        box-shadow: 0 24px 60px rgba(15, 23, 42, 0.24);
        z-index: 9998;
        display: none;
        flex-direction: column;
        overflow: hidden;
        font-family: 'Archivo', system-ui, sans-serif;
        color: #0f172a;
      }
      .leco-aibot-drawer.open { display: flex; }
      @media (max-width: 767px) {
        .leco-aibot-drawer { right: 12px; bottom: 136px; width: calc(100vw - 24px); }
      }
      .leco-aibot-head {
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #922724 100%);
        color: #ffffff;
        padding: 14px 16px;
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
      }
      .leco-aibot-head-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
      .leco-aibot-avatar {
        width: 38px; height: 38px; border-radius: 12px;
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.25);
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      .leco-aibot-title { font-weight: 800; font-size: 0.9rem; line-height: 1.2; }
      .leco-aibot-sub { font-size: 0.7rem; color: #cbd5e1; display: flex; align-items: center; gap: 5px; margin-top: 2px; }
      .leco-aibot-iconbtn {
        width: 32px; height: 32px; border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.24);
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
      }
      .leco-aibot-iconbtn:hover { background: rgba(255, 255, 255, 0.26); }

      .leco-aibot-msgs {
        flex: 1; overflow-y: auto; padding: 14px; background: #f8fafc;
        display: flex; flex-direction: column; gap: 10px;
      }
      .leco-aibot-bubble {
        max-width: 88%; padding: 10px 13px; border-radius: 15px;
        font-size: 0.83rem; line-height: 1.5; word-break: break-word;
      }
      .leco-aibot-bubble--bot {
        align-self: flex-start; background: #ffffff; border: 1px solid #e2e8f0;
        color: #0f172a; border-bottom-left-radius: 5px;
      }
      .leco-aibot-bubble--user {
        align-self: flex-end; background: linear-gradient(135deg, #922724, #b8322e);
        color: #ffffff; border-bottom-right-radius: 5px;
      }
      .leco-aibot-cite {
        margin-top: 7px; padding-top: 6px; border-top: 1px dashed #e2e8f0;
        font-size: 0.7rem; color: #64748b;
      }
      .leco-aibot-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .leco-aibot-actbtn {
        font-size: 0.73rem; font-weight: 700; padding: 5px 10px; border-radius: 999px;
        border: 1px solid #922724; background: #fdf2f2; color: #922724;
        cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
      }
      .leco-aibot-actbtn:hover { background: #922724; color: #ffffff; }
      .leco-aibot-chips {
        padding: 8px 12px; background: #ffffff; border-top: 1px solid #f1f5f9;
        display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
      }
      .leco-aibot-chips::-webkit-scrollbar { display: none; }
      .leco-aibot-chip {
        flex-shrink: 0; padding: 5px 11px; border-radius: 999px;
        border: 1px solid #e2e8f0; background: #f8fafc; color: #334155;
        font-size: 0.73rem; font-weight: 600; cursor: pointer;
      }
      .leco-aibot-chip:hover { border-color: #922724; color: #922724; background: #fdf2f2; }
      .leco-aibot-form {
        display: flex; align-items: center; gap: 8px; padding: 10px 12px;
        background: #ffffff; border-top: 1px solid #e2e8f0;
      }
      .leco-aibot-input {
        flex: 1; border: 1.5px solid #e2e8f0; border-radius: 999px;
        padding: 9px 14px; font-size: 0.83rem; font-family: inherit; outline: none;
      }
      .leco-aibot-input:focus { border-color: #922724; }
      .leco-aibot-send {
        width: 38px; height: 38px; border-radius: 999px; border: none;
        background: linear-gradient(135deg, #922724, #b8322e); color: #ffffff;
        cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
      }

      /* AI Voice Assistant Floating Panel (opens right above the dock) */
      .leco-voice-panel {
        position: fixed;
        right: 22px;
        bottom: 148px;
        width: 400px;
        max-width: calc(100vw - 24px);
        max-height: calc(100vh - 172px);
        background: #ffffff;
        border: 2px solid #922724;
        border-radius: 22px;
        box-shadow: 0 26px 64px rgba(15, 23, 42, 0.28);
        z-index: 100020;
        display: none;
        flex-direction: column;
        overflow: hidden;
        font-family: 'Archivo', system-ui, sans-serif;
        color: #0f172a;
      }
      .leco-voice-panel.open { display: flex; }
      @media (max-width: 767px) {
        .leco-voice-panel { right: 12px; bottom: 136px; width: calc(100vw - 24px); }
      }
      .leco-voice-head {
        background: linear-gradient(135deg, #922724 0%, #b8322e 60%, #c2410c 100%);
        color: #ffffff; padding: 14px 16px;
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
      }
      .leco-voice-body {
        padding: 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;
      }
      .leco-voice-stepbar { display: flex; gap: 4px; }
      .leco-voice-stepbar span { flex: 1; height: 5px; border-radius: 999px; background: #e2e8f0; transition: background 0.25s; }
      .leco-voice-stepbar span.done { background: #16a34a; }
      .leco-voice-stepbar span.active { background: #922724; }

      .leco-voice-orb-wrap {
        display: flex; align-items: center; gap: 14px; padding: 12px 14px;
        border-radius: 16px; background: #f8fafc; border: 1px solid #e2e8f0;
      }
      .leco-voice-orb {
        width: 48px; height: 48px; border-radius: 50%;
        background: linear-gradient(135deg, #922724, #d97706); color: #ffffff;
        display: flex; align-items: center; justify-content: center; flex-shrink: 0; position: relative;
      }
      .leco-voice-orb.listening::after {
        content: ''; position: absolute; inset: -6px; border-radius: 50%;
        border: 3px solid rgba(146, 39, 36, 0.45);
        animation: lecoVoicePulse 1.2s infinite ease-out;
      }
      .leco-voice-orb.speaking { background: linear-gradient(135deg, #1d4ed8, #0ea5e9); }
      .leco-voice-orb.verified { background: linear-gradient(135deg, #15803d, #22c55e); }
      @keyframes lecoVoicePulse {
        0% { transform: scale(0.95); opacity: 0.9; }
        100% { transform: scale(1.32); opacity: 0; }
      }

      .leco-voice-transcript {
        padding: 10px 12px; border-radius: 12px;
        background: #fffbeb; border: 1px solid #fde68a;
        font-size: 0.82rem; color: #92400e; min-height: 40px;
      }
      .leco-voice-meter-wrap {
        display: flex; align-items: center; gap: 8px;
        font-size: 0.72rem; color: #475569; font-weight: 700;
      }
      .leco-voice-meter-track {
        flex: 1; height: 7px; border-radius: 999px; background: #e2e8f0; overflow: hidden;
      }
      .leco-voice-meter-fill {
        height: 100%; width: 4%; border-radius: 999px;
        background: linear-gradient(90deg, #16a34a, #f59e0b, #dc2626);
        transition: width 0.08s linear;
      }
      .leco-voice-confirm-box {
        padding: 12px 14px; border-radius: 14px;
        background: #f0fdf4; border: 1.5px solid #86efac;
        color: #166534; font-size: 0.84rem;
      }
      .leco-voice-manual-row { display: flex; gap: 6px; }
      .leco-voice-manual-row input {
        flex: 1; border: 1.5px solid #cbd5e1; border-radius: 10px;
        padding: 8px 11px; font-size: 0.82rem; font-family: inherit;
      }
      .leco-voice-btn {
        border: none; border-radius: 999px; padding: 9px 14px;
        font-size: 0.79rem; font-weight: 700; cursor: pointer; font-family: inherit;
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        transition: all 0.16s;
      }
      .leco-voice-btn--primary { background: #922724; color: #ffffff; }
      .leco-voice-btn--primary:hover { background: #7f1d1d; }
      .leco-voice-btn--green { background: #15803d; color: #ffffff; }
      .leco-voice-btn--green:hover { background: #166534; }
      .leco-voice-btn--soft { background: #f1f5f9; color: #1e293b; border: 1px solid #e2e8f0; }
      .leco-voice-btn--soft:hover { background: #e2e8f0; }
      .leco-voice-btn--warn { background: #fef3c7; color: #92400e; border: 1px solid #fde68a; }

      .leco-voice-summary-list {
        display: flex; flex-direction: column; gap: 6px;
        max-height: 200px; overflow-y: auto;
      }
      .leco-voice-summary-item {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 8px 10px; border-radius: 11px;
        background: #f8fafc; border: 1px solid #e2e8f0; font-size: 0.79rem;
      }
      .leco-voice-summary-item strong { color: #0f172a; display: block; font-size: 0.74rem; }
      .leco-voice-summary-val { color: #922724; font-weight: 700; word-break: break-word; }

      .leco-voice-active-field {
        outline: 3px solid #922724 !important;
        box-shadow: 0 0 0 6px rgba(146, 39, 36, 0.16) !important;
        background-color: #fffdf5 !important;
        transition: all 0.25s ease !important;
      }
      .leco-voice-verified-field {
        outline: 2.5px solid #16a34a !important;
        box-shadow: 0 0 0 5px rgba(22, 163, 74, 0.15) !important;
        background-color: #f0fdf4 !important;
        transition: all 0.25s ease !important;
      }
    `;
    document.head.appendChild(style);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PART 1: STACKED BOTTOM-RIGHT DOCK (AI Voice on top, Chatbot 24/7 below)
  // ═══════════════════════════════════════════════════════════════════════════
  const SmartBotUI = {
    initialized: false,
    dock: null,
    voiceFab: null,
    chatFab: null,
    drawer: null,
    msgsEl: null,
    inputEl: null,

    init() {
      if (this.initialized) return;
      this.initialized = true;

      const dock = document.createElement('div');
      dock.className = 'leco-ai-dock';
      dock.id = 'lecoMerchantAiDock';
      dock.innerHTML = `
        <button type="button" id="lecoVoiceFab" class="leco-dock-fab leco-dock-fab--voice" aria-label="Bật AI Voice điền thông tin bằng giọng nói" title="AI Voice: Hỏi từng mục & tự điền hồ sơ bằng giọng nói">
          ${SVG_MIC}
          <span>AI Voice điền hồ sơ</span>
        </button>
        <button type="button" id="lecoAiBotFab" class="leco-dock-fab leco-dock-fab--chat" aria-label="Mở Chatbot Hỗ trợ 24/7" title="Chatbot Hỗ trợ 24/7 — Hỏi đáp quy định OCOP & hồ sơ">
          <span class="leco-aibot-dot"></span>
          ${SVG_BOT}
          <span>Hỗ trợ 24/7</span>
        </button>
      `;
      document.body.appendChild(dock);
      this.dock = dock;
      this.voiceFab = dock.querySelector('#lecoVoiceFab');
      this.chatFab = dock.querySelector('#lecoAiBotFab');

      const drawer = document.createElement('aside');
      drawer.id = 'lecoAiBotDrawer';
      drawer.className = 'leco-aibot-drawer';
      drawer.setAttribute('aria-label', 'Chatbot Hỗ trợ Đăng ký Kinh doanh 24/7');
      drawer.innerHTML = `
        <div class="leco-aibot-head">
          <div class="leco-aibot-head-left">
            <div class="leco-aibot-avatar">${SVG_BOT}</div>
            <div>
              <div class="leco-aibot-title">Chatbot Hỗ Trợ 24/7</div>
              <div class="leco-aibot-sub"><span class="leco-aibot-dot" style="width:6px;height:6px;box-shadow:none;"></span>VNPT SmartBot + RAG Hồ sơ OCOP</div>
            </div>
          </div>
          <button type="button" class="leco-aibot-iconbtn" id="lecoAiBotClose" title="Đóng">${SVG_CLOSE}</button>
        </div>
        <div class="leco-aibot-msgs" id="lecoAiBotMsgs">
          <div class="leco-aibot-bubble leco-aibot-bubble--bot">
            Xin chào! Tôi là <strong>Chatbot Hỗ trợ 24/7</strong> (VNPT SmartBot) dành cho Chủ bán hàng. Bạn cần hướng dẫn giấy tờ đăng ký kinh doanh, quy định OCOP 36 tháng hay cách tải ảnh để AI tự điền Mục 2?
            <div class="leco-aibot-actions">
              <button type="button" class="leco-aibot-actbtn" data-ai-action="start_voice">🎙️ Dùng AI Voice điền thông tin</button>
            </div>
          </div>
        </div>
        <div class="leco-aibot-chips">
          <button type="button" class="leco-aibot-chip" data-ai-prompt="Hồ sơ mở gian hàng OCOP cần giấy tờ gì?">Cần giấy tờ gì?</button>
          <button type="button" class="leco-aibot-chip" data-ai-prompt="Quy định thời hạn giấy chứng nhận OCOP 36 tháng là gì?">Quy định 36 tháng</button>
          <button type="button" class="leco-aibot-chip" data-ai-prompt="Cách dùng Voice AI điền thông tin tự động">Hướng dẫn AI Voice</button>
        </div>
        <form class="leco-aibot-form" id="lecoAiBotForm">
          <input type="text" id="lecoAiBotInput" class="leco-aibot-input" placeholder="Nhập câu hỏi cần hỗ trợ 24/7..." autocomplete="off" required />
          <button type="submit" class="leco-aibot-send" aria-label="Gửi câu hỏi">${SVG_SEND}</button>
        </form>
      `;
      document.body.appendChild(drawer);
      this.drawer = drawer;
      this.msgsEl = drawer.querySelector('#lecoAiBotMsgs');
      this.inputEl = drawer.querySelector('#lecoAiBotInput');

      this.voiceFab.addEventListener('click', () => {
        if (VoiceAssistant.isRunning) VoiceAssistant.stop();
        else VoiceAssistant.start();
      });
      this.chatFab.addEventListener('click', () => this.toggle());
      drawer.querySelector('#lecoAiBotClose').addEventListener('click', () => this.close());

      drawer.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-ai-prompt]');
        if (chip) {
          this.send(chip.getAttribute('data-ai-prompt'));
          return;
        }
        const act = e.target.closest('[data-ai-action="start_voice"]');
        if (act) {
          this.close();
          VoiceAssistant.start();
        }
      });

      drawer.querySelector('#lecoAiBotForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const text = (this.inputEl.value || '').trim();
        if (!text) return;
        this.inputEl.value = '';
        this.send(text);
      });
    },

    open() {
      VoiceAssistant.stop();
      this.drawer.classList.add('open');
      setTimeout(() => this.inputEl?.focus(), 100);
    },
    close() {
      this.drawer.classList.remove('open');
    },
    toggle() {
      if (this.drawer.classList.contains('open')) this.close();
      else this.open();
    },

    appendMessage(role, html, citations, actions) {
      const div = document.createElement('div');
      div.className = `leco-aibot-bubble leco-aibot-bubble--${role}`;
      let extra = '';
      if (Array.isArray(citations) && citations.length) {
        extra += `<div class="leco-aibot-cite">📚 Nguồn: ${citations.map(escHtml).join(' • ')}</div>`;
      }
      if (Array.isArray(actions) && actions.length) {
        extra += `<div class="leco-aibot-actions">${actions.map((a) => {
          if (a.action === 'start_voice') return `<button type="button" class="leco-aibot-actbtn" data-ai-action="start_voice">🎙️ ${escHtml(a.label)}</button>`;
          if (a.prompt) return `<button type="button" class="leco-aibot-actbtn" data-ai-prompt="${escHtml(a.prompt)}">${escHtml(a.label)}</button>`;
          if (a.href) return `<a href="${escHtml(a.href)}" class="leco-aibot-actbtn">${escHtml(a.label)} →</a>`;
          return '';
        }).join('')}</div>`;
      }
      div.innerHTML = html + extra;
      this.msgsEl.appendChild(div);
      this.msgsEl.scrollTop = this.msgsEl.scrollHeight;
      return div;
    },

    async send(message) {
      this.appendMessage('user', escHtml(message));
      const loading = this.appendMessage('bot', '<em>Đang tra cứu VNPT SmartBot...</em>');
      try {
        const res = await fetch('/api/ai/smartbot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, page: window.location.pathname })
        }).then((r) => r.json());
        loading.remove();
        if (!res.success) throw new Error(res.message || 'Lỗi kết nối');
        this.appendMessage('bot', formatBotHtml(res.reply || ''), res.citations, res.suggestedActions);
      } catch (err) {
        loading.remove();
        this.appendMessage('bot', 'Xin lỗi, kết nối Chatbot tạm gián đoạn. Vui lòng thử lại sau giây lát.');
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // PART 2: AI VOICE — PER-FIELD ASK -> FILL -> READ-BACK CONFIRM -> NEXT
  //         -> FINAL CHECK ALL & CONFIRM
  // ═══════════════════════════════════════════════════════════════════════════
  const VoiceAssistant = {
    panel: null,
    bodyEl: null,
    recognition: null,
    activeAudio: null,
    micStream: null,
    audioCtx: null,
    meterRaf: null,
    mediaRecorder: null,
    recordedChunks: [],
    vnptSttLive: false,
    isRunning: false,
    isListening: false,
    stage: 'idle', // idle | ask_field | confirm_field | final_check
    fields: [],
    currentIndex: 0,
    singleEditReturnToFinal: false,
    activeForm: null,

    async checkVnptVoiceStatus() {
      try {
        const res = await fetch('/api/ai/status').then((r) => r.json());
        this.vnptSttLive = Boolean(res?.apis?.smartVoiceStt?.configured);
      } catch (_) {
        this.vnptSttLive = false;
      }
    },

    async ensureMicAccess() {
      if (this.micStream && this.micStream.active) return { ok: true, stream: this.micStream };
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return { ok: false, reason: 'Trình duyệt chưa hỗ trợ truy cập Micro (getUserMedia). Hãy mở trên Chrome/Edge tại http://localhost:3000.' };
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.micStream = stream;
        return { ok: true, stream };
      } catch (err) {
        return { ok: false, reason: 'Chưa cấp quyền Micro (' + (err.name || err.message) + '). Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép Micro.' };
      }
    },

    startMicLevelMeter() {
      this.stopMicLevelMeter();
      if (!this.micStream || !this.micStream.active) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        const src = ctx.createMediaStreamSource(this.micStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        this.audioCtx = ctx;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!this.isListening) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          const pct = Math.min(100, Math.max(5, Math.round(avg * 2.2)));
          const bar = document.getElementById('lecoVoiceMeterFill');
          if (bar) bar.style.width = pct + '%';
          this.meterRaf = requestAnimationFrame(tick);
        };
        this.meterRaf = requestAnimationFrame(tick);
      } catch (_) { /* ignore meter errors */ }
    },

    stopMicLevelMeter() {
      if (this.meterRaf) {
        cancelAnimationFrame(this.meterRaf);
        this.meterRaf = null;
      }
      if (this.audioCtx) {
        try { this.audioCtx.close(); } catch (_) {}
        this.audioCtx = null;
      }
      const bar = document.getElementById('lecoVoiceMeterFill');
      if (bar) bar.style.width = '4%';
    },

    releaseMicStream() {
      this.stopMicLevelMeter();
      if (this.micStream) {
        try { this.micStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
        this.micStream = null;
      }
    },

    ensurePanel() {
      if (this.panel) return;
      const p = document.createElement('aside');
      p.id = 'lecoVoicePanel';
      p.className = 'leco-voice-panel';
      p.setAttribute('aria-label', 'AI Voice hỗ trợ điền hồ sơ đăng ký kinh doanh');
      p.innerHTML = `
        <div class="leco-voice-head">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:36px;height:36px;border-radius:11px;background:rgba(255,255,255,0.18);display:flex;align-items:center;justify-content:center;">${SVG_MIC}</div>
            <div>
              <div style="font-weight:800;font-size:0.9rem;">AI Voice — Điền Hồ Sơ Tự Động</div>
              <div style="font-size:0.71rem;color:#fde68a;">VNPT SmartVoice • Hỏi &amp; xác nhận từng mục</div>
            </div>
          </div>
          <button type="button" class="leco-aibot-iconbtn" id="lecoVoiceCloseBtn" title="Đóng">${SVG_CLOSE}</button>
        </div>
        <div class="leco-voice-body" id="lecoVoiceBody"></div>
      `;
      document.body.appendChild(p);
      this.panel = p;
      this.bodyEl = p.querySelector('#lecoVoiceBody');
      p.querySelector('#lecoVoiceCloseBtn').addEventListener('click', () => this.stop());
    },

    discoverFormAndFields() {
      const targetForm = document.querySelector('#merchantRegForm')
        || document.querySelector('#mShopModal.show #mShopForm');
      if (!targetForm || targetForm.offsetParent === null) return { form: null, fields: [] };

      const controls = Array.from(targetForm.querySelectorAll('input, textarea, select')).filter((el) => {
        if (el.disabled || el.readOnly) return false;
        if (el.dataset.voiceSkip === '1') return false;
        if (el.closest('.section2-locked')) return false;
        if (el.offsetParent === null) return false;
        const t = (el.type || '').toLowerCase();
        if (['hidden', 'submit', 'button', 'file', 'checkbox', 'radio', 'password'].includes(t)) return false;
        return true;
      });

      const fields = controls.map((el, idx) => {
        const parentLb = el.closest('.col-md-6, .col-12, .col-6, .mb-3, div')?.querySelector('label');
        let label = el.dataset.voiceLabel || (parentLb ? parentLb.textContent.trim() : '') || el.placeholder || el.name || `Mục ${idx + 1}`;
        label = label.replace(/\s*\*\s*$/, '').trim();
        const rawType = (el.tagName === 'SELECT') ? 'select' : (el.type || 'text').toLowerCase();
        let voiceType = el.dataset.voiceType || rawType;
        if (/id_card|cccd|cmnd/i.test(el.name || '')) voiceType = 'id_card';
        if (/phone|sdt/i.test(el.name || '')) voiceType = 'phone';
        if (/email/i.test(el.name || '')) voiceType = 'email';
        return { el, name: el.name || el.id || `field_${idx}`, label, type: rawType, voiceType };
      });

      return { form: targetForm, fields };
    },

    clearFieldHighlights() {
      document.querySelectorAll('.leco-voice-active-field, .leco-voice-verified-field').forEach((el) => {
        el.classList.remove('leco-voice-active-field', 'leco-voice-verified-field');
      });
    },

    // Encode Float32 PCM chunks -> 16kHz Mono 16-bit PCM WAV Blob (with auto-gain for quiet laptop mics)
    encodeWav16kMono(chunks, sourceSampleRate) {
      let totalLen = 0;
      for (const c of chunks) totalLen += c.length;
      const merged = new Float32Array(totalLen);
      let offset = 0;
      for (const c of chunks) { merged.set(c, offset); offset += c.length; }

      const targetRate = 16000;
      let samples = merged;
      if (sourceSampleRate && sourceSampleRate !== targetRate) {
        const ratio = sourceSampleRate / targetRate;
        const newLen = Math.max(1, Math.round(merged.length / ratio));
        samples = new Float32Array(newLen);
        for (let i = 0; i < newLen; i++) {
          const srcIdx = i * ratio;
          const lo = Math.floor(srcIdx);
          const hi = Math.min(merged.length - 1, lo + 1);
          const frac = srcIdx - lo;
          samples[i] = merged[lo] * (1 - frac) + merged[hi] * frac;
        }
      }

      // Compute peak amplitude & apply safe auto-gain normalization (helps quiet laptop/headset mics!)
      let peak = 0;
      for (let i = 0; i < samples.length; i++) {
        const a = Math.abs(samples[i]);
        if (a > peak) peak = a;
      }
      const gain = (peak > 0.002 && peak < 0.65) ? Math.min(18, 0.72 / peak) : 1;

      const buffer = new ArrayBuffer(44 + samples.length * 2);
      const view = new DataView(buffer);
      const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + samples.length * 2, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, targetRate, true);
      view.setUint32(28, targetRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, 'data');
      view.setUint32(40, samples.length * 2, true);
      let pos = 44;
      for (let i = 0; i < samples.length; i++) {
        const s = Math.max(-1, Math.min(1, samples[i] * gain));
        view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        pos += 2;
      }
      return { blob: new Blob([buffer], { type: 'audio/wav' }), peak, durationSec: samples.length / targetRate };
    },

    stopWavCapture(deliver = false) {
      if (this._wavStopFn) {
        const fn = this._wavStopFn;
        this._wavStopFn = null;
        fn(deliver);
      }
    },

    stopAudioAndMic() {
      try { window.speechSynthesis?.cancel(); } catch (_) {}
      if (this.activeAudio) {
        try { this.activeAudio.pause(); } catch (_) {}
        this.activeAudio = null;
      }
      this.stopWavCapture(false);
      if (this.recognition) {
        try {
          this.recognition.onresult = null;
          this.recognition.onend = null;
          this.recognition.onerror = null;
          this.recognition.abort();
        } catch (_) {}
        this.recognition = null;
      }
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        try { this.mediaRecorder.stop(); } catch (_) {}
      }
      this.mediaRecorder = null;
      this.recordedChunks = [];
      this.isListening = false;
      this.stopMicLevelMeter();
      SmartBotUI.voiceFab?.classList.remove('is-listening');
    },

    async speak(text) {
      this.stopAudioAndMic();
      try {
        const res = await fetch('/api/ai/smartvoice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        }).then((r) => r.json());
        if (res && res.mode === 'live' && (res.audioBase64 || res.audioUrl)) {
          await new Promise((resolve) => {
            const src = res.audioBase64
              ? `data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`
              : res.audioUrl;
            const audio = new Audio(src);
            this.activeAudio = audio;
            audio.onended = resolve;
            audio.onerror = resolve;
            audio.play().catch(resolve);
          });
          return;
        }
      } catch (_) { /* fall back to Web Speech TTS */ }

      if (!('speechSynthesis' in window)) return;
      await new Promise((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = 'vi-VN';
        utt.rate = 1.02;
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        const viVoice = voices.find((v) => /vi|viet/i.test(v.lang || v.name || ''));
        if (viVoice) utt.voice = viVoice;
        utt.onend = done;
        utt.onerror = done;
        setTimeout(done, Math.min(18000, Math.max(2200, text.length * 75)));
        try { window.speechSynthesis.speak(utt); } catch (_) { done(); }
      });
    },

    async listenOnce({ onInterim, onFinal, onUnsupported, maxMs = 7000 }) {
      // 1. Ensure microphone permission
      const mic = await this.ensureMicAccess();
      if (!mic.ok) {
        if (onUnsupported) onUnsupported(mic.reason);
        return;
      }

      // Small delay after TTS so Windows speaker echo fades before recording starts
      await new Promise((r) => setTimeout(r, 450));
      if (!this.isRunning) return;

      // 2. LIVE VNPT SmartVoice STT (16kHz Mono PCM WAV + Adaptive VAD + Auto-Gain -> works on ALL browsers!)
      if (this.vnptSttLive) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) {
            const ctx = new AC();
            if (ctx.state === 'suspended') await ctx.resume();
            const captureRate = ctx.sampleRate || 48000;
            const src = ctx.createMediaStreamSource(mic.stream);
            const proc = ctx.createScriptProcessor(4096, 1, 1);
            const zeroGain = ctx.createGain();
            zeroGain.gain.value = 0;

            const pcmChunks = [];
            let noiseSamples = 0;
            let noiseFloor = 0.004;
            let heardSpeech = false;
            let speechFrames = 0;
            let lastVoiceTs = Date.now();
            const startTs = Date.now();
            let stopped = false;

            this.isListening = true;
            SmartBotUI.voiceFab?.classList.add('is-listening');
            const stopBtn = document.getElementById('lecoVoiceStopNowBtn');
            if (stopBtn) stopBtn.style.display = 'inline-flex';
            if (onInterim) onInterim('🎙️ Sẵn sàng nghe (VNPT SmartVoice)! Mời bạn đọc rồi bấm "⏹️ Xong — Ghi ngay" hoặc dừng 1.8 giây.');

            const finishCapture = async (shouldSend) => {
              if (stopped) return;
              stopped = true;
              this._wavStopFn = null;
              this.isListening = false;
              SmartBotUI.voiceFab?.classList.remove('is-listening');
              if (stopBtn) stopBtn.style.display = 'none';
              try { proc.disconnect(); zeroGain.disconnect(); src.disconnect(); ctx.close(); } catch (_) {}
              const bar = document.getElementById('lecoVoiceMeterFill');
              if (bar) bar.style.width = '4%';

              if (!shouldSend || !this.isRunning) return;
              if (!pcmChunks.length) {
                if (onUnsupported) onUnsupported('Chưa thu được tín hiệu âm thanh từ Micro. Kiểm tra Micro Windows rồi bấm "Nói lại".');
                return;
              }

              const encoded = this.encodeWav16kMono(pcmChunks, captureRate);
              if (encoded.peak < 0.0015) {
                if (onUnsupported) onUnsupported('Micro đang không có tín hiệu (âm lượng = 0%). Hãy kiểm tra xem Micro trên máy tính có bị tắt/Mute hoặc chọn nhầm thiết bị thu âm không, rồi bấm "Nói lại"!');
                return;
              }

              if (onInterim) onInterim(`🔄 Đang gửi ${encoded.durationSec.toFixed(1)}s âm thanh tới VNPT SmartVoice STT...`);
              const b64 = await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
                reader.readAsDataURL(encoded.blob);
              });

              try {
                const stt = await fetch('/api/ai/smartvoice/stt', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ audio_base64: b64, mime_type: 'audio/wav' })
                }).then((r) => r.json());
                if (!this.isRunning) return;
                if (stt.success && stt.transcript && stt.transcript.trim()) {
                  if (onFinal) onFinal(stt.transcript.trim());
                } else {
                  const detail = stt.error ? ` (${stt.error})` : ` (đã thu ${encoded.durationSec.toFixed(1)}s, mức mic ${Math.round(encoded.peak * 100)}%)`;
                  if (onUnsupported) onUnsupported('VNPT SmartVoice chưa tách được chữ' + detail + '. Hãy nói to rõ gần micro rồi bấm "⏹️ Xong — Ghi ngay", hoặc gõ nhanh vào ô bên dưới.');
                }
              } catch (err) {
                if (onUnsupported) onUnsupported('Lỗi gọi VNPT SmartVoice STT: ' + err.message);
              }
            };

            this._wavStopFn = finishCapture;

            proc.onaudioprocess = (ev) => {
              if (stopped) return;
              const ch = ev.inputBuffer.getChannelData(0);
              pcmChunks.push(new Float32Array(ch));

              let sumSq = 0;
              for (let i = 0; i < ch.length; i++) sumSq += ch[i] * ch[i];
              const rms = Math.sqrt(sumSq / ch.length);
              const pct = Math.min(100, Math.max(4, Math.round(rms * 550)));
              const bar = document.getElementById('lecoVoiceMeterFill');
              if (bar) bar.style.width = pct + '%';

              const now = Date.now();
              // Calibrate ambient noise floor during first 350ms
              if (now - startTs < 350) {
                noiseSamples++;
                noiseFloor = ((noiseFloor * (noiseSamples - 1)) + rms) / noiseSamples;
                return;
              }

              const threshold = Math.max(0.012, noiseFloor * 2.4);
              if (rms > threshold) {
                speechFrames++;
                if (speechFrames >= 2) {
                  heardSpeech = true;
                  lastVoiceTs = now;
                  if (onInterim) onInterim('🎙️ Đang nghe giọng bạn... Nói xong bấm "⏹️ Xong — Ghi ngay" hoặc im lặng 1.8 giây!');
                }
              }

              // Auto-stop 1.8s after user finishes speaking, or after maxMs (8.5s)
              if ((heardSpeech && now - lastVoiceTs > 1800) || (now - startTs > Math.max(maxMs, 8500))) {
                finishCapture(true);
              }
            };

            src.connect(proc);
            proc.connect(zeroGain);
            zeroGain.connect(ctx.destination);
            return;
          }
        } catch (_) { /* fall through to browser Web Speech API */ }
      }

      // 3. Browser Web Speech API (Chrome / Edge desktop)
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        if (onUnsupported) onUnsupported('Trình duyệt này chưa có Web Speech API. Hãy mở link http://localhost:3000 bằng Google Chrome hoặc Microsoft Edge, hoặc dán VNPT_SMARTVOICE_STT_URL vào .env.');
        return;
      }

      // Small delay so Windows audio output finishes cleanly after TTS
      await new Promise((r) => setTimeout(r, 280));
      if (!this.isRunning) return;

      try {
        const rec = new SR();
        rec.lang = 'vi-VN';
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 3;
        this.recognition = rec;
        this.isListening = true;
        SmartBotUI.voiceFab?.classList.add('is-listening');
        this.startMicLevelMeter();

        let finalTranscript = '';
        let latestTranscript = '';
        let delivered = false;
        let hadError = false;

        rec.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const t = event.results[i][0].transcript;
            if (event.results[i].isFinal) finalTranscript += t + ' ';
            else interim += t;
          }
          latestTranscript = (finalTranscript + interim).trim();
          if (latestTranscript && onInterim) onInterim(latestTranscript);
          if (finalTranscript.trim() && !delivered) {
            delivered = true;
            try { rec.stop(); } catch (_) {}
            if (onFinal) onFinal(finalTranscript.trim());
          }
        };

        rec.onerror = (ev) => {
          hadError = true;
          this.isListening = false;
          this.stopMicLevelMeter();
          SmartBotUI.voiceFab?.classList.remove('is-listening');
          const code = ev.error || 'unknown';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            if (onUnsupported) onUnsupported('Chưa cấp quyền Micro trên trình duyệt. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ → Cho phép Microphone.');
          } else if (code === 'network') {
            if (onUnsupported) onUnsupported('Lỗi kết nối nhận diện giọng nói của trình duyệt tích hợp (network). Bạn hãy mở http://localhost:3000 bằng Google Chrome / Microsoft Edge ngoài Windows để nói trực tiếp bằng micro, hoặc dán VNPT_SMARTVOICE_STT_URL vào .env!');
          } else if (code === 'audio-capture') {
            if (onUnsupported) onUnsupported('Không tìm thấy thiết bị Micro trên máy tính. Vui lòng cắm/bật Micro hoặc gõ nhanh vào ô bên dưới.');
          } else if (code === 'no-speech') {
            if (onUnsupported) onUnsupported('Chưa nghe thấy giọng nói. Hãy đọc gần micro rồi bấm "Nói lại" (thanh âm lượng ở trên sẽ nhảy khi micro nhận tiếng).');
          } else if (code !== 'aborted') {
            if (onUnsupported) onUnsupported('Lỗi nhận diện giọng nói (' + code + '). Hãy thử mở bằng Google Chrome/Edge hoặc nhập nhanh bên dưới.');
          }
        };

        rec.onend = () => {
          this.isListening = false;
          this.stopMicLevelMeter();
          SmartBotUI.voiceFab?.classList.remove('is-listening');
          const best = (finalTranscript.trim() || latestTranscript.trim());
          if (!delivered && best && onFinal) {
            delivered = true;
            onFinal(best);
          } else if (!delivered && !hadError && this.isRunning) {
            if (onUnsupported) onUnsupported('Chưa ghi nhận được lời nói. Hãy kiểm tra thanh âm lượng micro rồi bấm "Nói lại" hoặc gõ nhanh vào ô bên dưới.');
          }
        };

        rec.start();
      } catch (err) {
        this.isListening = false;
        this.stopMicLevelMeter();
        if (onUnsupported) onUnsupported('Không khởi động được nhận diện giọng nói: ' + err.message);
      }
    },

    async start() {
      this.ensurePanel();
      SmartBotUI.close();
      this.stopAudioAndMic();
      this.clearFieldHighlights();

      // Check VNPT SmartVoice LIVE status & request mic permission right inside user click gesture!
      await this.checkVnptVoiceStatus();
      await this.ensureMicAccess();

      const { form, fields } = this.discoverFormAndFields();
      this.activeForm = form;
      this.fields = fields;
      this.currentIndex = 0;
      this.singleEditReturnToFinal = false;
      this.isRunning = true;
      this.panel.classList.add('open');

      if (!form || fields.length === 0) {
        this.bodyEl.innerHTML = `
          <div class="leco-voice-transcript">
            Hồ sơ đăng ký kinh doanh của bạn đã nộp hoặc đang ở chế độ quản lý gian hàng. Khi mở biểu mẫu đăng ký hồ sơ hoặc thêm sản phẩm, bấm lại <strong>AI Voice</strong> để điền tự động nhé!
          </div>
        `;
        return;
      }

      this.askField();
    },

    stop() {
      this.isRunning = false;
      this.stage = 'idle';
      this.stopAudioAndMic();
      this.releaseMicStream();
      this.clearFieldHighlights();
      if (this.panel) this.panel.classList.remove('open');
    },

    // STEP 1: Ask current field -> listen -> write into form input -> jump to per-field confirm!
    async askField() {
      if (!this.isRunning) return;
      if (this.currentIndex >= this.fields.length) {
        this.startFinalCheck();
        return;
      }

      this.stage = 'ask_field';
      const field = this.fields[this.currentIndex];
      this.clearFieldHighlights();
      field.el.classList.add('leco-voice-active-field');
      try { field.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}

      const stepBars = this.fields.map((_, i) => {
        const cls = i < this.currentIndex ? 'done' : (i === this.currentIndex ? 'active' : '');
        return `<span class="${cls}"></span>`;
      }).join('');

      const question = buildNaturalQuestion(field);
      const hint = field.voiceType === 'date'
        ? 'VD đọc: "ngày 15 tháng 8 năm 1995"'
        : ((field.voiceType === 'phone' || field.voiceType === 'id_card') ? 'Đọc rõ từng chữ số' : 'Đọc bình thường bằng tiếng Việt');

      this.bodyEl.innerHTML = `
        <div class="leco-voice-stepbar">${stepBars}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.74rem;color:#64748b;font-weight:700;">
          <span>MỤC ${this.currentIndex + 1} / ${this.fields.length}</span>
          <span>Đang hỏi thông tin</span>
        </div>
        <div class="leco-voice-orb-wrap">
          <div class="leco-voice-orb speaking" id="lecoVoiceOrb">${SVG_MIC}</div>
          <div style="min-width:0;">
            <div style="font-weight:800;font-size:0.94rem;color:#922724;">${escHtml(question)}</div>
            <div style="font-size:0.74rem;color:#475569;margin-top:2px;">${escHtml(field.label)} • ${escHtml(hint)}</div>
          </div>
        </div>
        <div class="leco-voice-transcript" id="lecoVoiceLiveText">🔊 AI đang hỏi: "${escHtml(question)}"</div>
        <div class="leco-voice-meter-wrap">
          <span>🎙️ Tín hiệu Micro:</span>
          <div class="leco-voice-meter-track"><div class="leco-voice-meter-fill" id="lecoVoiceMeterFill"></div></div>
        </div>
        <div class="leco-voice-manual-row">
          <input type="text" id="lecoVoiceManualInp" value="${escHtml(field.el.value || '')}" placeholder="Hoặc gõ nhanh rồi bấm Ghi..." />
          <button type="button" class="leco-voice-btn leco-voice-btn--primary" id="lecoVoiceManualSave">Ghi vào ô</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="leco-voice-btn leco-voice-btn--green" id="lecoVoiceStopNowBtn" style="display:none;">⏹️ Xong — Ghi ngay</button>
          <button type="button" class="leco-voice-btn leco-voice-btn--warn" id="lecoVoiceListenAgain">🎙️ Nói lại</button>
          <button type="button" class="leco-voice-btn leco-voice-btn--soft" id="lecoVoiceSkip">Bỏ qua →</button>
        </div>
      `;

      const liveBox = this.bodyEl.querySelector('#lecoVoiceLiveText');
      const orb = this.bodyEl.querySelector('#lecoVoiceOrb');
      const manualInp = this.bodyEl.querySelector('#lecoVoiceManualInp');

      const recordAndConfirmField = (rawText) => {
        const normalized = normalizeSpokenValue(rawText, field);
        field.el.value = normalized;
        field.el.dispatchEvent(new Event('input', { bubbles: true }));
        field.el.dispatchEvent(new Event('change', { bubbles: true }));
        this.stopAudioAndMic();
        this.confirmSingleField(normalized);
      };

      this.bodyEl.querySelector('#lecoVoiceManualSave').addEventListener('click', () => {
        const v = (manualInp.value || '').trim();
        if (!v) { liveBox.textContent = 'Vui lòng đọc hoặc nhập thông tin trước khi bấm Ghi.'; return; }
        recordAndConfirmField(v);
      });
      manualInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.bodyEl.querySelector('#lecoVoiceManualSave').click();
        }
      });

      this.bodyEl.querySelector('#lecoVoiceSkip').addEventListener('click', () => {
        this.stopAudioAndMic();
        if (this.singleEditReturnToFinal) {
          this.singleEditReturnToFinal = false;
          this.startFinalCheck();
        } else {
          this.currentIndex += 1;
          this.askField();
        }
      });

      const startMic = () => {
        if (!this.isRunning || this.stage !== 'ask_field') return;
        orb.className = 'leco-voice-orb listening';
        liveBox.innerHTML = '🎙️ <strong>Đang lắng nghe...</strong> Mời bạn đọc câu trả lời.';
        this.listenOnce({
          onInterim: (t) => { liveBox.innerHTML = `🎙️ Đang nghe: <strong>${escHtml(t)}</strong>`; },
          onFinal: (t) => recordAndConfirmField(t),
          onUnsupported: (msg) => {
            orb.className = 'leco-voice-orb';
            liveBox.textContent = msg;
          }
        });
      };

      this.bodyEl.querySelector('#lecoVoiceStopNowBtn')?.addEventListener('click', () => {
        this.stopWavCapture(true);
      });

      this.bodyEl.querySelector('#lecoVoiceListenAgain').addEventListener('click', () => {
        this.stopAudioAndMic();
        startMic();
      });

      await this.speak(question);
      if (!this.isRunning || this.stage !== 'ask_field') return;
      startMic();
    },

    // STEP 2: Immediately read back THAT field -> user confirms "Đúng" (next) or "Sai" (re-record)
    async confirmSingleField(filledValue) {
      if (!this.isRunning) return;
      this.stage = 'confirm_field';
      const field = this.fields[this.currentIndex];

      const stepBars = this.fields.map((_, i) => {
        const cls = i < this.currentIndex ? 'done' : (i === this.currentIndex ? 'active' : '');
        return `<span class="${cls}"></span>`;
      }).join('');

      const displayVal = field.voiceType === 'select' && field.el.selectedOptions?.[0]
        ? field.el.selectedOptions[0].text
        : filledValue;

      this.bodyEl.innerHTML = `
        <div class="leco-voice-stepbar">${stepBars}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.74rem;color:#15803d;font-weight:800;">
          <span>XÁC NHẬN MỤC ${this.currentIndex + 1} / ${this.fields.length}</span>
          <span>Đọc lại để kiểm tra</span>
        </div>
        <div class="leco-voice-confirm-box">
          <div style="font-size:0.74rem;color:#166534;font-weight:700;margin-bottom:3px;">Đã điền vào ô "${escHtml(field.label)}":</div>
          <div style="font-size:1.02rem;font-weight:800;color:#0f172a;">${escHtml(displayVal)}</div>
        </div>
        <div class="leco-voice-transcript" id="lecoVoiceFieldConfirmStatus">🔊 Đang đọc lại cho bạn xác nhận...</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="leco-voice-btn leco-voice-btn--green" id="lecoFieldYesBtn" style="flex:1;padding:10px 14px;">✓ Đúng — Tiếp theo</button>
          <button type="button" class="leco-voice-btn leco-voice-btn--warn" id="lecoFieldNoBtn" style="padding:10px 14px;">↺ Sai — Đọc lại</button>
        </div>
      `;

      const goNext = () => {
        this.stopAudioAndMic();
        field.el.classList.remove('leco-voice-active-field');
        field.el.classList.add('leco-voice-verified-field');
        if (this.singleEditReturnToFinal) {
          this.singleEditReturnToFinal = false;
          this.startFinalCheck();
        } else {
          this.currentIndex += 1;
          this.askField();
        }
      };

      const retryThisField = () => {
        this.stopAudioAndMic();
        this.askField();
      };

      this.bodyEl.querySelector('#lecoFieldYesBtn').addEventListener('click', goNext);
      this.bodyEl.querySelector('#lecoFieldNoBtn').addEventListener('click', retryThisField);

      const spokenVal = readableValueForSpeech(field, filledValue);
      const confirmPrompt = `Tôi vừa ghi ${field.label} là: ${spokenVal}. Đã đúng chưa? Hãy nói Đúng để sang thông tin tiếp theo, hoặc nói Sai để đọc lại.`;
      await this.speak(confirmPrompt);
      if (!this.isRunning || this.stage !== 'confirm_field') return;

      const statusEl = document.getElementById('lecoVoiceFieldConfirmStatus');
      if (statusEl) statusEl.innerHTML = '🎙️ <strong>Mời bạn nói "Đúng"</strong> để sang mục tiếp theo, hoặc nói <strong>"Sai"</strong> để đọc lại.';

      this.listenOnce({
        onInterim: (t) => { if (statusEl) statusEl.innerHTML = `🎙️ Đang nghe: <strong>${escHtml(t)}</strong>`; },
        onFinal: (t) => {
          const clean = stripDiacritics(t).toLowerCase();
          if (/(dung|xac nhan|ok|tiep|chuan|chinh xac|duoc|roi)/.test(clean)) {
            goNext();
          } else if (/(sai|khong|doc lai|sua|nham)/.test(clean)) {
            retryThisField();
          } else {
            if (statusEl) statusEl.innerHTML = `Nghe được "${escHtml(t)}". Hãy bấm <strong>Đúng — Tiếp theo</strong> hoặc <strong>Sai — Đọc lại</strong> bên dưới.`;
          }
        },
        onUnsupported: () => {
          if (statusEl) statusEl.innerHTML = 'Đã đọc xong! Hãy bấm <strong>✓ Đúng — Tiếp theo</strong> hoặc <strong>↺ Sai — Đọc lại</strong> bên dưới.';
        }
      });
    },

    // STEP 3: All fields completed -> prompt user to CHECK ALL on screen and confirm!
    async startFinalCheck() {
      if (!this.isRunning) return;
      this.stage = 'final_check';
      this.stopAudioAndMic();
      this.clearFieldHighlights();

      this.fields.forEach((f) => {
        if (f.el.value) f.el.classList.add('leco-voice-verified-field');
      });
      if (this.fields[0]?.el) {
        try { this.fields[0].el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
      }

      const summaryHtml = this.fields.map((f, idx) => {
        const displayVal = f.voiceType === 'select' && f.el.selectedOptions?.[0]
          ? f.el.selectedOptions[0].text
          : (f.el.value || '(chưa điền)');
        return `
          <div class="leco-voice-summary-item">
            <div style="min-width:0;">
              <strong>${escHtml(f.label)}</strong>
              <span class="leco-voice-summary-val">${escHtml(displayVal)}</span>
            </div>
            <button type="button" class="leco-voice-btn leco-voice-btn--soft" data-edit-idx="${idx}" style="padding:5px 10px;font-size:0.72rem;flex-shrink:0;">Sửa</button>
          </div>
        `;
      }).join('');

      const section2Locked = Boolean(document.querySelector('#section2Wrapper.section2-locked'));

      this.bodyEl.innerHTML = `
        <div class="leco-voice-stepbar">
          ${this.fields.map(() => '<span class="done"></span>').join('')}
        </div>
        <div class="leco-voice-orb-wrap" style="background:#f0fdf4;border-color:#bbf7d0;">
          <div class="leco-voice-orb verified">${SVG_CHECK}</div>
          <div>
            <div style="font-weight:800;font-size:0.9rem;color:#166534;">Hoàn tất điền — Mời bạn kiểm tra lại!</div>
            <div style="font-size:0.75rem;color:#166534;margin-top:2px;">Tất cả thông tin vừa điền đã được tô viền xanh. Hãy check kỹ lại, nếu đúng hết thì bấm <strong>Xác nhận</strong>.</div>
          </div>
        </div>
        <div class="leco-voice-summary-list">${summaryHtml}</div>
        ${section2Locked ? '<div style="font-size:0.76rem;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:8px 10px;">💡 <strong>Bước tiếp theo:</strong> Sau khi xác nhận, hãy kéo xuống <strong>Mục 3</strong> tải Ảnh Giấy chứng nhận OCOP để AI tự đọc &amp; điền Mục 2!</div>' : ''}
        <div class="leco-voice-transcript" id="lecoFinalStatus">🔊 Đang nhắc bạn kiểm tra lại toàn bộ thông tin...</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="leco-voice-btn leco-voice-btn--green" id="lecoFinalConfirmBtn" style="flex:1;padding:11px 14px;">✓ Đúng hết — Xác nhận</button>
        </div>
      `;

      this.bodyEl.querySelectorAll('[data-edit-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.stopAudioAndMic();
          this.currentIndex = parseInt(btn.getAttribute('data-edit-idx'), 10) || 0;
          this.singleEditReturnToFinal = true;
          this.askField();
        });
      });

      const finishAll = async () => {
        this.stopAudioAndMic();
        const doneMsg = section2Locked
          ? 'Đã xác nhận thông tin hoàn tất! Tiếp theo bạn hãy kéo xuống Mục 3 tải ảnh Giấy phép kinh doanh và Giấy chứng nhận ô cốp để hệ thống tự điền Mục 2 nhé.'
          : 'Đã xác nhận thông tin hoàn tất! Bạn kiểm tra ảnh giấy tờ và bấm nút Gửi hồ sơ bên dưới nhé.';
        this.stop();
        if (typeof window.showToast === 'function') {
          window.showToast('AI Voice đã xác nhận hoàn tất thông tin!');
        }
        if (section2Locked && typeof window.scrollToOcopCertUpload === 'function') {
          window.scrollToOcopCertUpload(false);
        }
        this.speak(doneMsg);
      };

      this.bodyEl.querySelector('#lecoFinalConfirmBtn').addEventListener('click', finishAll);

      const finalSpeech = 'Tôi đã điền xong tất cả thông tin rồi! Bạn hãy kiểm tra kỹ lại toàn bộ thông tin viền xanh trên màn hình. Nếu đã đúng hết, hãy nói Xác nhận hoặc bấm nút Xác nhận bên dưới nhé!';
      await this.speak(finalSpeech);
      if (!this.isRunning || this.stage !== 'final_check') return;

      const statusEl = document.getElementById('lecoFinalStatus');
      if (statusEl) statusEl.innerHTML = '🎙️ <strong>Mời bạn kiểm tra lại rồi nói "Xác nhận"</strong> (hoặc bấm nút xanh bên dưới).';

      this.listenOnce({
        onInterim: (t) => { if (statusEl) statusEl.innerHTML = `🎙️ Đang nghe: <strong>${escHtml(t)}</strong>`; },
        onFinal: (t) => {
          const clean = stripDiacritics(t).toLowerCase();
          if (/(xac nhan|dung|ok|hoan tat|dong y|chuan)/.test(clean)) {
            finishAll();
          } else {
            if (statusEl) statusEl.innerHTML = 'Nếu có mục cần chỉnh, bấm nút <strong>Sửa</strong> ở cạnh mục đó; nếu đúng hết, bấm <strong>Xác nhận</strong>.';
          }
        },
        onUnsupported: () => {
          if (statusEl) statusEl.innerHTML = 'Vui lòng check kỹ lại thông tin trên màn hình rồi bấm <strong>✓ Đúng hết — Xác nhận</strong>.';
        }
      });
    }
  };

  window.LecoSmartBot = SmartBotUI;
  window.LecoVoiceAssistant = VoiceAssistant;

  function boot() {
    injectStyles();
    SmartBotUI.init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
