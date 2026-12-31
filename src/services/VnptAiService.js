const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config/env');
const db = require('../core/database');

function buildVnptHeaders({ token, tokenId, tokenKey } = {}) {
  const ai = config.vnptAi || {};
  const headers = { 'Content-Type': 'application/json' };
  const auth = token || ai.accessToken;
  if (auth) {
    headers.Authorization = auth.startsWith('Bearer ') ? auth : `Bearer ${auth}`;
  }
  const tid = tokenId || ai.tokenId;
  const tkey = tokenKey || ai.tokenKey;
  if (tid) headers['Token-id'] = tid;
  if (tkey) headers['Token-key'] = tkey;
  return headers;
}

async function safeFetchJson(url, options, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: controller.signal });
    const text = await resp.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { ok: resp.ok, status: resp.status, data: json };
  } finally {
    clearTimeout(timer);
  }
}

function getIntegrationStatus() {
  const ai = config.vnptAi || {};
  const hasToken = Boolean(ai.accessToken);
  const item = (configured, tokenIdReady, envVars, purpose, step) => ({
    status: configured ? 'live' : (tokenIdReady ? 'needs_access_token_or_url' : 'ready_for_key'),
    configured: Boolean(configured),
    token_id_loaded: Boolean(tokenIdReady),
    access_token_loaded: hasToken,
    env_vars: envVars,
    purpose,
    step
  });
  return {
    ekyc: item(ai.ekyc?.url && ai.ekyc?.token && ai.ekyc?.tokenId && ai.ekyc?.tokenKey, ai.ekyc?.tokenId && ai.ekyc?.tokenKey, ['VNPT_AI_ACCESS_TOKEN', 'VNPT_EKYC_TOKEN_ID', 'VNPT_EKYC_TOKEN_KEY', 'VNPT_EKYC_URL'], 'Định danh chủ thể (OCR CCCD, Liveness, Face Match)', 'Bước 1'),
    smartReader: item(ai.smartReader?.url && ai.smartReader?.token && ai.smartReader?.tokenId && ai.smartReader?.tokenKey, ai.smartReader?.tokenId && ai.smartReader?.tokenKey, ['VNPT_AI_ACCESS_TOKEN', 'VNPT_SMARTREADER_TOKEN_ID', 'VNPT_SMARTREADER_TOKEN_KEY', 'VNPT_SMARTREADER_URL'], 'OCR Giấy phép kinh doanh, Giấy chứng nhận OCOP, nhãn sản phẩm', 'Bước 2'),
    smartVoiceTts: item(ai.smartVoice?.ttsUrl && ai.smartVoice?.token && ai.smartVoice?.ttsTokenId && ai.smartVoice?.ttsTokenKey, ai.smartVoice?.ttsTokenId && ai.smartVoice?.ttsTokenKey, ['VNPT_AI_ACCESS_TOKEN', 'VNPT_SMARTVOICE_TTS_TOKEN_ID', 'VNPT_SMARTVOICE_TTS_TOKEN_KEY', 'VNPT_SMARTVOICE_TTS_URL'], 'Đọc câu hỏi & đọc lại xác nhận bằng giọng nói VNPT (TTS)', 'Bước 2'),
    smartVoiceStt: item(ai.smartVoice?.sttUrl && ai.smartVoice?.token && ai.smartVoice?.sttTokenId && ai.smartVoice?.sttTokenKey, ai.smartVoice?.sttTokenId && ai.smartVoice?.sttTokenKey, ['VNPT_AI_ACCESS_TOKEN', 'VNPT_SMARTVOICE_STT_TOKEN_ID', 'VNPT_SMARTVOICE_STT_TOKEN_KEY', 'VNPT_SMARTVOICE_STT_URL'], 'Nhận diện giọng nói tiếng Việt điền hồ sơ (STT)', 'Bước 2'),
    smartBot: item(ai.smartBot?.url && ai.smartBot?.botId && ai.smartBot?.token && ai.smartBot?.tokenId && ai.smartBot?.tokenKey, ai.smartBot?.tokenId && ai.smartBot?.tokenKey, ['VNPT_AI_ACCESS_TOKEN', 'VNPT_SMARTBOT_BOT_ID', 'VNPT_SMARTBOT_TOKEN_ID', 'VNPT_SMARTBOT_TOKEN_KEY', 'VNPT_SMARTBOT_URL'], 'Chatbot hỗ trợ 24/7 hỏi đáp quy định OCOP có trích nguồn', 'Tư vấn & RAG'),
    vnSocial: item(ai.vnSocial?.url && ai.vnSocial?.token, hasToken, ['VNPT_AI_ACCESS_TOKEN', 'VNPT_VNSOCIAL_URL'], 'Tín hiệu sớm từ mạng xã hội phục vụ hậu kiểm (chỉ tham khảo)', 'Bước 5'),
    llm: item(ai.llm?.url && ai.llm?.apiKey, false, ['VNPT_LLM_URL', 'VNPT_LLM_API_KEY', 'VNPT_LLM_MODEL'], 'Chuẩn hóa JSON, giải thích cảnh báo rủi ro', 'Bước 3 & 5'),
    ruleEngine: {
      status: 'live',
      configured: true,
      env_vars: [],
      purpose: 'Đối chiếu quy tắc OCOP (36 tháng, hạng sao), chấm điểm rủi ro 0–100 & băm SHA-256 hồ sơ',
      step: 'Bước 3 & 4 (Chạy nội bộ)'
    }
  };
}

// ─── 1. VNPT SmartBot + RAG (with rich live-DB Vietnamese OCOP fallback) ───
async function smartBotChat({ message, sessionId, pageContext }) {
  const cleanMsg = String(message || '').trim();
  const ai = config.vnptAi || {};

  // Try live VNPT SmartBot API when configured
  if (ai.smartBot?.url && ai.smartBot?.token && ai.smartBot?.botId) {
    try {
      const result = await safeFetchJson(ai.smartBot.url, {
        method: 'POST',
        headers: buildVnptHeaders({
          token: ai.smartBot.token,
          tokenId: ai.smartBot.tokenId,
          tokenKey: ai.smartBot.tokenKey
        }),
        body: JSON.stringify({
          bot_id: ai.smartBot.botId,
          sender_id: sessionId || 'leco-visitor',
          text: cleanMsg,
          input_channel: 'livechat',
          session_id: sessionId || 'leco-visitor',
          metadata: { source: 'LECO-LINK', page: pageContext || '/' }
        })
      });
      if (result.ok && result.data) {
        const replyText =
          result.data?.object?.sb?.card_data?.[0]?.text ||
          result.data?.answer ||
          result.data?.reply ||
          result.data?.text ||
          '';
        if (replyText) {
          return {
            mode: 'live',
            provider: 'VNPT SmartBot',
            reply: replyText,
            citations: result.data?.citations || ['VNPT SmartBot Knowledge Base'],
            suggestedActions: []
          };
        }
      }
    } catch (_) {
      // Gracefully fall back to local knowledge engine
    }
  }

  // Try LLM API fallback if configured
  if (ai.llm?.url && ai.llm?.apiKey) {
    try {
      const ocopSample = db.all('SELECT name, origin, stars, price, unit FROM ocop_products WHERE is_active = 1 LIMIT 8');
      const sysPrompt = `Bạn là Trợ lý AI LECO-LINK TP.HCM (tích hợp VNPT SmartBot + RAG).
Nguyên tắc bắt buộc:
- Trả lời ngắn gọn, dễ hiểu bằng tiếng Việt, phù hợp hộ kinh doanh, hợp tác xã và du khách.
- Chỉ dựa trên quy định OCOP (Quyết định 26/2026/QĐ-TTg, giấy chứng nhận OCOP có hiệu lực 36 tháng) và dữ liệu thực tế của LECO-LINK: ${JSON.stringify(ocopSample)}.
- Nhấn mạnh: AI chỉ hỗ trợ hướng dẫn và đối chiếu, cán bộ địa phương luôn là người ra quyết định duyệt hồ sơ.
- Nếu thiếu căn cứ quy định cụ thể, hướng dẫn người dùng liên hệ cán bộ xã/phường qua Hộp Hỗ trợ 24/7.`;
      const llmRes = await safeFetchJson(ai.llm.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ai.llm.apiKey}`
        },
        body: JSON.stringify({
          model: ai.llm.model || 'vnpt-llm',
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: cleanMsg }
          ],
          temperature: 0.3
        })
      });
      const content = llmRes.data?.choices?.[0]?.message?.content;
      if (llmRes.ok && content) {
        return {
          mode: 'live',
          provider: `LLM (${ai.llm.model})`,
          reply: content.trim(),
          citations: ['Quyết định 26/2026/QĐ-TTg', 'Danh mục OCOP LECO-LINK TP.HCM'],
          suggestedActions: []
        };
      }
    } catch (_) { /* fall through */ }
  }

  // Deterministic Local RAG Knowledge Engine (always online before keys are plugged in)
  const q = cleanMsg.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (/(voice|giong noi|doc|mic|dien ho so|tu dien)/.test(q)) {
    return {
      mode: 'fallback',
      provider: 'LECO-LINK AI (VNPT SmartVoice LIVE)',
      reply: 'Bạn chỉ cần bấm nút **AI Voice điền hồ sơ** ngay phía trên nút Chatbot ở góc dưới bên phải trang Đăng ký kinh doanh! Trợ lý sẽ hỏi từng mục (Họ tên, Ngày sinh, CCCD, SĐT...), bạn đọc xong hệ thống **tự điền vào ô và đọc lại ngay để xác nhận** ("Đúng" sang mục tiếp, "Sai" đọc lại). Sau cùng hệ thống tô viền xanh toàn bộ và nhắc bạn kiểm tra xác nhận lần cuối.',
      citations: ['Quy trình nhập hồ sơ giọng nói VNPT SmartVoice — Đề xuất LECO-LINK Mục 4.3'],
      suggestedActions: [{ label: 'Bật AI Voice ngay', action: 'start_voice' }]
    };
  }

  if (/(36 thang|het han|hieu luc|quy dinh|26\/2026|tieu chi|phap ly|khieu nai|xu phat)/.test(q)) {
    return {
      mode: 'fallback',
      provider: 'LECO-LINK RAG Nội bộ (Sẵn sàng gắn VNPT SmartBot)',
      reply: 'Theo **Quyết định 26/2026/QĐ-TTg**, giấy chứng nhận sản phẩm OCOP có thời hạn hiệu lực **36 tháng** kể từ ngày công nhận. Khi quá hạn hoặc hạng sao hiển thị không khớp quyết định công nhận, hệ thống sẽ đánh dấu cảnh báo **Rủi ro Cao** để cán bộ xã/phường kiểm tra.\n\n*Lưu ý:* AI chỉ hỗ trợ đối chiếu & cảnh báo, **không tự động duyệt hay thu hồi**; quyết định cuối cùng luôn thuộc về cán bộ địa phương.',
      citations: ['Quyết định 26/2026/QĐ-TTg về Chương trình OCOP', 'Bộ tiêu chí kiểm soát rủi ro LECO-LINK (Mục 4.3)'],
      suggestedActions: [{ label: 'Mở trang đăng ký gian hàng', href: '/dang-nhap?tab=register' }]
    };
  }

  if (/(ho so|giay to|dang ky|mo gian hang|chu ban hang|gpkd|giay phep|chung nhan ocop)/.test(q)) {
    return {
      mode: 'fallback',
      provider: 'LECO-LINK RAG Nội bộ (Sẵn sàng gắn VNPT SmartBot)',
      reply: 'Để mở gian hàng OCOP trên LECO-LINK, chủ thể cần chuẩn bị **2 bước**:\n1. **Tạo tài khoản Chủ Bán Hàng** (Họ tên, Email, Số điện thoại & địa phương kinh doanh).\n2. **Nộp hồ sơ Bước 2** gồm: Thông tin CCCD chủ hộ, địa chỉ cơ sở, **Ảnh Giấy phép kinh doanh (GPKD/HTX/HKD)**, **Ảnh Giấy chứng nhận sản phẩm OCOP** và tối đa 3 ảnh cơ sở/sản phẩm mẫu.\n\nSau khi nộp, bạn có thể dùng nút **Quét AI OCR** (VNPT SmartReader) hoặc **Voice AI** để điền nhanh, sau đó Admin địa phương sẽ thẩm định.',
      citations: ['Quy trình 5 bước LECO-LINK: eKYC → SmartReader/SmartVoice → Đối chiếu → Duyệt người thật'],
      suggestedActions: [
        { label: 'Đăng ký Chủ Bán Hàng', href: '/dang-nhap?tab=register' },
        { label: 'Điền bằng Voice AI', action: 'start_voice' }
      ]
    };
  }

  if (/(ocop|san pham|dac san|gia|mua|gio hang|mat ong|ca phe|yen sao|mat dua|ho tieu|banh trang|mai vang)/.test(q)) {
    const products = db.all('SELECT id, name, origin, stars, price, unit FROM ocop_products WHERE is_active = 1 ORDER BY stars DESC LIMIT 5');
    const matched = products.filter((p) => {
      const pn = (p.name + ' ' + p.origin).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return q.split(/\s+/).some((w) => w.length >= 3 && pn.includes(w));
    });
    const list = matched.length ? matched : products;
    const fmt = (n) => new Intl.NumberFormat('vi-VN').format(Number(n) || 0) + 'đ';
    const lines = list.map((p) => `• **${p.name}** (${p.stars}★ — ${p.origin}): **${fmt(p.price)}** / ${p.unit || 'Sản phẩm'}`).join('\n');
    return {
      mode: 'fallback',
      provider: 'LECO-LINK Danh mục OCOP trực tiếp',
      reply: `Các sản phẩm OCOP tiêu biểu tại TP.HCM hiện đang mở bán trên LECO-LINK:\n${lines}\n\nBạn đăng nhập tài khoản để **Thêm vào giỏ hàng** và đặt giao tận nơi (miễn phí vận chuyển cho đơn từ 500.000đ).`,
      citations: ['Cơ sở dữ liệu sản phẩm OCOP TP.HCM — LECO-LINK'],
      suggestedActions: [{ label: 'Xem toàn bộ Sản phẩm OCOP', href: '/ocop' }]
    };
  }

  if (/(dia phuong|can gio|cu chi|ben thanh|quan 1|khanh hoi|quan 4|thu duc|lich trinh|du lich|hanh trinh)/.test(q)) {
    const locs = db.all('SELECT id, name, area FROM localities WHERE is_active = 1 ORDER BY sort_order ASC LIMIT 6');
    const locList = locs.map((l) => `• **${l.name}** (${l.area})`).join('\n');
    return {
      mode: 'fallback',
      provider: 'LECO-LINK Hệ sinh thái Địa phương',
      reply: `LECO-LINK kết nối các cụm du lịch bản địa & đặc sản OCOP tiêu biểu của TP.HCM:\n${locList}\n\nBạn có thể tạo **Hành trình AI cá nhân hóa** theo ngân sách và số ngày, hoặc ghé từng Microsite địa phương để check-in hộ chiếu QR!`,
      citations: ['Danh sách Địa phương trọng điểm — LECO-LINK TP.HCM'],
      suggestedActions: [
        { label: 'Thiết kế Hành trình AI', href: '/hanh-trinh' },
        { label: 'Khám phá Địa phương', href: '/dia-phuong' }
      ]
    };
  }

  if (/(api|vnpt|tich hop|ekyc|smartreader|vnsocial|llm)/.test(q)) {
    const status = getIntegrationStatus();
    const liveCount = Object.values(status).filter((s) => s.configured).length;
    return {
      mode: 'fallback',
      provider: 'LECO-LINK AI Gateway',
      reply: `Hệ thống đã tích hợp sẵn **7 mô-đun theo Đề xuất VNPT AI Hackathon**: VNPT eKYC, VNPT SmartReader (OCR), VNPT SmartVoice (STT/TTS), VNPT SmartBot (RAG), VNPT vnSocial, VNPT LLM và Rule Engine chấm rủi ro nội bộ (${liveCount}/7 đang hoạt động LIVE). Chỉ cần dán API key vào file \`.env\` là chuyển sang chế độ LIVE ngay lập tức.`,
      citations: ['Kiến trúc AI plug-and-play — src/services/VnptAiService.js'],
      suggestedActions: []
    };
  }

  return {
    mode: 'fallback',
    provider: 'LECO-LINK AI SmartBot',
    reply: 'Xin chào! Tôi là **Trợ lý AI LECO-LINK** (tích hợp sẵn cổng VNPT SmartBot + SmartVoice). Tôi có thể giúp bạn:\n• Tra cứu **quy định OCOP 36 tháng** & giấy tờ cần chuẩn bị\n• Tìm **sản phẩm OCOP 4–5 sao** & giá bán tại TP.HCM\n• Bật **Voice AI** để hỏi từng trường và tự điền hồ sơ giúp bạn\n\nNếu cần cán bộ địa phương thẩm định trực tiếp, bạn có thể bấm nút **Hỗ trợ 24/7** ngay bên dưới.',
    citations: ['LECO-LINK TP.HCM Knowledge Hub'],
    suggestedActions: [
      { label: 'Bật Voice AI điền hồ sơ', action: 'start_voice' },
      { label: 'Hồ sơ mở gian hàng cần gì?', prompt: 'Hồ sơ đăng ký gian hàng OCOP cần những giấy tờ gì?' }
    ]
  };
}

// ─── 2. VNPT SmartVoice (TTS & STT proxies with in-memory TTS cache) ───
const ttsCache = new Map();
const TTS_CACHE_MAX = 100;

async function fetchAudioWithRetry(audioUrl, maxAttempts = 12, delayMs = 300) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const r = await fetch(audioUrl);
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.byteLength > 1000) {
          return { audioBase64: buf.toString('base64'), mimeType: r.headers.get('content-type') || 'audio/wav' };
        }
      }
    } catch (_) { /* retry */ }
    await new Promise((res) => setTimeout(res, delayMs));
  }
  return null;
}

async function smartVoiceTts({ text, voice }) {
  const ai = config.vnptAi || {};
  const cleanText = String(text || '').trim().slice(0, 1000);
  const chosenVoice = voice || ai.smartVoice?.voice || 'female_south';
  const cacheKey = `${chosenVoice}::${cleanText}`;

  if (ttsCache.has(cacheKey)) {
    const cached = ttsCache.get(cacheKey);
    return { mode: 'live', provider: 'VNPT SmartVoice TTS (Cached)', cached: true, ...cached };
  }

  if (ai.smartVoice?.ttsUrl && ai.smartVoice?.token && ai.smartVoice?.ttsTokenId && ai.smartVoice?.ttsTokenKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      let resp;
      try {
        resp = await fetch(ai.smartVoice.ttsUrl, {
          method: 'POST',
          headers: buildVnptHeaders({
            token: ai.smartVoice.token,
            tokenId: ai.smartVoice.ttsTokenId,
            tokenKey: ai.smartVoice.ttsTokenKey
          }),
          body: JSON.stringify({
            text: cleanText,
            voice: chosenVoice,
            speed: 0,
            text_split: false,
            audio_format: 'wav'
          }),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }
      if (resp.ok) {
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('audio')) {
          const buf = Buffer.from(await resp.arrayBuffer());
          const entry = { audioBase64: buf.toString('base64'), mimeType: ct };
          if (ttsCache.size >= TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value);
          ttsCache.set(cacheKey, entry);
          return { mode: 'live', provider: 'VNPT SmartVoice TTS', ...entry };
        }
        const data = await resp.json();
        const audioUrl = data?.object?.playlist?.[0]?.audio_link || data?.audio_url || data?.url || '';
        if (audioUrl) {
          const audio = await fetchAudioWithRetry(audioUrl, 12, 300);
          if (audio) {
            const entry = { audioBase64: audio.audioBase64, mimeType: audio.mimeType, audioUrl };
            if (ttsCache.size >= TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value);
            ttsCache.set(cacheKey, entry);
            return { mode: 'live', provider: 'VNPT SmartVoice TTS', ...entry };
          }
          return { mode: 'live', provider: 'VNPT SmartVoice TTS', audioUrl };
        }
      }
    } catch (_) { /* fall back to browser TTS */ }
  }
  return {
    mode: 'browser_tts',
    provider: 'Web Speech API vi-VN (Chờ gắn VNPT_AI_ACCESS_TOKEN)',
    text: cleanText
  };
}

async function smartVoiceStt({ audioBase64, mimeType }) {
  const ai = config.vnptAi || {};
  if (ai.smartVoice?.sttUrl && ai.smartVoice?.token && ai.smartVoice?.sttTokenId && ai.smartVoice?.sttTokenKey && audioBase64) {
    const cleanB64 = String(audioBase64).replace(/^data:[^;]+;base64,/, '');
    const audioBuf = Buffer.from(cleanB64, 'base64');
    const ct = mimeType || 'audio/wav';
    const ext = ct.includes('mp3') || ct.includes('mpeg') ? 'mp3' : (ct.includes('webm') ? 'webm' : 'wav');

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const fd = new FormData();
        fd.append('audioFile', new Blob([audioBuf], { type: ct }), `speech.${ext}`);
        fd.append('clientSession', `leco-link-${Date.now()}-${attempt}`);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 16000);
        let resp;
        try {
          resp = await fetch(ai.smartVoice.sttUrl, {
            method: 'POST',
            headers: {
              Authorization: ai.smartVoice.token.startsWith('Bearer ') ? ai.smartVoice.token : `Bearer ${ai.smartVoice.token}`,
              'Token-id': ai.smartVoice.sttTokenId,
              'Token-key': ai.smartVoice.sttTokenKey
            },
            body: fd,
            signal: controller.signal
          });
        } finally {
          clearTimeout(timer);
        }

        const data = await resp.json().catch(() => null);
        const results = data?.object?.results || [];
        const transcript = results
          .map((r) => r?.alternatives?.[0]?.transcript || '')
          .filter(Boolean)
          .join(' ')
          .trim() || data?.transcript || data?.text || '';

        console.log(`[VNPT STT] attempt=${attempt} status=${resp.status} bytes=${audioBuf.length} msg=${data?.message || 'none'} dur=${data?.object?.audio_duration || 0}s transcript=${JSON.stringify(transcript)}`);

        if (resp.ok && data?.message === 'IDG-00000000') {
          return {
            mode: 'live',
            provider: 'VNPT SmartVoice STT (LIVE)',
            transcript,
            duration: data?.object?.audio_duration || 0
          };
        }
        if (resp.status >= 500 && attempt < 2) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return {
          mode: 'live_error',
          provider: 'VNPT SmartVoice STT',
          transcript: '',
          error: data?.error || data?.message || `HTTP ${resp.status}`
        };
      } catch (err) {
        console.error(`[VNPT STT] attempt=${attempt} error:`, err.message);
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return {
          mode: 'live_error',
          provider: 'VNPT SmartVoice STT',
          transcript: '',
          error: err.name === 'AbortError' ? 'Hết thời gian chờ máy chủ VNPT (timeout)' : err.message
        };
      }
    }
  }
  return {
    mode: 'browser_stt',
    provider: 'Web Speech Recognition vi-VN',
    transcript: ''
  };
}

// ─── 3. VNPT SmartReader OCR (LIVE 2-step: file-service/v1/addFile -> rpa-service/aidigdoc/v1/ocr/scan) ─
async function loadDocumentBuffer(imageUrl, fileName) {
  const clean = String(imageUrl || '').trim();
  if (!clean) return null;
  if (clean.startsWith('/uploads/') || clean.startsWith('/images/')) {
    const abs = path.join(__dirname, '..', '..', 'public', clean.replace(/^\/+/, ''));
    if (fs.existsSync(abs)) {
      const ext = path.extname(abs).toLowerCase().replace('.', '') || 'jpg';
      const mime = ext === 'png' ? 'image/png' : (ext === 'pdf' ? 'application/pdf' : (ext === 'webp' ? 'image/webp' : 'image/jpeg'));
      return { buffer: fs.readFileSync(abs), fileName: fileName || path.basename(abs), ext, mime };
    }
  }
  if (/^https?:\/\//i.test(clean)) {
    const r = await fetch(clean);
    if (r.ok) {
      const buf = Buffer.from(await r.arrayBuffer());
      const ct = (r.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      const ext = ct.includes('png') ? 'png' : (ct.includes('pdf') ? 'pdf' : (ct.includes('webp') ? 'webp' : 'jpg'));
      return { buffer: buf, fileName: fileName || `document.${ext}`, ext, mime: ct };
    }
  }
  return null;
}

function parseOcopTextLines(lines, localityName = '') {
  const cleanLines = (lines || []).map((l) => String(l || '').trim()).filter(Boolean);
  const fullText = cleanLines.join('\n');
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

  const findAfterLabel = (regex, skipLineRegex) => {
    for (let i = 0; i < cleanLines.length; i++) {
      if (skipLineRegex && skipLineRegex.test(cleanLines[i])) continue;
      const m = cleanLines[i].match(regex);
      if (m) {
        const inline = (m[1] || '').trim().replace(/^[:;\-–.\s]+/, '').trim();
        if (inline.length >= 2) return inline;
        if (cleanLines[i + 1] && !(skipLineRegex && skipLineRegex.test(cleanLines[i + 1]))) return cleanLines[i + 1].trim();
      }
    }
    return '';
  };

  let shopName = findAfterLabel(/(?:chủ\s*thể(?:\s*sản\s*xuất|\s*ocop)?|đơn\s*vị(?:\s*sản\s*xuất)?|cơ\s*sở(?:\s*sản\s*xuất)?|tên\s*(?:doanh\s*nghiệp|hộ\s*kinh\s*doanh|hợp\s*tác\s*xã|gian\s*hàng))\s*[:\-–]?\s*(.*)$/i);
  if (!shopName) {
    const orgLine = cleanLines.find((l) => /^(hợp\s*tác\s*xã|htx|công\s*ty|hộ\s*kinh\s*doanh|cơ\s*sở|doanh\s*nghiệp)/i.test(l));
    if (orgLine) shopName = orgLine;
  }

  let productName = findAfterLabel(/tên\s*sản\s*phẩm\s*[:\-–]?\s*(.*)$/i)
    || findAfterLabel(/sản\s*phẩm\s*[:\-–]\s*(.*)$/i, /giấy\s*chứng\s*nhận/i);
  if (!shopName && productName) shopName = `Cơ sở OCOP ${productName}`;

  let shopAddress = findAfterLabel(/(?:địa\s*chỉ(?:\s*trụ\s*sở|\s*cơ\s*sở|\s*sản\s*xuất)?|trụ\s*sở)\s*[:\-–]?\s*(.*)$/i);
  if (!shopAddress) {
    const addrLine = cleanLines.find((l) => /(phường|xã|quận|huyện|tp\.?\s*hcm|thành\s*phố\s*hồ\s*chí\s*minh|đường|ấp)/i.test(l) && !/ủy\s*ban\s*nhân\s*dân/i.test(l));
    if (addrLine) shopAddress = addrLine;
  }

  let decisionNo = '';
  const decMatch = fullText.match(/(?:số\s*(?:quyết\s*định|qđ|chứng\s*nhận)?|quyết\s*định\s*số)\s*[:\-–]?\s*([0-9A-Za-zÀ-ỹ/\-_.]{3,40})/i)
    || fullText.match(/\b(\d{1,6}\/[A-ZĐ]{2,6}(?:-[A-ZĐ0-9]{2,10})?)\b/i);
  if (decMatch) decisionNo = decMatch[1].trim();

  let stars = 0;
  const starMatch = fullText.match(/([345])\s*(?:sao|★|\*)/i)
    || fullText.match(/hạng\s*(?:sản\s*phẩm)?\s*[:\-–]?\s*([345])\b/i);
  if (starMatch) stars = parseInt(starMatch[1], 10);

  // Parse both numeric dates (dd/mm/yyyy) AND Vietnamese written dates ("ngày 10 tháng 8 năm 2021" or OCR-split "ày 10 tháng 8\nn 2021")
  const flatText = cleanLines.join(' ');
  const numericDates = fullText.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/g) || [];
  let issueDate = numericDates[0] || '';
  let expiryDate = numericDates[1] || '';
  let issueDateObj = null;

  if (!issueDate) {
    const vnDate = flatText.match(/(?:ng[àa]y|[àa]y)\s*(\d{1,2})\s*th[áa]ng\s*(\d{1,2})\s*(?:n[ăa]m|n)?\s*(\d{4})/i);
    if (vnDate) {
      const dd = String(vnDate[1]).padStart(2, '0');
      const mm = String(vnDate[2]).padStart(2, '0');
      const yyyy = vnDate[3];
      issueDate = `${dd}/${mm}/${yyyy}`;
      issueDateObj = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    } else {
      const yrMatch = flatText.match(/ocop\s*n[ăa]m\s*(20\d{2})/i) || flatText.match(/n[ăa]m\s*(20\d{2})/i);
      if (yrMatch) {
        issueDate = `Năm ${yrMatch[1]}`;
        issueDateObj = new Date(Number(yrMatch[1]), 11, 31);
      }
    }
  } else {
    const p = issueDate.split(/[/-]/).map(Number);
    if (p.length === 3) issueDateObj = new Date(p[2], p[1] - 1, p[0]);
  }

  let isExpired36m = false;
  if (issueDateObj && !Number.isNaN(issueDateObj.getTime())) {
    const exp = new Date(issueDateObj);
    exp.setMonth(exp.getMonth() + 36);
    if (!expiryDate && /^\d{2}\/\d{2}\/\d{4}$/.test(issueDate)) {
      expiryDate = `${String(exp.getDate()).padStart(2, '0')}/${String(exp.getMonth() + 1).padStart(2, '0')}/${exp.getFullYear()}`;
    } else if (!expiryDate && /^Năm \d{4}$/.test(issueDate)) {
      expiryDate = `Năm ${exp.getFullYear()}`;
    }
    isExpired36m = exp < new Date();
  }

  const nFull = norm(fullText);
  let category = 'Đặc sản OCOP & Quà tặng';
  if (/(thu cong|my nghe|son mai|gom|may tre|lang nghe)/.test(nFull)) {
    category = 'Thủ công mỹ nghệ & Làng nghề';
  } else if (/(ca phe|tra|am thuc|banh|nuoc uong)/.test(nFull)) {
    category = 'Ẩm thực & Cà phê địa phương';
  } else if (/(gao|nep|rau|vietgap|nong san|trai cay|thuc pham|mat ong|yen sao|tieu|kho ca|nuoc mam|hat|dua)/.test(nFull)) {
    category = 'Nông sản sạch / Thực phẩm';
  } else if (/(du lich|workshop|trai nghiem|sinh thai)/.test(nFull)) {
    category = 'Workshop & Trải nghiệm du lịch';
  }

  const descParts = [];
  if (productName) descParts.push(`Sản phẩm chứng nhận OCOP: ${productName}`);
  if (stars) descParts.push(`Xếp hạng đạt chuẩn: OCOP ${stars} sao`);
  if (decisionNo) descParts.push(`Số Quyết định công nhận: ${decisionNo}`);
  if (issueDate) {
    descParts.push(`Ngày cấp: ${issueDate}${expiryDate ? ` — Hiệu lực 36 tháng đến ${expiryDate}` : ' (Hiệu lực 36 tháng theo QĐ 26/2026/QĐ-TTg)'}`);
  }
  const cleanLoc = String(localityName || 'TP. Hồ Chí Minh').split(/\s[\u2014-]\s|\u2014/)[0].trim();
  const shopDesc = descParts.length
    ? descParts.join('. ') + '.'
    : (fullText.slice(0, 320) || `Sản phẩm OCOP tại ${cleanLoc}.`);

  return {
    shop_name: shopName || `Cơ sở OCOP ${cleanLoc}`,
    shop_category: category,
    shop_address: shopAddress || `${cleanLoc}, TP. Hồ Chí Minh`,
    shop_desc: shopDesc,
    product_name: productName,
    decision_number: decisionNo,
    stars: stars || 4,
    issue_date: issueDate,
    expiry_date: expiryDate,
    is_expired_36m: isExpired36m,
    raw_lines: cleanLines
  };
}

async function smartReaderOcr({ docType, imageUrl, localityName, fileName }) {
  const ai = config.vnptAi || {};

  // 1. LIVE 2-step VNPT SmartReader API (addFile -> aidigdoc/v1/ocr/scan)
  if (ai.smartReader?.url && ai.smartReader?.token && ai.smartReader?.tokenId && ai.smartReader?.tokenKey) {
    try {
      const docFile = await loadDocumentBuffer(imageUrl, fileName);
      if (docFile && docFile.buffer && docFile.buffer.length > 0) {
        const authHeaders = {
          Authorization: ai.smartReader.token.startsWith('Bearer ') ? ai.smartReader.token : `Bearer ${ai.smartReader.token}`,
          'Token-id': ai.smartReader.tokenId,
          'Token-key': ai.smartReader.tokenKey,
          'mac-address': 'EGOV-DIGDOC-WEB-API'
        };

        // Step A: Upload file to VNPT file-service/v1/addFile
        const fd = new FormData();
        fd.append('file', new Blob([docFile.buffer], { type: docFile.mime }), docFile.fileName);
        fd.append('title', 'LECO-LINK OCOP Document');
        fd.append('description', docType || 'ocop_certificate');

        const upResp = await fetch(ai.smartReader.uploadUrl || 'https://api.idg.vnpt.vn/file-service/v1/addFile', {
          method: 'POST',
          headers: authHeaders,
          body: fd
        });
        const upJson = await upResp.json().catch(() => null);
        const fileHash = upJson?.object?.hash;
        const fileType = upJson?.object?.fileType || docFile.ext || 'jpg';

        if (upResp.ok && fileHash) {
          // Step B: Call VNPT SmartReader rpa-service/aidigdoc/v1/ocr/scan
          const scanRes = await safeFetchJson(ai.smartReader.url, {
            method: 'POST',
            headers: { ...authHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              file_hash: fileHash,
              file_type: fileType,
              token: 'leco-link-ocr-2026',
              client_session: 'leco-link-' + Date.now(),
              details: true
            })
          }, 25000);

          if (scanRes.ok && scanRes.data && scanRes.data.object) {
            const phrases = scanRes.data.object.phrases || [];
            const lines = [];
            const scores = [];
            for (const p of phrases) {
              if (Array.isArray(p.cells) && p.cells.length > 0) {
                for (const c of p.cells) {
                  if (c.text && String(c.text).trim()) lines.push(String(c.text).trim());
                  if (typeof c.confidence_score === 'number') scores.push(c.confidence_score);
                }
              } else if (p.text && String(p.text).trim()) {
                lines.push(String(p.text).trim());
                if (typeof p.confidence_score === 'number') scores.push(p.confidence_score);
              }
            }

            const avgConf = scores.length
              ? scores.reduce((a, b) => a + b, 0) / scores.length
              : 0.92;
            const extracted = parseOcopTextLines(lines, localityName);
            const needsReview = avgConf < 0.8 || lines.length === 0;

            return {
              mode: 'live',
              provider: 'VNPT SmartReader API (LIVE)',
              doc_type: docType || 'ocop_certificate',
              file_hash: fileHash,
              confidence: Number(avgConf.toFixed(4)),
              needs_human_review: needsReview,
              extracted,
              note: lines.length === 0
                ? 'VNPT SmartReader đã nhận ảnh nhưng không đọc thấy chữ rõ nét — vui lòng tải ảnh rõ chữ hơn hoặc kiểm tra lại.'
                : (needsReview
                  ? `VNPT SmartReader đọc được ${lines.length} dòng nhưng độ tin cậy dưới 80% — vui lòng kiểm tra lại từng ô Mục 2.`
                  : `VNPT SmartReader đã đọc trực tiếp ${lines.length} dòng văn bản từ ảnh (độ tin cậy ${Math.round(avgConf * 100)}%) và tự động điền Mục 2! Vui lòng rà soát lại trước khi gửi.`)
            };
          }
        }
      }
    } catch (_) { /* fall back gracefully */ }
  }

  // 2. Fallback when SmartReader is not configured or unreachable
  const label = docType === 'ocop_certificate' ? 'Giấy chứng nhận sản phẩm OCOP' : 'Giấy phép kinh doanh';
  const cleanLoc = String(localityName || 'TP. Hồ Chí Minh').split(/\s[\u2014-]\s|\u2014/)[0].trim();
  const cleanFile = String(fileName || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const sampleShopName = cleanFile && cleanFile.length >= 4 && !/^(img|image|screenshot|zalo|photo|media|\d+)/i.test(cleanFile)
    ? `Cơ sở OCOP ${cleanFile}`
    : `HTX Đặc Sản OCOP ${cleanLoc}`;

  const extracted = {
    shop_name: sampleShopName,
    shop_category: 'Đặc sản OCOP & Quà tặng',
    shop_address: `Khu trung tâm ${cleanLoc}, TP. Hồ Chí Minh`,
    shop_desc: `Sản phẩm đạt chứng nhận OCOP 4 sao tại ${cleanLoc} (Số QĐ: 1024/QĐ-UBND, hiệu lực 36 tháng theo Quyết định 26/2026/QĐ-TTg). Nguồn nguyên liệu bản địa, quy trình sản xuất đạt chuẩn an toàn thực phẩm.`,
    product_name: `Đặc sản OCOP ${cleanLoc}`,
    decision_number: '1024/QĐ-UBND',
    stars: 4,
    issue_date: '15/06/2025',
    expiry_date: '15/06/2028',
    document_label: label,
    image_url: imageUrl || ''
  };

  return {
    mode: 'fallback',
    provider: 'VNPT SmartReader (Dự phòng)',
    doc_type: docType || 'ocop_certificate',
    confidence: 0.78,
    needs_human_review: true,
    extracted,
    note: `Không kết nối được VNPT SmartReader nên hệ thống điền mẫu tạm từ ${label} (độ tin cậy 78% < 80% — vui lòng kiểm tra/chỉnh sửa trực tiếp).`
  };
}

// ─── 4. VNPT eKYC (CCCD OCR + Liveness + Face Match) ───
async function ekycVerify({ frontImageUrl, backImageUrl, selfieImageUrl, idCard }) {
  const ai = config.vnptAi || {};
  if (ai.ekyc?.url && ai.ekyc?.token && ai.ekyc?.tokenId && ai.ekyc?.tokenKey) {
    try {
      const res = await safeFetchJson(ai.ekyc.url, {
        method: 'POST',
        headers: buildVnptHeaders({
          token: ai.ekyc.token,
          tokenId: ai.ekyc.tokenId,
          tokenKey: ai.ekyc.tokenKey
        }),
        body: JSON.stringify({ front_image: frontImageUrl, back_image: backImageUrl, selfie_image: selfieImageUrl, id_card: idCard })
      });
      if (res.ok && res.data) {
        return { mode: 'live', provider: 'VNPT eKYC', verified: Boolean(res.data.verified ?? true), raw: res.data };
      }
    } catch (_) { /* fall back */ }
  }
  const formatOk = /^\d{9,12}$/.test(String(idCard || '').trim());
  return {
    mode: 'fallback',
    provider: 'VNPT eKYC (Đã nạp Token ID/Key — Chờ Access Token)',
    verified: false,
    format_valid: formatOk,
    note: formatOk
      ? 'Định dạng số CCCD hợp lệ (9–12 số). Dán VNPT_AI_ACCESS_TOKEN vào .env để bật VNPT eKYC LIVE.'
      : 'Số CCCD chưa đúng 9–12 chữ số. Cần kiểm tra lại hoặc xác thực qua VNPT eKYC.'
  };
}

// ─── 5. VNPT vnSocial (Early-warning trend signals — reference only) ───
async function vnSocialSignals({ keyword }) {
  const ai = config.vnptAi || {};
  const kw = String(keyword || 'OCOP TP.HCM').trim();
  if (ai.vnSocial?.url && ai.vnSocial?.token) {
    try {
      const res = await safeFetchJson(ai.vnSocial.url, {
        method: 'POST',
        headers: buildVnptHeaders({ token: ai.vnSocial.token }),
        body: JSON.stringify({ keyword: kw })
      });
      if (res.ok && res.data) {
        return { mode: 'live', provider: 'VNPT vnSocial', keyword: kw, signals: res.data, advisory_only: true };
      }
    } catch (_) { /* fall back */ }
  }
  return {
    mode: 'fallback',
    provider: 'VNPT vnSocial (Sẵn sàng gắn API Key)',
    keyword: kw,
    advisory_only: true,
    sentiment: { positive: 82, neutral: 14, negative: 4 },
    note: 'Tín hiệu tham khảo phục vụ hậu kiểm sớm (không dùng để tự động xử phạt). Gắn VNPT_VNSOCIAL_URL & VNPT_VNSOCIAL_TOKEN vào .env để nhận dữ liệu mạng xã hội trực tiếp.'
  };
}

// ─── 6. Deterministic Rule Engine + Risk Scoring + SHA-256 Hash (Proposal PDF p.15) ───
function computeDossierHash(dossier) {
  const canonical = JSON.stringify({
    id: dossier.id || '',
    full_name: dossier.full_name || '',
    id_card: dossier.id_card || '',
    shop_name: dossier.shop_name || '',
    shop_address: dossier.shop_address || '',
    business_license_image: dossier.business_license_image || '',
    ocop_certificate_image: dossier.ocop_certificate_image || ''
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function evaluateDossierRisk(dossier = {}) {
  let score = 0;
  const flags = [];
  let forceHigh = false;

  // Check mandatory fields & documents (+15 missing doc)
  if (!dossier.business_license_image) {
    score += 15;
    flags.push('Thiếu ảnh Giấy phép kinh doanh / Chứng nhận HTX-HKD (+15 điểm).');
  }
  if (!dossier.ocop_certificate_image) {
    score += 15;
    flags.push('Chưa tải lên ảnh Giấy chứng nhận sản phẩm OCOP (+15 điểm).');
  }
  if (!dossier.id_card || !/^\d{9,12}$/.test(String(dossier.id_card).trim())) {
    score += 15;
    flags.push('Số CCCD/CMND chủ hộ chưa đầy đủ hoặc chưa đúng 9–12 chữ số (+15 điểm).');
  }
  if (!dossier.shop_address || String(dossier.shop_address).trim().length < 6) {
    score += 15;
    flags.push('Địa chỉ cơ sở kinh doanh chưa rõ ràng (+15 điểm).');
  }

  // Optional structured checks from OCR / Certificate metadata
  if (dossier.issue_date) {
    const issued = new Date(dossier.issue_date);
    if (!Number.isNaN(issued.getTime())) {
      const expiry = new Date(issued);
      expiry.setMonth(expiry.getMonth() + 36);
      if (expiry < new Date()) {
        forceHigh = true;
        score = Math.max(score, 65);
        flags.push('Giấy chứng nhận OCOP đã quá hiệu lực 36 tháng theo QĐ 26/2026/QĐ-TTg (tự động xếp Rủi ro Cao).');
      }
    }
  }
  if (dossier.declared_stars && dossier.cert_stars && Number(dossier.declared_stars) !== Number(dossier.cert_stars)) {
    forceHigh = true;
    score = Math.max(score, 65);
    flags.push(`Sai lệch hạng sao OCOP (khai báo ${dossier.declared_stars}★ nhưng giấy chứng nhận là ${dossier.cert_stars}★) — xếp Rủi ro Cao.`);
  }
  if (dossier.info_mismatch) {
    score += 35;
    flags.push('Sai lệch tên chủ thể / địa chỉ / số quyết định giữa hồ sơ và giấy tờ OCR (+35 điểm).');
  }
  if (Number(dossier.buyer_complaints || 0) > 0) {
    score += 25;
    flags.push(`Có ${dossier.buyer_complaints} phản ánh chất lượng từ người mua (+25 điểm).`);
  }
  if (dossier.order_anomaly) {
    score += 25;
    flags.push('Phát hiện đơn hàng / lưu lượng bất thường cần hậu kiểm (+25 điểm).');
  }

  score = Math.min(100, forceHigh ? Math.max(score, 60) : score);
  const ocrConfidence = dossier.ocr_confidence !== undefined ? Number(dossier.ocr_confidence) : null;
  const needsHumanOcrCheck = ocrConfidence !== null && ocrConfidence < 0.8;

  let level = 'LOW';
  let level_label = 'THẤP (Theo dõi tự động)';
  let recommendation = 'Hồ sơ đạt điều kiện cơ bản. Cán bộ địa phương kiểm tra ảnh giấy tờ gốc và bấm Duyệt cho bán.';

  if (score >= 60) {
    level = 'HIGH';
    level_label = 'CAO (Ưu tiên kiểm tra)';
    recommendation = 'Ưu tiên cán bộ xã/phường đối chiếu trực tiếp giấy tờ gốc hoặc bấm Yêu cầu bổ sung hồ sơ.';
  } else if (score >= 30) {
    level = 'MEDIUM';
    level_label = 'TRUNG BÌNH (Nhắc bổ sung)';
    recommendation = 'Nên gửi nhận xét yêu cầu chủ thể bổ sung giấy tờ còn thiếu (GPKD / Giấy chứng nhận OCOP) trước khi duyệt.';
  }

  return {
    score,
    level,
    level_label,
    recommendation,
    needs_human_ocr_check: needsHumanOcrCheck,
    flags,
    dossier_hash: computeDossierHash(dossier),
    human_in_the_loop: true,
    checked_at: new Date().toISOString()
  };
}

module.exports = {
  getIntegrationStatus,
  smartBotChat,
  smartVoiceTts,
  smartVoiceStt,
  smartReaderOcr,
  ekycVerify,
  vnSocialSignals,
  evaluateDossierRisk,
  computeDossierHash
};
