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
      .ai-forecast-shell {
        background: #ffffff;
        border: 1.5px solid #e2e8f0;
        border-radius: 20px;
        overflow: hidden;
        box-shadow: 0 16px 40px rgba(15, 23, 42, 0.08);
        margin-bottom: 1.5rem;
      }
      .ai-forecast-shell .badge {
        white-space: normal;
        text-align: left;
        max-width: 100%;
        line-height: 1.35;
      }
      .ai-forecast-head {
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 52%, #922724 100%);
        color: #ffffff;
        padding: 16px 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
      }
      .ai-forecast-kpi {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        padding: 13px 15px;
        height: 100%;
      }
      .ai-forecast-kpi-val {
        font-size: 1.28rem;
        font-weight: 800;
        color: #0f172a;
        line-height: 1.2;
      }
      .ai-scenario-pill {
        border: 1px solid rgba(255,255,255,0.28);
        background: rgba(255,255,255,0.12);
        color: #f8fafc;
        border-radius: 999px;
        padding: 5px 12px;
        font-size: 0.75rem;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.15s;
      }
      .ai-scenario-pill.active {
        background: #ffffff;
        color: #922724;
        border-color: #ffffff;
      }
      .ai-action-card {
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        padding: 12px 14px;
        background: #ffffff;
        transition: border-color 0.18s;
      }
      .ai-action-card:hover { border-color: #922724; }
      .ai-warn-card {
        border-radius: 13px;
        padding: 11px 13px;
        border: 1px solid #e2e8f0;
      }
      .ai-warn-card--HIGH { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
      .ai-warn-card--MEDIUM { background: #fffbeb; border-color: #fde68a; color: #92400e; }
      .ai-warn-card--GOOD { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
      @media (max-width: 767px) {
        .ai-forecast-head { padding: 13px 14px; }
        .ai-forecast-kpi-val { font-size: 1.08rem; }
      }
    `;
    document.head.appendChild(st);
  }

  const ForecastStudio = {
    latestData: null,
    activeScenario: 'base',
    chartInstance: null,
    activeAudio: null,
    mountId: 'aiForecastContainer',

    stopSpeech() {
      try { window.speechSynthesis?.cancel(); } catch (_) {}
      if (this.activeAudio) {
        try { this.activeAudio.pause(); } catch (_) {}
        this.activeAudio = null;
      }
      const btn = document.getElementById('aiForecastSpeakBtn');
      if (btn) btn.innerHTML = '<i class="bi bi-volume-up-fill me-1"></i>Nghe AI đọc dự báo';
    },

    async speakSummary() {
      const btn = document.getElementById('aiForecastSpeakBtn');
      if (this.activeAudio && !this.activeAudio.paused) {
        this.stopSpeech();
        return;
      }
      if (!this.latestData?.speech_summary) return;
      this.stopSpeech();
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang tạo giọng VNPT...';
      }
      try {
        const res = await fetch('/api/ai/smartvoice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: this.latestData.speech_summary })
        }).then((r) => r.json());
        if (btn) btn.disabled = false;
        if (res && res.mode === 'live' && (res.audioBase64 || res.audioUrl)) {
          const src = res.audioBase64 ? `data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}` : res.audioUrl;
          const audio = new Audio(src);
          this.activeAudio = audio;
          if (btn) btn.innerHTML = '<i class="bi bi-stop-circle-fill me-1"></i>Dừng đọc (VNPT LIVE)';
          audio.onended = () => this.stopSpeech();
          audio.onerror = () => this.stopSpeech();
          await audio.play();
          return;
        }
        // Fallback Web Speech TTS
        if ('speechSynthesis' in window) {
          const u = new SpeechSynthesisUtterance(this.latestData.speech_summary);
          u.lang = 'vi-VN';
          u.onend = () => this.stopSpeech();
          window.speechSynthesis.speak(u);
          if (btn) btn.innerHTML = '<i class="bi bi-stop-circle-fill me-1"></i>Dừng đọc';
        }
      } catch (_) {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '<i class="bi bi-volume-up-fill me-1"></i>Nghe AI đọc dự báo';
        }
      }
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
        <div class="ai-forecast-shell">
          <div class="ai-forecast-head">
            <div class="d-flex align-items-center gap-2">
              <div class="spinner-border spinner-border-sm text-warning" role="status"></div>
              <div>
                <div class="fw-bold" style="font-size:0.95rem;">AI đang quét toàn bộ dữ liệu Dashboard &amp; lập dự báo kinh doanh...</div>
                <div style="font-size:0.75rem;color:#cbd5e1;" id="aiScanStepText">Bước 1/4: Thu thập KPI thực tế &amp; chuỗi thời gian 6 tháng...</div>
              </div>
            </div>
          </div>
          <div class="p-3 bg-light">
            <div class="progress rounded-pill" style="height:8px;">
              <div id="aiScanProgBar" class="progress-bar progress-bar-striped progress-bar-animated bg-danger" style="width:28%;"></div>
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

    render(scope, localityId) {
      const d = this.latestData;
      const box = document.getElementById(this.mountId);
      if (!d || !box) return;
      const sc = d.scenarios[this.activeScenario] || d.scenarios.base;
      const scLabelMap = { conservative: 'Thận trọng (-12%)', base: 'Cơ sở (OLS)', optimistic: 'Tích cực (+22%)' };
      const healthColor = d.health_score >= 80 ? '#16a34a' : (d.health_score >= 65 ? '#d97706' : '#dc2626');
      const growthSign = d.growth_pct >= 0 ? '+' : '';

      box.innerHTML = `
        <div class="ai-forecast-shell" id="aiForecastResultCard">
          <div class="ai-forecast-head">
            <div class="d-flex align-items-center gap-3">
              <div class="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0" style="width:42px;height:42px;background:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.25);">
                <i class="bi bi-stars fs-5 text-warning"></i>
              </div>
              <div>
                <div class="fw-bold d-flex align-items-center flex-wrap gap-2" style="font-size:0.98rem;">
                  <span>AI Quét Dashboard &amp; Dự Báo Kinh Doanh - ${esc(d.scope_title)}</span>
                  <span class="badge rounded-pill" style="background:${healthColor};font-size:0.72rem;">Sức khỏe: ${d.health_score}/100</span>
                </div>
                <div style="font-size:0.74rem;color:#cbd5e1;">
                  Mô hình chuỗi thời gian OLS + SmartUX Funnel + VNPT vnSocial • Quét lúc ${new Date(d.scanned_at).toLocaleTimeString('vi-VN')}
                </div>
              </div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <div class="d-flex gap-1 flex-wrap" role="group" aria-label="Chọn kịch bản dự báo">
                <button type="button" class="ai-scenario-pill ${this.activeScenario === 'conservative' ? 'active' : ''}" data-sc="conservative">Thận trọng</button>
                <button type="button" class="ai-scenario-pill ${this.activeScenario === 'base' ? 'active' : ''}" data-sc="base">Cơ sở</button>
                <button type="button" class="ai-scenario-pill ${this.activeScenario === 'optimistic' ? 'active' : ''}" data-sc="optimistic">Tích cực</button>
              </div>
              <button type="button" class="btn btn-sm btn-warning text-dark fw-bold rounded-pill px-3" id="aiForecastSpeakBtn">
                <i class="bi bi-volume-up-fill me-1"></i>Nghe AI đọc dự báo
              </button>
              <button type="button" class="btn btn-sm btn-outline-light rounded-pill px-2 fw-semibold" id="aiForecastCopyBtn" title="Copy tóm tắt báo cáo">
                <i class="bi bi-clipboard-check"></i>
              </button>
              <button type="button" class="btn btn-sm btn-outline-light rounded-pill px-2 fw-semibold" id="aiForecastRescanBtn" title="Quét lại dữ liệu mới nhất">
                <i class="bi bi-arrow-clockwise"></i>
              </button>
            </div>
          </div>

          <div class="p-3 p-md-4">
            <!-- Executive Summary -->
            <div class="rounded-4 p-3 mb-3 d-flex flex-column gap-2" style="background:#fdf6f6;border:1px solid #f5d0d0;">
              <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
                <strong style="color:#922724;font-size:0.84rem;"><i class="bi bi-cpu-fill me-1"></i>Tóm tắt điều hành AI (${esc(scLabelMap[this.activeScenario])})</strong>
                <span class="badge bg-white text-dark border rounded-pill" style="font-size:0.71rem;">Đà tăng trưởng: <strong class="${d.growth_pct >= 0 ? 'text-success' : 'text-danger'}">${growthSign}${d.growth_pct}%</strong></span>
              </div>
              <p class="mb-0 small text-dark" style="line-height:1.55;">${esc(d.executive_summary)}</p>
              ${Array.isArray(d.top_performers) && d.top_performers.length ? `
                <div class="d-flex flex-wrap gap-2 pt-1">
                  ${d.top_performers.map((t, i) => `<span class="badge rounded-pill bg-white text-dark border px-2 py-1" style="font-size:0.72rem;font-weight:600;">🏆 Top ${i + 1}: <strong>${esc(t.name)}</strong> (${esc(t.metric)})</span>`).join('')}
                </div>
              ` : ''}
            </div>

            <!-- 4 Forecast KPI Cards -->
            <div class="row g-3 mb-4">
              <div class="col-md-3 col-6">
                <div class="ai-forecast-kpi">
                  <div class="small text-muted fw-semibold mb-1"><i class="bi bi-globe2 text-success me-1"></i>Dự báo Truy cập (30 ngày)</div>
                  <div class="ai-forecast-kpi-val">${fmtNum(sc.visits_30d)}</div>
                  <div class="small text-success fw-semibold mt-1">Quý tới: ${fmtNum(sc.visits_90d)} lượt</div>
                </div>
              </div>
              <div class="col-md-3 col-6">
                <div class="ai-forecast-kpi">
                  <div class="small text-muted fw-semibold mb-1"><i class="bi bi-qr-code-scan text-warning me-1"></i>Dự báo Check-in (30 ngày)</div>
                  <div class="ai-forecast-kpi-val">${fmtNum(sc.checkins_30d)}</div>
                  <div class="small text-muted mt-1">Phễu SmartUX: <strong>${d.funnel.checkin_rate_pct}%</strong></div>
                </div>
              </div>
              <div class="col-md-3 col-6">
                <div class="ai-forecast-kpi">
                  <div class="small text-muted fw-semibold mb-1"><i class="bi bi-bag-check-fill text-primary me-1"></i>Dự báo Đơn hàng (30 ngày)</div>
                  <div class="ai-forecast-kpi-val">${fmtNum(sc.orders_30d)} đơn</div>
                  <div class="small text-primary fw-semibold mt-1">Quý tới: ${fmtNum(sc.orders_90d)} đơn</div>
                </div>
              </div>
              <div class="col-md-3 col-6">
                <div class="ai-forecast-kpi" style="background:#f0fdf4;border-color:#bbf7d0;">
                  <div class="small text-success fw-bold mb-1"><i class="bi bi-cash-coin me-1"></i>Dự báo Doanh thu (30 ngày)</div>
                  <div class="ai-forecast-kpi-val" style="color:#15803d;">${fmtVnd(sc.revenue_30d)}</div>
                  <div class="small text-success fw-semibold mt-1">Quý tới: ${fmtVnd(sc.revenue_90d)}</div>
                </div>
              </div>
            </div>

            <!-- Historical + 3-Month Forecast Trend Chart -->
            <div class="rounded-4 border p-3 mb-4 bg-white">
              <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                <div>
                  <h6 class="fw-bold mb-0"><i class="bi bi-graph-up-arrow me-2" style="color:#922724;"></i>Biểu Đồ Chuỗi Thực Tế (6 Tháng) &amp; Dự Báo AI (3 Tháng Tới)</h6>
                  <small class="text-muted">Đường liền: Số liệu thực tế SQLite • Đường nét đứt: Dự báo AI kịch bản <strong>${esc(scLabelMap[this.activeScenario])}</strong> (kèm dải Thận trọng - Tích cực)</small>
                </div>
                <span class="badge rounded-pill bg-light text-dark border" style="font-size:0.72rem;">Giá trị đơn TB (AOV): ${fmtVnd(d.avg_order_value)}</span>
              </div>
              <div style="position:relative;height:255px;">
                <canvas id="aiForecastChart" role="img" aria-label="Biểu đồ dự báo kinh doanh AI 3 tháng tới"></canvas>
              </div>
            </div>

            <!-- 2-Column Action Playbook & Early Warnings -->
            <div class="row g-3">
              <div class="col-lg-7">
                <h6 class="fw-bold mb-2" style="color:#0f172a;"><i class="bi bi-rocket-takeoff-fill me-1 text-danger"></i>Đề Xuất Kinh Doanh &amp; Kế Hoạch 30 Ngày</h6>
                <div class="d-flex flex-column gap-2">
                  ${(d.recommendations || []).map((r) => `
                    <div class="ai-action-card">
                      <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-1">
                        <span class="badge rounded-pill" style="background:rgba(146,39,36,0.12);color:#922724;font-size:0.68rem;">${esc(r.priority)}</span>
                        <span class="badge rounded-pill bg-success bg-opacity-10 text-success border border-success border-opacity-25" style="font-size:0.7rem;">Tác động: ${esc(r.impact)}</span>
                      </div>
                      <div class="fw-bold small text-dark mb-1">${esc(r.title)}</div>
                      <div class="text-muted" style="font-size:0.78rem;line-height:1.45;">${esc(r.detail)}</div>
                      ${r.href ? `<a href="${esc(r.href)}" class="small fw-bold text-decoration-none d-inline-block mt-1" style="color:#922724;">Thực hiện ngay →</a>` : ''}
                    </div>
                  `).join('')}
                </div>
              </div>
              <div class="col-lg-5">
                <h6 class="fw-bold mb-2" style="color:#0f172a;"><i class="bi bi-shield-exclamation me-1 text-warning"></i>Cảnh Báo Sớm &amp; Hậu Kiểm (SmartUX / vnSocial)</h6>
                <div class="d-flex flex-column gap-2">
                  ${(d.warnings || []).map((w) => `
                    <div class="ai-warn-card ai-warn-card--${esc(w.level)}">
                      <div class="fw-bold small mb-1">${w.level === 'HIGH' ? '🔴 ' : (w.level === 'MEDIUM' ? '🟠 ' : '🟢 ')}${esc(w.title)}</div>
                      <div style="font-size:0.77rem;line-height:1.45;opacity:0.92;">${esc(w.detail)}</div>
                    </div>
                  `).join('')}
                </div>
                <div class="mt-2 p-2 rounded-3 bg-light border text-muted" style="font-size:0.71rem;line-height:1.4;">
                  <i class="bi bi-info-circle me-1"></i>${esc(d.governance_note)}
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      // Bind interactive scenario buttons, TTS button, copy & rescan
      box.querySelectorAll('[data-sc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.activeScenario = btn.getAttribute('data-sc') || 'base';
          this.render(scope, localityId);
        });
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
      const histLabels = c.historical_labels || [];
      const futLabels = c.forecast_labels || [];
      const labels = [...histLabels, ...futLabels];
      const histV = c.historical_visits || [];
      const lastHist = histV.length ? histV[histV.length - 1] : 0;

      const activeSc = c.scenarios[this.activeScenario] || c.scenarios.base;
      const optSc = c.scenarios.optimistic;
      const consSc = c.scenarios.conservative;

      const padNulls = Array(Math.max(0, histV.length - 1)).fill(null);
      const actualSeries = [...histV, ...Array(futLabels.length).fill(null)];
      const forecastSeries = [...padNulls, lastHist, ...(activeSc.monthly_visits || [])];
      const upperSeries = [...padNulls, lastHist, ...(optSc.monthly_visits || [])];
      const lowerSeries = [...padNulls, lastHist, ...(consSc.monthly_visits || [])];

      this.chartInstance = new Chart(canvas, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Lượt truy cập thực tế',
              data: actualSeries,
              borderColor: '#0f172a',
              backgroundColor: 'rgba(15, 23, 42, 0.08)',
              borderWidth: 2.8,
              pointRadius: 4,
              pointBackgroundColor: '#0f172a',
              tension: 0.35,
              fill: true
            },
            {
              label: 'Dự báo AI (kịch bản đang chọn)',
              data: forecastSeries,
              borderColor: '#922724',
              backgroundColor: 'rgba(146, 39, 36, 0.10)',
              borderWidth: 3,
              borderDash: [7, 5],
              pointRadius: 5,
              pointBackgroundColor: '#922724',
              tension: 0.35,
              fill: false
            },
            {
              label: 'Biên Tích cực (+22%)',
              data: upperSeries,
              borderColor: 'rgba(22, 163, 74, 0.45)',
              backgroundColor: 'rgba(22, 163, 74, 0.06)',
              borderWidth: 1.5,
              borderDash: [3, 4],
              pointRadius: 2,
              tension: 0.35,
              fill: '+1'
            },
            {
              label: 'Biên Thận trọng (-12%)',
              data: lowerSeries,
              borderColor: 'rgba(217, 119, 6, 0.45)',
              borderWidth: 1.5,
              borderDash: [3, 4],
              pointRadius: 2,
              tension: 0.35,
              fill: false
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, padding: 12, font: { size: 11 } } }
          },
          scales: {
            y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
            x: { grid: { display: false } }
          }
        }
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

  window.LecoDashboardForecast = ForecastStudio;
})();
