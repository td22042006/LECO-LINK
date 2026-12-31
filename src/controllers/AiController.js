const VnptAiService = require('../services/VnptAiService');

const AiController = {
  status: (_req, res) => {
    res.json({
      success: true,
      ecosystem: 'VNPT AI Hackathon - LECO-LINK TP.HCM',
      governance: 'AI chỉ hỗ trợ trích xuất, đối chiếu và cảnh báo; cán bộ địa phương luôn ra quyết định cuối cùng.',
      apis: VnptAiService.getIntegrationStatus()
    });
  },

  smartBot: async (req, res) => {
    try {
      const { message, page } = req.body || {};
      if (!message || !String(message).trim()) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập câu hỏi cho Trợ lý AI.' });
      }
      const sessionId = req.session?.visitor?.id || req.session?.user?.id || req.sessionID || 'guest';
      const result = await VnptAiService.smartBotChat({ message: String(message).trim(), sessionId, pageContext: page });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ success: false, message: 'Lỗi Trợ lý AI: ' + err.message });
    }
  },

  smartVoiceTts: async (req, res) => {
    try {
      const { text, voice } = req.body || {};
      if (!text || !String(text).trim()) {
        return res.status(400).json({ success: false, message: 'Thiếu văn bản cần đọc.' });
      }
      const result = await VnptAiService.smartVoiceTts({ text: String(text).trim(), voice });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  },

  smartVoiceStt: async (req, res) => {
    try {
      const { audio_base64, mime_type } = req.body || {};
      const result = await VnptAiService.smartVoiceStt({ audioBase64: audio_base64, mimeType: mime_type });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  },

  smartReaderOcr: async (req, res) => {
    try {
      const { doc_type, image_url, locality_name, file_name } = req.body || {};
      if (!image_url) {
        return res.status(400).json({ success: false, message: 'Vui lòng cung cấp ảnh giấy tờ cần quét OCR.' });
      }
      const result = await VnptAiService.smartReaderOcr({
        docType: doc_type,
        imageUrl: image_url,
        localityName: locality_name,
        fileName: file_name
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  },

  ekycVerify: async (req, res) => {
    try {
      const { front_image, back_image, selfie_image, id_card } = req.body || {};
      const result = await VnptAiService.ekycVerify({
        frontImageUrl: front_image,
        backImageUrl: back_image,
        selfieImageUrl: selfie_image,
        idCard: id_card
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  },

  crossCheck: (req, res) => {
    try {
      const dossier = req.body?.merchant || req.body || {};
      const assessment = VnptAiService.evaluateDossierRisk(dossier);
      return res.json({ success: true, assessment });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  },

  vnSocial: async (req, res) => {
    try {
      const keyword = req.query.keyword || req.body?.keyword || 'OCOP TP.HCM';
      const result = await VnptAiService.vnSocialSignals({ keyword });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  },

  dashboardForecast: async (req, res) => {
    try {
      const { scope, locality_id } = req.body || {};
      const forecast = await VnptAiService.analyzeDashboardForecast({
        scope: scope === 'locality' ? 'locality' : 'city',
        localityId: locality_id || ''
      });
      return res.json({ success: true, forecast });
    } catch (err) {
      return res.status(500).json({ success: false, message: 'Lỗi quét AI dự báo Dashboard: ' + err.message });
    }
  }
};

module.exports = AiController;
