const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const rootDir = path.join(__dirname, '..', '..');
// Load .env locally and also support Render Secret Files (/etc/secrets/* or root render_vnpt_env.env)
for (const envFile of [
  path.join(rootDir, '.env'),
  path.join(rootDir, 'render_vnpt_env.env'),
  '/etc/secrets/.env',
  '/etc/secrets/render_vnpt_env.env'
]) {
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile, override: false });
  }
}

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  sessionSecret: process.env.SESSION_SECRET || 'leco_link_hcmc_dev_secret_2026',
  dataDir: (process.env.DATA_DIR || '').trim(),
  dbPath: (process.env.DB_PATH || '').trim(),
  uploadDir: (process.env.UPLOAD_DIR || '').trim(),
  defaultAdmin: {
    email: process.env.ADMIN_EMAIL || 'admin@lecolink.vn',
    password: process.env.ADMIN_PASSWORD || 'Admin@2026',
    fullName: process.env.ADMIN_NAME || 'Quản trị viên LECO-LINK'
  },
  google: {
    clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim()
  },
  facebook: {
    appId: (process.env.FACEBOOK_APP_ID || '').trim(),
    appSecret: (process.env.FACEBOOK_APP_SECRET || '').trim()
  },
  supabase: {
    url: (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    mediaBucket: (process.env.SUPABASE_STORAGE_BUCKET || 'leco-media').trim(),
    dbBucket: (process.env.SUPABASE_DB_BUCKET || 'leco-db').trim()
  },
  vnptAi: {
    baseUrl: (process.env.VNPT_AI_BASE_URL || 'https://api.idg.vnpt.vn').trim().replace(/\/+$/, ''),
    accessToken: (process.env.VNPT_AI_ACCESS_TOKEN || '').trim(),
    tokenId: (process.env.VNPT_AI_TOKEN_ID || '').trim(),
    tokenKey: (process.env.VNPT_AI_TOKEN_KEY || '').trim(),
    ekyc: {
      url: (process.env.VNPT_EKYC_URL || 'https://api.idg.vnpt.vn/ai/v1/ocr/id').trim(),
      uploadUrl: (process.env.VNPT_EKYC_UPLOAD_URL || 'https://api.idg.vnpt.vn/file-service/v1/addFile').trim(),
      tokenId: (process.env.VNPT_EKYC_TOKEN_ID || process.env.VNPT_AI_TOKEN_ID || '').trim(),
      tokenKey: (process.env.VNPT_EKYC_TOKEN_KEY || process.env.VNPT_AI_TOKEN_KEY || '').trim(),
      token: (process.env.VNPT_EKYC_TOKEN || process.env.VNPT_AI_ACCESS_TOKEN || '').trim()
    },
    smartReader: {
      uploadUrl: (process.env.VNPT_SMARTREADER_UPLOAD_URL || 'https://api.idg.vnpt.vn/file-service/v1/addFile').trim(),
      url: (process.env.VNPT_SMARTREADER_URL || 'https://api.idg.vnpt.vn/rpa-service/aidigdoc/v1/ocr/scan').trim(),
      tokenId: (process.env.VNPT_SMARTREADER_TOKEN_ID || process.env.VNPT_AI_TOKEN_ID || '').trim(),
      tokenKey: (process.env.VNPT_SMARTREADER_TOKEN_KEY || process.env.VNPT_AI_TOKEN_KEY || '').trim(),
      token: (process.env.VNPT_SMARTREADER_TOKEN || process.env.VNPT_AI_ACCESS_TOKEN || '').trim()
    },
    smartVoice: {
      ttsUrl: (process.env.VNPT_SMARTVOICE_TTS_URL || 'https://api.idg.vnpt.vn/tts-service/v2/standard').trim(),
      ttsTokenId: (process.env.VNPT_SMARTVOICE_TTS_TOKEN_ID || process.env.VNPT_AI_TOKEN_ID || '').trim(),
      ttsTokenKey: (process.env.VNPT_SMARTVOICE_TTS_TOKEN_KEY || process.env.VNPT_AI_TOKEN_KEY || '').trim(),
      sttUrl: (process.env.VNPT_SMARTVOICE_STT_URL || 'https://api.idg.vnpt.vn/stt-service/v1/grpc/standard').trim(),
      sttTokenId: (process.env.VNPT_SMARTVOICE_STT_TOKEN_ID || process.env.VNPT_AI_TOKEN_ID || '').trim(),
      sttTokenKey: (process.env.VNPT_SMARTVOICE_STT_TOKEN_KEY || process.env.VNPT_AI_TOKEN_KEY || '').trim(),
      token: (process.env.VNPT_SMARTVOICE_TOKEN || process.env.VNPT_AI_ACCESS_TOKEN || '').trim(),
      voice: (process.env.VNPT_SMARTVOICE_VOICE || 'female_south').trim()
    },
    smartBot: {
      url: (process.env.VNPT_SMARTBOT_URL || 'https://assistant-stream.vnpt.vn/v1/conversation').trim(),
      botId: (process.env.VNPT_SMARTBOT_BOT_ID || '').trim(),
      tokenId: (process.env.VNPT_SMARTBOT_TOKEN_ID || process.env.VNPT_AI_TOKEN_ID || '').trim(),
      tokenKey: (process.env.VNPT_SMARTBOT_TOKEN_KEY || process.env.VNPT_AI_TOKEN_KEY || '').trim(),
      token: (process.env.VNPT_SMARTBOT_TOKEN || process.env.VNPT_AI_ACCESS_TOKEN || '').trim()
    },
    vnSocial: {
      url: (process.env.VNPT_VNSOCIAL_URL || '').trim(),
      token: (process.env.VNPT_VNSOCIAL_TOKEN || process.env.VNPT_AI_ACCESS_TOKEN || '').trim()
    },
    llm: {
      url: (process.env.VNPT_LLM_URL || process.env.FALLBACK_LLM_URL || '').trim(),
      apiKey: (process.env.VNPT_LLM_API_KEY || process.env.FALLBACK_LLM_API_KEY || '').trim(),
      model: (process.env.VNPT_LLM_MODEL || process.env.FALLBACK_LLM_MODEL || 'vnpt-llm').trim()
    }
  },
  baseUrl: (process.env.BASE_URL || '').trim()
};
