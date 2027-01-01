/* ============================================================================
   LECO-LINK TP.HCM - AI Dashboard Scanner & Business Forecast Studio
   Works on BOTH City Admin Dashboard (/admin) & Locality Admin Dashboards
   - Calls POST /api/ai/dashboard-forecast (real SQLite OLS + SmartUX + vnSocial)
   - Interactive 3-scenario switcher (Thận trọng / Cơ sở / Tích cực)
   - Chart.js Historical (6m) + AI Forecast (3m) trendline
   - 1-click Executive Voice Readout via LIVE VNPT SmartVoice TTS
   - Auto-hooks into Excel / Word / PDF Dashboard Export
   ============================================================================ */
(function () {
  'use strict';

  const fmtNum = (n) => new Intl.NumberFormat('vi-VN').format(Math.round(Number(n) || 0));
  const fmtVnd = (n) => fmtNum(n) + 'đ';
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function injectStyles() {
    if (document.getElementById('lecoAiForecastStyles')) return;
    const st = document.createElement('style');
    st.id = 'lecoAiForecastStyles';
    st.textContent = `
      .ai-scan-trigger-btn {
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 48%, #922724 100%);
        color: #ffffff !important;
        border: none;
        font-weight: 700;
        box-shadow: 0 8px 20px rgba(146, 39, 36, 0.22);
        transition: transform 0.18s ease, box-shadow 0.18s ease;
      }
      .ai-scan-trigger-btn:hover {
        transform: translateY(-1px);
        box-shadow: 0 12px 26px rgba(146, 39, 36, 0.3);
        color: #ffffff !important;
      }
      .lf { --lf-main:#922724; --lf-ink:#1c0b0a; --lf-muted:#634948; --lf-line:#eedfde; color:var(--lf-ink); margin-bottom:1.5rem; display:grid; grid-template-columns:minmax(0,1fr) 308px; gap:24px; align-items:start; }
      .lf *, .lf *::before, .lf *::after { box-sizing:border-box; }
      .lf-col { display:flex; flex-direction:column; gap:22px; min-width:0; }
      .lf-card { background:#fff; border-radius:18px; padding:18px 20px; box-shadow:0 1px 2px rgba(60,20,18,.05), 0 8px 22px rgba(60,20,18,.06); }
      .lf-h { font-size:1.03rem; font-weight:700; line-height:1.3; margin:0; color:var(--lf-ink); }
      .lf-m { font-size:.84rem; line-height:1.45; color:var(--lf-muted); margin:0; }
      .lf-loading { margin-bottom:1.5rem; }

      .lf-folders { display:grid; grid-template-columns:repeat(auto-fit,minmax(205px,1fr)); gap:27px 16px; margin-top:22px; }
      .lf-slot { position:relative; display:flex; min-height:176px; }
      .lf-folder { position:relative; width:100%; display:flex; flex-direction:column; text-align:left; border:0; color:inherit; background:#fff; border-radius:0 15px 15px 15px; padding:9px 15px 14px; box-shadow:0 1px 2px rgba(60,20,18,.05), 0 8px 20px rgba(60,20,18,.08); }
      .lf-folder::before { content:""; position:absolute; left:0; top:-11px; width:74px; height:12px; background:inherit; border-radius:10px 10px 0 0; }
      .lf-folder::after { content:""; position:absolute; left:73px; top:-11px; width:13px; height:11px; background:inherit; clip-path:polygon(0 0,100% 100%,0 100%); }
      .lf-folder--act { background:#fff6e4; }
      .lf-folder-top { display:flex; justify-content:space-between; gap:8px; font-size:.81rem; color:var(--lf-muted); }
      .lf-folder-top span { margin-top:-8px; }
      .lf-folder-top b { font-weight:700; }
      .lf-folder-t { font-size:.94rem; font-weight:700; line-height:1.3; margin:8px 0 4px; }
      .lf-clamp { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
      [aria-expanded="true"] .lf-clamp, [aria-expanded="true"] + .lf-clamp { display:block; }
      .lf-prog { display:flex; align-items:center; gap:10px; margin-top:auto; padding-top:10px; font-size:.81rem; font-weight:700; white-space:nowrap; }
      .lf-prog i { flex:1; height:6px; border-radius:9px; background:#eadcdb; overflow:hidden; }
      .lf-prog i::before { content:""; display:block; height:100%; width:var(--v,0%); background:var(--c,#1e5a3e); border-radius:9px; }

      .lf-row { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
      .lf-ib { width:36px; height:36px; display:inline-grid; place-items:center; border-radius:50%; border:1px solid #e9d5d4; background:#fff; color:var(--lf-ink); }
      .lf-ib:hover { border-color:var(--lf-main); color:var(--lf-main); }
      .lf-seg { display:inline-flex; background:#f6ebea; border-radius:99px; padding:3px; }
      .lf-seg button { border:0; background:none; border-radius:99px; padding:6px 13px; font-size:.84rem; font-weight:600; color:#4a3331; }
      .lf-seg button[aria-pressed="true"] { background:var(--lf-main); color:#fff; }
      .lf-speak { border:0; border-radius:99px; background:#ffcb45; color:var(--lf-ink); font-size:.84rem; font-weight:600; padding:8px 14px; }
      .lf-speak:hover { background:#f5bd2c; }
      .lf :is(button,a):focus-visible { outline:3px solid #f0a500; outline-offset:2px; }
      .lf-sum { font-size:.91rem; line-height:1.5; margin:14px 0 16px; }
      .lf-kpis { display:grid; grid-template-columns:1fr 1.25fr .95fr 1.45fr; }
      .lf-kpis > div + div { border-left:1px solid var(--lf-line); padding-left:15px; }
      .lf-kpis b { display:block; font-size:1.36rem; font-weight:700; line-height:1.2; letter-spacing:-.3px; white-space:nowrap; font-variant-numeric:tabular-nums; }
      .lf-kpis span { display:block; font-size:.88rem; font-weight:600; }
      .lf-chart { position:relative; height:352px; margin:6px -20px 0; }

      .lf-task { border-radius:13px; padding:12px 14px; background:#eff7f2; margin-top:10px; }
      .lf-task--hot { background:#fdf0ef; }
      .lf-task--warm { background:#fff7e0; }
      .lf-task-t { display:block; width:100%; padding:0; border:0; background:none; text-align:left; color:inherit; font-size:.91rem; font-weight:700; line-height:1.32; }
      .lf-task .lf-m { margin:4px 0 8px; color:#4a3331; }
      .lf-task-f { display:flex; justify-content:space-between; gap:10px; font-size:.84rem; font-weight:700; }
      .lf-task-f a { color:var(--lf-main); text-decoration:none; white-space:nowrap; }
      .lf-task-f a:hover { text-decoration:underline; }
      .lf-top { list-style:none; margin:6px 0 0; padding:0; }
      .lf-top li { padding:9px 0; }
      .lf-top li + li { border-top:1px solid var(--lf-line); }
      .lf-top b { font-size:.91rem; font-weight:700; }

      @media (max-width: 1199px) {
        .lf { grid-template-columns:minmax(0,1fr); }
        .lf-tasks { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:10px; margin-top:10px; }
        .lf-tasks .lf-task { margin-top:0; }
      }
      @media (max-width: 767px) {
        .lf-card { padding:16px; }
        .lf-kpis { grid-template-columns:1fr 1.2fr; row-gap:14px; }
        .lf-kpis > div:nth-child(odd) { border-left:0; padding-left:0; }
        .lf-kpis b { font-size:1.18rem; }
        .lf-chart { height:270px; margin:6px -16px 0; }
        .lf-slot { min-height:150px; }
        .lf-ib { width:44px; height:44px; }
        .lf-seg button, .lf-speak { min-height:44px; }
      }
    `;
    document.head.appendChild(st);
  }

  const ForecastStudio = {
    latestData: null,
    activeScenario: 'base',
    chartInstance: null,
    activeAudio: null,
    speechState: 'idle', // idle | loading | playing
    speechRun: 0,        // tăng mỗi lần đọc/dừng để bỏ qua sự kiện của lượt đọc cũ
    mountId: 'aiForecastContainer',

    setSpeechState(state) {
      this.speechState = state;
      const btn = document.getElementById('aiForecastSpeakBtn');
      if (btn) btn.innerHTML = this.speakBtnHtml();
    },

    speakBtnHtml() {
      if (this.speechState === 'loading') return '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Đang tạo giọng, bấm để hủy';
      if (this.speechState === 'playing') return '<i class="bi bi-stop-circle-fill me-2" aria-hidden="true"></i>Dừng đọc';
      return '<i class="bi bi-volume-up-fill me-2" aria-hidden="true"></i>Nghe AI đọc dự báo';
    },

    stopSpeech() {
      this.speechRun += 1;
      if (this.activeAudio) {
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
        try { this.activeAudio.pause(); } catch (_) {}
        this.activeAudio = null;
      }
      try { window.speechSynthesis?.cancel(); } catch (_) {}
      this.setSpeechState('idle');
    },

    async speakSummary() {
      // Đang tạo giọng hoặc đang đọc (giọng VNPT lẫn giọng trình duyệt): bấm là dừng hẳn
      if (this.speechState !== 'idle') {
        this.stopSpeech();
        return;
      }
      const text = this.latestData?.speech_summary;
      if (!text) return;
      this.stopSpeech();
      const run = this.speechRun;
      const finish = () => { if (run === this.speechRun) this.stopSpeech(); };
      this.setSpeechState('loading');

      let res = null;
      try {
        res = await fetch('/api/ai/smartvoice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        }).then((r) => r.json());
      } catch (_) { /* lỗi mạng: dùng giọng trình duyệt bên dưới */ }
      if (run !== this.speechRun) return; // đã bấm hủy trong lúc chờ

      if (res && res.mode === 'live' && (res.audioBase64 || res.audioUrl)) {
        const audio = new Audio(res.audioBase64 ? `data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}` : res.audioUrl);
        this.activeAudio = audio;
        audio.onended = finish;
        audio.onerror = finish;
        this.setSpeechState('playing');
        try { await audio.play(); } catch (_) { finish(); }
        return;
      }

      // Dự phòng: giọng đọc của trình duyệt
      if (!('speechSynthesis' in window)) { finish(); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'vi-VN';
      u.onend = finish;
      u.onerror = finish;
      this.setSpeechState('playing');
      window.speechSynthesis.speak(u);
    },

    async scan({ scope = 'city', localityId = '', containerId = 'aiForecastContainer' } = {}) {
      injectStyles();
      this.mountId = containerId;
      this.stopSpeech();
      const box = document.getElementById(containerId);
      if (!box) return;
      box.classList.remove('d-none');
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });

      box.innerHTML = `
        <div class="lf lf-loading" style="display:block;">
          <div class="lf-card" role="status">
            <h2 class="lf-h">AI đang quét toàn bộ dữ liệu Dashboard &amp; lập dự báo kinh doanh...</h2>
            <p class="lf-m" id="aiScanStepText">Bước 1/4: Thu thập KPI thực tế &amp; chuỗi thời gian 6 tháng...</p>
            <div class="progress rounded-pill mt-3" style="height:6px;background:#f6ebea;">
              <div id="aiScanProgBar" class="progress-bar" style="width:28%;background:#922724;"></div>
            </div>
          </div>
        </div>
      `;

      const stepTexts = [
        { pct: 48, text: 'Bước 2/4: Chạy mô hình hồi quy OLS dự báo 30 ngày & 90 ngày tới...' },
        { pct: 74, text: 'Bước 3/4: Phân tích phễu chuyển đổi SmartUX & hậu kiểm OCOP 36 tháng...' },
        { pct: 92, text: 'Bước 4/4: Tổng hợp tín hiệu VNPT vnSocial & kế hoạch tăng trưởng 30 ngày...' }
      ];
      let stepIdx = 0;
      const stepTimer = setInterval(() => {
        if (stepIdx >= stepTexts.length) return;
        const st = stepTexts[stepIdx++];
        const bar = document.getElementById('aiScanProgBar');
        const txt = document.getElementById('aiScanStepText');
        if (bar) bar.style.width = st.pct + '%';
        if (txt) txt.textContent = st.text;
      }, 240);

      try {
        const [res] = await Promise.all([
          fetch('/api/ai/dashboard-forecast', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope, locality_id: localityId })
          }).then((r) => r.json()),
          new Promise((r) => setTimeout(r, 750))
        ]);
        clearInterval(stepTimer);
        if (!res.success || !res.forecast) throw new Error(res.message || 'Không thể phân tích Dashboard');
        this.latestData = res.forecast;
        this.activeScenario = 'base';
        this.render(scope, localityId);
      } catch (err) {
        clearInterval(stepTimer);
        box.innerHTML = `
          <div class="alert alert-danger rounded-4 border-0 shadow-sm mb-4">
            <i class="bi bi-exclamation-triangle-fill me-2"></i>
            <strong>Không thể quét AI Dashboard:</strong> ${esc(err.message)}
          </div>
        `;
      }
    },

    // Rút gọn cảnh báo từ API thành một thẻ hồ sơ
    folderInfo(w) {
      const d = this.latestData;
      const title = String(w.title || '');
      const nums = (String(w.detail || '').match(/\d+(?= hồ sơ)/g) || []).map(Number);
      if (w.level === 'HIGH') {
        const missing = nums.reduce((x, y) => x + y, 0);
        return { tab: 'Hậu kiểm', state: 'Cần xử lý', color: '#922724', title: title.replace(/^Hậu kiểm\s+(.)/, (_, ch) => ch.toUpperCase()), pct: 0, note: missing ? `Thiếu ${missing} giấy tờ` : '' };
      }
      if (w.level === 'GOOD') {
        const pct = Number(d.vn_social?.positive_pct) || 0;
        return { tab: 'Dư luận', state: 'Tích cực', color: '#1e5a3e', title: title.replace(/\s*\(.*\)\s*$/, ''), lead: `Đánh giá trung bình ${String(d.avg_rating).replace('.', ',')}★. `, pct, note: pct ? `${pct}%` : '' };
      }
      const pending = title.match(/Tồn đọng (\d+) hồ sơ/);
      return pending
        ? { tab: 'Thẩm định', state: 'Đang chờ', color: '#8a5600', title, pct: 0, note: `0/${pending[1]} đã duyệt` }
        : { tab: 'Phản hồi', state: 'Cần chú ý', color: '#8a5600', title, pct: 0, note: '' };
    },

    render(scope, localityId) {
      const d = this.latestData;
      const box = document.getElementById(this.mountId);
      if (!d || !box) return;
      const sc = d.scenarios[this.activeScenario] || d.scenarios.base;
      const scLabelMap = { conservative: 'Thận trọng (-12%)', base: 'Cơ sở (OLS)', optimistic: 'Tích cực (+22%)' };
      const growthSign = d.growth_pct >= 0 ? '+' : '';
      const growthTxt = `${growthSign}${String(d.growth_pct).replace('.', ',')}%`;
      // Có LLM thật thì hiện nguyên nhận định của AI, không thì một câu ngắn
      const summary = d.engine_mode === 'vnpt_llm_live'
        ? d.executive_summary
        : `Chỉ số sức khỏe ${d.health_score}/100, đà tăng trưởng dự báo ${growthTxt} trong 30 ngày tới.`;
      const order = { MEDIUM: 0, GOOD: 1, HIGH: 2 };
      const warnings = [...(d.warnings || [])].sort((x, y) => (order[x.level] ?? 1) - (order[y.level] ?? 1));
      const taskTone = (p) => (/ƯU TIÊN/i.test(p) ? 'lf-task--hot' : (/DOANH THU/i.test(p) ? 'lf-task--warm' : ''));
      const scBtn = (key, label) => `<button type="button" data-sc="${key}" aria-pressed="${this.activeScenario === key}">${label}</button>`;
      const kpi = (val, label, note) => `<div><b>${val}</b><span>${label}</span><p class="lf-m">${note}</p></div>`;

      box.innerHTML = `
        <div class="lf" id="aiForecastResultCard">
          <div class="lf-col">
            ${warnings.length ? `
            <section aria-label="Cảnh báo sớm và hậu kiểm">
              <h2 class="lf-h">Cảnh báo sớm &amp; hậu kiểm</h2>
              <div class="lf-folders">
                ${warnings.map((w) => {
                  const f = this.folderInfo(w);
                  const act = w.level === 'HIGH';
                  return `
                  <div class="lf-slot">
                    <button type="button" class="lf-folder ${act ? 'lf-folder--act' : ''}" data-lf-toggle aria-expanded="false" title="Bấm để xem đầy đủ">
                      <span class="lf-folder-top"><span>${f.tab}</span><b style="color:${f.color};">${f.state}</b></span>
                      <span class="lf-folder-t">${esc(f.title)}</span>
                      <span class="lf-m lf-clamp">${esc((f.lead || '') + (w.detail || ''))}</span>
                      ${f.note ? `<span class="lf-prog" style="--v:${f.pct}%;--c:${f.color};"><i></i>${esc(f.note)}</span>` : ''}
                    </button>
                  </div>`;
                }).join('')}
              </div>
            </section>` : ''}

            <section class="lf-card" aria-label="Quét AI và dự báo kinh doanh">
              <div class="lf-row" style="align-items:flex-start;flex-wrap:nowrap;">
                <div>
                  <h2 class="lf-h">Quét AI &amp; Dự báo kinh doanh</h2>
                  <p class="lf-m">OLS, SmartUX Funnel, VNPT vnSocial. Quét lúc ${new Date(d.scanned_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
                <div class="d-flex gap-2">
                  <button type="button" class="lf-ib" id="aiForecastCopyBtn" title="Chép tóm tắt báo cáo" aria-label="Chép tóm tắt báo cáo"><i class="bi bi-clipboard" aria-hidden="true"></i></button>
                  <button type="button" class="lf-ib" id="aiForecastRescanBtn" title="Quét lại dữ liệu mới nhất" aria-label="Quét lại dữ liệu mới nhất"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i></button>
                </div>
              </div>
              <div class="lf-row" style="margin-top:14px;">
                <div class="lf-seg" role="group" aria-label="Chọn kịch bản dự báo">
                  ${scBtn('conservative', 'Thận trọng')}${scBtn('base', 'Cơ sở')}${scBtn('optimistic', 'Tích cực')}
                </div>
                <button type="button" class="lf-speak" id="aiForecastSpeakBtn">${this.speakBtnHtml()}</button>
              </div>
              <p class="lf-sum">${esc(summary)}</p>
              <div class="lf-kpis">
                ${kpi(fmtNum(sc.visits_30d), 'lượt truy cập', `Quý tới ${fmtNum(sc.visits_90d)}`)}
                ${kpi(fmtNum(sc.checkins_30d), 'check-in', `Phễu SmartUX ${String(d.funnel.checkin_rate_pct).replace('.', ',')}%`)}
                ${kpi(fmtNum(sc.orders_30d), 'đơn hàng', `Quý tới ${fmtNum(sc.orders_90d)}`)}
                ${kpi(fmtVnd(sc.revenue_30d), 'doanh thu', `Quý tới ${fmtVnd(sc.revenue_90d)}`)}
              </div>
              <div class="lf-row" style="margin-top:16px;">
                <b style="font-size:.88rem;">Lượt truy cập theo tháng</b>
                <span class="lf-m">Giá trị đơn TB ${fmtVnd(d.avg_order_value)}</span>
              </div>
              <div class="lf-chart"><canvas id="aiForecastChart" role="img" aria-label="Biểu đồ lượt truy cập 6 tháng qua và dự báo 3 tháng tới"></canvas></div>
              <p class="lf-m" style="margin-top:10px;" title="${esc(d.governance_note)}">Chỉ mang tính tham khảo hỗ trợ lãnh đạo ra quyết định.</p>
            </section>
          </div>

          <div class="lf-col">
            <section class="lf-card" style="padding:18px 14px 14px;" aria-label="Việc cần làm">
              <div style="padding:0 4px;">
                <h2 class="lf-h">Việc cần làm</h2>
                <p class="lf-m">Đề xuất kinh doanh &amp; kế hoạch 30 ngày</p>
              </div>
              <div class="lf-tasks">
                ${(d.recommendations || []).map((r) => `
                  <div class="lf-task ${taskTone(r.priority)}">
                    <button type="button" class="lf-task-t" data-lf-toggle aria-expanded="false" title="Bấm để xem đầy đủ">${esc(r.title)}</button>
                    <p class="lf-m lf-clamp">${esc(r.detail)}</p>
                    <div class="lf-task-f"><span>${esc(r.impact)}</span>${r.href ? `<a href="${esc(r.href)}">Thực hiện →</a>` : ''}</div>
                  </div>
                `).join('')}
              </div>
            </section>
            ${Array.isArray(d.top_performers) && d.top_performers.length ? `
            <section class="lf-card" aria-label="Top dẫn đầu">
              <h2 class="lf-h">Top ${d.top_performers.length} dẫn đầu</h2>
              <ol class="lf-top">
                ${d.top_performers.map((t, i) => `<li><b>${i + 1}. ${esc(t.name)}</b><p class="lf-m">${esc(String(t.metric || '').replace(/ · /g, ', '))}</p></li>`).join('')}
              </ol>
            </section>` : ''}
          </div>
        </div>
      `;

      box.querySelectorAll('[data-sc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.activeScenario = btn.getAttribute('data-sc') || 'base';
          this.render(scope, localityId);
          box.querySelector(`[data-sc="${this.activeScenario}"]`)?.focus({ preventScroll: true });
        });
      });
      box.querySelectorAll('[data-lf-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true')));
      });
      box.querySelector('#aiForecastSpeakBtn')?.addEventListener('click', () => this.speakSummary());
      box.querySelector('#aiForecastRescanBtn')?.addEventListener('click', () => this.scan({ scope, localityId, containerId: this.mountId }));
      box.querySelector('#aiForecastCopyBtn')?.addEventListener('click', async () => {
        const txt = `${d.scope_title} - Dự báo AI (${scLabelMap[this.activeScenario]})\n` +
          `• Sức khỏe hệ sinh thái: ${d.health_score}/100 | Tăng trưởng: ${growthSign}${d.growth_pct}%\n` +
          `• 30 ngày tới: ${fmtNum(sc.visits_30d)} truy cập | ${fmtNum(sc.orders_30d)} đơn | ${fmtVnd(sc.revenue_30d)}\n` +
          `• Quý tới (90 ngày): ${fmtNum(sc.visits_90d)} truy cập | ${fmtNum(sc.orders_90d)} đơn | ${fmtVnd(sc.revenue_90d)}\n` +
          `• Nhận định: ${d.executive_summary}`;
        try {
          await navigator.clipboard.writeText(txt);
          if (typeof window.showAdminToast === 'function') window.showAdminToast('Đã copy báo cáo dự báo AI!', 'success');
        } catch (_) {}
      });

      this.renderChart();
    },

    renderChart() {
      const canvas = document.getElementById('aiForecastChart');
      if (!canvas || typeof window.Chart !== 'function' || !this.latestData) return;
      if (this.chartInstance) {
        try { this.chartInstance.destroy(); } catch (_) {}
        this.chartInstance = null;
      }

      const c = this.latestData.chart;
      const histV = c.historical_visits || [];
      const futLabels = c.forecast_labels || [];
      const labels = [...(c.historical_labels || []), ...futLabels];
      const lastIdx = Math.max(0, histV.length - 1);
      const lastHist = histV.length ? histV[lastIdx] : 0;
      const SC = {
        optimistic: { name: 'Tích cực', color: '#1e5a3e' },
        base: { name: 'Cơ sở', color: '#922724' },
        conservative: { name: 'Thận trọng', color: '#8a5600' }
      };
      const active = SC[this.activeScenario] ? this.activeScenario : 'base';
      const series = (key) => [...Array(lastIdx).fill(null), lastHist, ...((c.scenarios[key] || {}).monthly_visits || [])];
      const grad = (from, to) => (ctx) => {
        const area = ctx.chart.chartArea;
        if (!area) return from;
        const g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
        g.addColorStop(0, from);
        g.addColorStop(1, to);
        return g;
      };
      const narrow = () => canvas.parentElement.clientWidth < 520;
      const font = (w, px) => `${w} ${px}px ${getComputedStyle(canvas).fontFamily || 'sans-serif'}`;

      // Ghi số và tên kịch bản ngay trên biểu đồ
      const labelPlugin = {
        id: 'lfLabels',
        afterDatasetsDraw(chart) {
          const { ctx, chartArea: ar } = chart;
          const small = narrow();
          const pts = chart.getDatasetMeta(0).data;
          const act = chart.getDatasetMeta(1).data;
          if (!pts.length || !act.length) return;
          const put = (text, x, y, color, align = 'center', weight = 700, px = 12.5) => {
            ctx.font = font(weight, px);
            ctx.textAlign = align;
            ctx.fillStyle = color;
            ctx.fillText(text, x, y);
          };
          ctx.save();
          histV.forEach((v, i) => {
            if (small && i !== 0 && i !== lastIdx) return;
            const now = i === lastIdx;
            put(fmtNum(v), pts[i].x + (now ? 4 : 0), pts[i].y - 12, '#1c0b0a', now ? 'right' : (i === 0 && small ? 'left' : 'center'));
          });
          const midY = ar.bottom - 34;
          const xNow = pts[lastIdx].x;
          const xEnd = act[act.length - 1].x;
          put(small ? 'Thực tế' : `Thực tế ${histV.length} tháng`, (ar.left + xNow) / 2, midY, '#ffffff', 'center', 600, 13);
          put(small ? 'Dự báo' : `Dự báo ${futLabels.length} tháng`, (xNow + xEnd) / 2, midY, '#3a1c1a', 'center', 600, 13);
          // Các tháng dự báo trước tháng cuối
          const low = chart.getDatasetMeta(1 + ['optimistic', 'base', 'conservative'].filter((k) => k !== active).indexOf('conservative') + 1);
          const under = active === 'conservative' ? act : (low?.data || act);
          if (!small) {
            series(active).forEach((v, i) => {
              if (i > lastIdx && i < labels.length - 1) put(fmtNum(v), act[i].x, under[i].y + 21, '#1c0b0a');
            });
          }
          // Nhãn cuối đường, tự giãn để không đè nhau
          const ends = ['optimistic', 'base', 'conservative'].map((k) => {
            const vals = series(k);
            return { k, v: vals[vals.length - 1], y: chart.scales.y.getPixelForValue(vals[vals.length - 1]) };
          });
          const gap = 17;
          if (ends[1].y - ends[0].y < gap) ends[0].y = ends[1].y - gap;
          if (ends[2].y - ends[1].y < gap) ends[2].y = ends[1].y + gap;
          ends.forEach((e) => put(small ? fmtNum(e.v) : `${SC[e.k].name} ${fmtNum(e.v)}`, xEnd + 11, e.y + 4, SC[e.k].color, 'left', e.k === active ? 700 : 600));
          ctx.restore();
        }
      };

      const dashed = (key) => ({
        label: `Kịch bản ${SC[key].name}`,
        data: series(key),
        borderColor: SC[key].color,
        borderWidth: 2,
        borderDash: [6, 5],
        pointRadius: 0,
        pointHitRadius: 10,
        order: 0, // vẽ sau cùng để không bị vùng màu che
        cubicInterpolationMode: 'monotone',
        fill: false
      });

      this.chartInstance = new Chart(canvas, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Lượt truy cập thực tế',
              order: 1,
              data: [...histV, ...Array(futLabels.length).fill(null)],
              borderColor: '#922724',
              backgroundColor: grad('#3b475b', '#0f172a'),
              borderWidth: 2.6,
              pointRadius: 4.5,
              pointBorderWidth: 2.3,
              pointBackgroundColor: '#ffffff',
              pointBorderColor: '#922724',
              cubicInterpolationMode: 'monotone',
              fill: 'origin'
            },
            {
              label: `Dự báo AI (${SC[active].name})`,
              order: 2,
              data: series(active),
              borderColor: SC[active].color,
              backgroundColor: grad('#e6b3b0', '#f6e2e1'),
              borderWidth: 2.6,
              pointRadius: 4.5,
              pointBorderWidth: 2.3,
              pointBackgroundColor: '#ffffff',
              pointBorderColor: SC[active].color,
              cubicInterpolationMode: 'monotone',
              fill: 'origin'
            },
            ...['optimistic', 'base', 'conservative'].filter((k) => k !== active).map(dashed)
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 26, left: 22, right: narrow() ? 54 : 126 } },
          interaction: { mode: 'index', intersect: false },
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, display: false },
            x: { grid: { display: false }, border: { color: '#e3cfce' }, ticks: { color: '#634948', font: { size: 12 }, maxRotation: 0, autoSkip: narrow() } }
          }
        },
        plugins: [labelPlugin]
      });
    },

    // Optional hook so Excel/Word/PDF export includes AI Forecast if scanned
    appendToExportPayload(payload) {
      const d = this.latestData;
      if (!d || !payload) return payload;
      const sc = d.scenarios[this.activeScenario] || d.scenarios.base;
      if (document.getElementById('aiForecastChart')) {
        payload.chartIds = [
          { id: 'aiForecastChart', title: `Biểu đồ Dự báo Kinh doanh AI (${d.scope_title})` },
          ...(payload.chartIds || [])
        ];
      }
      payload.tables = [
        {
          title: `Dự báo Kinh doanh AI 30-90 ngày (${d.scope_title} • Sức khỏe ${d.health_score}/100)`,
          columns: ['Kịch bản', 'Truy cập 30 ngày', 'Đơn hàng 30 ngày', 'Doanh thu 30 ngày', 'Doanh thu Quý (90 ngày)'],
          rows: [
            ['Thận trọng (-12%)', fmtNum(d.scenarios.conservative.visits_30d), fmtNum(d.scenarios.conservative.orders_30d), fmtVnd(d.scenarios.conservative.revenue_30d), fmtVnd(d.scenarios.conservative.revenue_90d)],
            ['Cơ sở (OLS)', fmtNum(d.scenarios.base.visits_30d), fmtNum(d.scenarios.base.orders_30d), fmtVnd(d.scenarios.base.revenue_30d), fmtVnd(d.scenarios.base.revenue_90d)],
            ['Tích cực (+22%)', fmtNum(d.scenarios.optimistic.visits_30d), fmtNum(d.scenarios.optimistic.orders_30d), fmtVnd(d.scenarios.optimistic.revenue_30d), fmtVnd(d.scenarios.optimistic.revenue_90d)]
          ]
        },
        ...(payload.tables || [])
      ];
      return payload;
    }
  };

  window.addEventListener('pagehide', () => ForecastStudio.stopSpeech());
  window.LecoDashboardForecast = ForecastStudio;
})();
