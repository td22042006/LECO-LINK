/**
 * LECO-LINK Dashboard Export Engine
 * Supports Excel (.xls), Word (.doc), and PDF (Print Report) with embedded Chart.js images.
 */
(function () {
  'use strict';

  function escHtml(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatNowVi() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function stampSlug() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  function slugFile(str) {
    return String(str || 'bao-cao-dashboard')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'bao-cao-dashboard';
  }

  function captureCharts(chartIds) {
    const imgs = [];
    (chartIds || []).forEach((item) => {
      const id = typeof item === 'string' ? item : item.id;
      const title = typeof item === 'string' ? '' : (item.title || '');
      const canvas = document.getElementById(id);
      if (!canvas || typeof canvas.toDataURL !== 'function') return;
      try {
        const tmp = document.createElement('canvas');
        tmp.width = canvas.width || 600;
        tmp.height = canvas.height || 300;
        const ctx = tmp.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, tmp.width, tmp.height);
        ctx.drawImage(canvas, 0, 0);
        imgs.push({ title, dataUrl: tmp.toDataURL('image/png') });
      } catch (_) {}
    });
    return imgs;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 300);
  }

  function notifyExport(msg, type) {
    if (typeof window.showAdminToast === 'function') {
      window.showAdminToast(msg, type || 'success');
    } else if (typeof window.locToast === 'function') {
      window.locToast(msg, type || 'success');
    } else if (typeof window.showToast === 'function') {
      window.showToast(msg, type || 'success');
    }
  }

  function buildSectionsHtml(payload, options) {
    const isExcel = Boolean(options && options.isExcel);
    const kpis = payload.kpis || [];
    const tables = payload.tables || [];
    const charts = (!isExcel && payload.chartIds) ? captureCharts(payload.chartIds) : [];

    let html = '';

    if (kpis.length > 0) {
      html += `<h2>1. Chỉ số tổng quan (KPI)</h2>`;
      if (isExcel) {
        html += `<table class="data-table"><thead><tr><th>Chỉ tiêu</th><th>Giá trị</th><th>Ghi chú</th></tr></thead><tbody>`;
        kpis.forEach((k) => {
          html += `<tr><td><b>${escHtml(k.label)}</b></td><td class="num">${escHtml(k.value)}</td><td>${escHtml(k.note || '')}</td></tr>`;
        });
        html += `</tbody></table>`;
      } else {
        html += `<div class="kpi-grid">`;
        kpis.forEach((k) => {
          html += `<div class="kpi-box"><div class="kpi-val">${escHtml(k.value)}</div><div class="kpi-lbl">${escHtml(k.label)}</div>${k.note ? `<div class="kpi-note">${escHtml(k.note)}</div>` : ''}</div>`;
        });
        html += `</div>`;
      }
    }

    if (charts.length > 0) {
      html += `<h2>2. Biểu đồ &amp; Đồ thị trực quan</h2><div class="chart-grid">`;
      charts.forEach((c) => {
        html += `<div class="chart-box">${c.title ? `<div class="chart-title">${escHtml(c.title)}</div>` : ''}<img src="${c.dataUrl}" alt="${escHtml(c.title)}" style="max-width:100%;height:auto;" /></div>`;
      });
      html += `</div>`;
    }

    const startIdx = (kpis.length > 0 ? 1 : 0) + (charts.length > 0 ? 1 : 0) + 1;
    tables.forEach((tbl, idx) => {
      html += `<h2>${startIdx + idx}. ${escHtml(tbl.title || 'Bảng số liệu chi tiết')}</h2>`;
      html += `<table class="data-table"><thead><tr>`;
      (tbl.columns || []).forEach((col) => {
        html += `<th>${escHtml(col)}</th>`;
      });
      html += `</tr></thead><tbody>`;
      const rows = tbl.rows || [];
      if (rows.length === 0) {
        html += `<tr><td colspan="${Math.max(1, (tbl.columns || []).length)}" style="text-align:center;color:#64748b;">Chưa có dữ liệu</td></tr>`;
      } else {
        rows.forEach((r) => {
          html += `<tr>`;
          r.forEach((cell) => {
            html += `<td>${escHtml(cell)}</td>`;
          });
          html += `</tr>`;
        });
      }
      html += `</tbody></table>`;
    });

    return html;
  }

  function exportExcel(payload) {
    const title = payload.title || 'Báo cáo Dashboard LECO-LINK';
    const subtitle = payload.subtitle || 'Hệ sinh thái Du lịch & OCOP TP.HCM';
    const nowStr = formatNowVi();

    const docHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8" />
<style>
  body { font-family: 'Archivo', Arial, sans-serif; color: #1c0b0a; }
  h1 { color: #922724; font-size: 18pt; margin: 0 0 4px 0; }
  .meta { color: #634948; font-size: 10pt; margin-bottom: 14px; }
  h2 { color: #922724; font-size: 12pt; margin: 18px 0 8px 0; }
  table.data-table { border-collapse: collapse; width: 100%; margin-bottom: 16px; }
  table.data-table th { background-color: #922724; color: #ffffff; font-weight: bold; border: 1px solid #d1b6b5; padding: 8px 10px; text-align: left; }
  table.data-table td { border: 1px solid #d1b6b5; padding: 6px 10px; vertical-align: middle; }
  table.data-table tr:nth-child(even) td { background-color: #fcf7f7; }
  .num { font-weight: bold; text-align: right; }
</style>
</head>
<body>
  <h1>${escHtml(title)}</h1>
  <div class="meta">${escHtml(subtitle)} &nbsp;|&nbsp; Ngày xuất: ${escHtml(nowStr)} &nbsp;|&nbsp; Người xuất: ${escHtml(payload.author || 'Quản trị viên')}</div>
  ${buildSectionsHtml(payload, { isExcel: true })}
</body>
</html>`;

    const blob = new Blob(['\ufeff' + docHtml], { type: 'application/vnd.ms-excel;charset=utf-8' });
    triggerDownload(blob, `${slugFile(payload.filename || title)}-${stampSlug()}.xls`);
    notifyExport('Đã xuất file Excel (.xls) báo cáo Dashboard!', 'success');
  }

  function exportWord(payload) {
    const title = payload.title || 'Báo cáo Dashboard LECO-LINK';
    const subtitle = payload.subtitle || 'Hệ sinh thái Du lịch & OCOP TP.HCM';
    const nowStr = formatNowVi();

    const docHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: A4; margin: 1.8cm; }
  body { font-family: 'Archivo', Arial, sans-serif; color: #1c0b0a; font-size: 10.5pt; line-height: 1.5; }
  .header { border-bottom: 3px solid #922724; padding-bottom: 10px; margin-bottom: 16px; }
  .brand { font-size: 9pt; font-weight: bold; color: #922724; letter-spacing: 1px; text-transform: uppercase; }
  h1 { font-size: 17pt; color: #1c0b0a; margin: 4px 0; }
  .meta { font-size: 9.5pt; color: #634948; }
  h2 { font-size: 12.5pt; color: #922724; margin: 18px 0 8px 0; border-left: 4px solid #922724; padding-left: 8px; }
  .kpi-grid { width: 100%; margin-bottom: 12px; }
  .kpi-box { display: inline-block; width: 22%; border: 1px solid #e6d3d2; background: #fcf7f7; border-radius: 8px; padding: 10px; margin: 0 1% 8px 0; vertical-align: top; }
  .kpi-val { font-size: 15pt; font-weight: bold; color: #922724; }
  .kpi-lbl { font-size: 9pt; font-weight: bold; color: #1c0b0a; }
  .kpi-note { font-size: 8pt; color: #634948; margin-top: 2px; }
  .chart-box { border: 1px solid #e6d3d2; border-radius: 8px; padding: 10px; margin-bottom: 12px; text-align: center; page-break-inside: avoid; }
  .chart-title { font-weight: bold; font-size: 10pt; margin-bottom: 6px; color: #1c0b0a; text-align: left; }
  table.data-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 9.5pt; }
  table.data-table th { background: #922724; color: #ffffff; padding: 7px 8px; border: 1px solid #c9a7a6; text-align: left; }
  table.data-table td { padding: 6px 8px; border: 1px solid #e2d4d4; }
  table.data-table tr:nth-child(even) td { background: #fcf7f7; }
  .footer { margin-top: 20px; border-top: 1px solid #e2d4d4; padding-top: 8px; font-size: 8.5pt; color: #634948; text-align: right; }
</style>
</head>
<body>
  <div class="header">
    <div class="brand">LECO-LINK TP.HCM - HỆ SINH THÁI DU LỊCH &amp; OCOP</div>
    <h1>${escHtml(title)}</h1>
    <div class="meta">${escHtml(subtitle)} • Xuất lúc: ${escHtml(nowStr)} • Người lập: ${escHtml(payload.author || 'Quản trị viên')}</div>
  </div>
  ${buildSectionsHtml(payload, { isExcel: false })}
  <div class="footer">Báo cáo được xuất tự động từ Hệ thống Quản trị LECO-LINK TP.HCM</div>
</body>
</html>`;

    const blob = new Blob(['\ufeff' + docHtml], { type: 'application/msword;charset=utf-8' });
    triggerDownload(blob, `${slugFile(payload.filename || title)}-${stampSlug()}.doc`);
    notifyExport('Đã xuất file Word (.doc) kèm biểu đồ & số liệu!', 'success');
  }

  function exportPdf(payload) {
    const title = payload.title || 'Báo cáo Dashboard LECO-LINK';
    const subtitle = payload.subtitle || 'Hệ sinh thái Du lịch & OCOP TP.HCM';
    const nowStr = formatNowVi();

    const printWin = window.open('', '_blank', 'width=1024,height=760');
    if (!printWin) {
      notifyExport('Trình duyệt đang chặn cửa sổ in PDF. Vui lòng cho phép pop-up rồi bấm lại!', 'error');
      return;
    }

    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; font-family: 'Archivo', Arial, sans-serif; }
    body { margin: 0; padding: 20px; color: #1c0b0a; background: #ffffff; font-size: 13px; line-height: 1.5; }
    .print-toolbar { display: flex; justify-content: space-between; align-items: center; background: #fcf7f7; border: 1px solid #e6d3d2; padding: 10px 16px; border-radius: 12px; margin-bottom: 18px; }
    .print-btn { background: #922724; color: #fff; border: none; padding: 8px 18px; border-radius: 999px; font-weight: 700; cursor: pointer; font-size: 13px; }
    .header { border-bottom: 3px solid #922724; padding-bottom: 12px; margin-bottom: 18px; }
    .brand { font-size: 11px; font-weight: 800; color: #922724; letter-spacing: 1px; text-transform: uppercase; }
    h1 { font-size: 21px; margin: 4px 0; color: #1c0b0a; font-weight: 800; }
    .meta { font-size: 12px; color: #634948; }
    h2 { font-size: 15px; color: #922724; margin: 20px 0 10px; border-left: 4px solid #922724; padding-left: 10px; font-weight: 700; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
    .kpi-box { border: 1px solid #e6d3d2; background: #fcf7f7; border-radius: 10px; padding: 12px; }
    .kpi-val { font-size: 20px; font-weight: 800; color: #922724; }
    .kpi-lbl { font-size: 11.5px; font-weight: 700; color: #1c0b0a; margin-top: 2px; }
    .kpi-note { font-size: 10.5px; color: #634948; margin-top: 2px; }
    .chart-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 16px; }
    .chart-box { border: 1px solid #e6d3d2; border-radius: 10px; padding: 12px; break-inside: avoid; background: #fff; }
    .chart-title { font-size: 12.5px; font-weight: 700; margin-bottom: 8px; color: #1c0b0a; }
    table.data-table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 12px; }
    table.data-table th { background: #922724; color: #ffffff; padding: 8px 10px; text-align: left; font-weight: 700; }
    table.data-table td { padding: 7px 10px; border-bottom: 1px solid #ebdfdf; }
    table.data-table tr:nth-child(even) td { background: #fcf7f7; }
    .footer { margin-top: 22px; border-top: 1px solid #e6d3d2; padding-top: 10px; font-size: 11px; color: #634948; display: flex; justify-content: space-between; }
    @media print {
      body { padding: 0; }
      .print-toolbar { display: none !important; }
      table.data-table th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .kpi-box { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span><strong>Xem trước Báo cáo PDF</strong> — Chọn "Lưu dưới dạng PDF / Save as PDF" trong hộp thoại in.</span>
    <button class="print-btn" onclick="window.print()">In / Lưu PDF ngay</button>
  </div>
  <div class="header">
    <div class="brand">LECO-LINK TP.HCM — HỆ SINH THÁI DU LỊCH &amp; OCOP</div>
    <h1>${escHtml(title)}</h1>
    <div class="meta">${escHtml(subtitle)} • Ngày xuất: ${escHtml(nowStr)} • Người xuất: ${escHtml(payload.author || 'Quản trị viên')}</div>
  </div>
  ${buildSectionsHtml(payload, { isExcel: false })}
  <div class="footer">
    <span>LECO-LINK TP.HCM Admin Analytics</span>
    <span>Xuất ngày ${escHtml(nowStr)}</span>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 450);
    });
  </script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    notifyExport('Đã mở bản xem trước PDF — chọn Lưu dưới dạng PDF để tải về!', 'success');
  }

  window.LecoDashboardExport = {
    exportExcel,
    exportWord,
    exportPdf
  };
})();
