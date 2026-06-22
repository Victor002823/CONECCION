require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  evolution: {
    apiUrl: process.env.EVOLUTION_API_URL || 'http://localhost:8080',
    apiKey: process.env.EVOLUTION_API_KEY || 'your_global_evolution_api_key',
    instanceName: process.env.EVOLUTION_INSTANCE_NAME || 'whatsapp_instance',
  },
  chatwoot: {
    apiUrl: process.env.CHATWOOT_API_URL || 'https://app.chatwoot.com',
    apiKey: process.env.CHATWOOT_API_KEY || 'your_chatwoot_agent_token',
    accountId: parseInt(process.env.CHATWOOT_ACCOUNT_ID, 10) || 1,
    inboxId: parseInt(process.env.CHATWOOT_INBOX_ID, 10) || 1,
  },
  security: {
    evolutionSecret: process.env.WEBHOOK_SECRET_EVOLUTION || 'super_secret_evolution_token',
    chatwootSecret: process.env.WEBHOOK_SECRET_CHATWOOT || 'super_secret_chatwoot_token',
    // 32-byte encryption key for AES-256-GCM (64 characters in hex)
    encryptionKey: process.env.ENCRYPTION_KEY || '603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4',
  }
};

// Validate that important keys are configured (except during tests)
if (process.env.NODE_ENV !== 'test') {
  const isDummy = (val, dummy) => !val || val === dummy;

  if (isDummy(config.evolution.apiKey, 'your_global_evolution_api_key')) {
    console.warn('⚠️ WARNING: EVOLUTION_API_KEY is not configured with a real value.');
  }
  if (isDummy(config.chatwoot.apiKey, 'your_chatwoot_agent_token')) {
    console.warn('⚠️ WARNING: CHATWOOT_API_KEY is not configured with a real value.');
  }
  if (config.security.encryptionKey.length !== 64) {
    console.error('❌ ERROR: ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes).');
  }
}

module.exports = config;
