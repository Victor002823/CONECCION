/**
 * Manual Testing Utility
 * Use this script to generate encrypted payloads, verify signatures,
 * and test the middleware endpoints manually.
 */

const axios = require('axios');
const crypto = require('crypto');
const config = require('../src/config');
const cryptoService = require('../src/services/crypto');

// Generate an encrypted payload example
const sampleData = {
  event: 'messages.upsert',
  instance: 'whatsapp_instance',
  data: {
    key: {
      remoteJid: '5511999999999@s.whatsapp.net',
      fromMe: false,
      id: 'MANUAL_TEST_' + Date.now()
    },
    pushName: 'Cliente Manual',
    message: {
      conversation: 'Hola! Mensaje de prueba manual cifrado de extremo a extremo.'
    },
    messageType: 'conversation',
    messageTimestamp: Math.floor(Date.now() / 1000)
  }
};

const plaintext = JSON.stringify(sampleData);
const encryptedPayload = cryptoService.encryptPayload(plaintext);

console.log('================================================================');
console.log('🔒 MIDDLEWARE INTEGRATION - TEST UTILITY');
console.log('================================================================\n');

console.log('🔑 Encryption Settings:');
console.log('---------------------');
console.log('ENCRYPTION_KEY:', config.security.encryptionKey);
console.log('WEBHOOK_SECRET_EVOLUTION:', config.security.evolutionSecret);
console.log('WEBHOOK_SECRET_CHATWOOT:', config.security.chatwootSecret);
console.log('\n📦 Sample Payload (Plain):');
console.log('------------------------');
console.log(JSON.stringify(sampleData, null, 2));

console.log('\n🔒 Encrypted Webhook Payload (AES-256-GCM):');
console.log('------------------------------------------');
const encryptedBody = { encryptedData: encryptedPayload };
console.log(JSON.stringify(encryptedBody, null, 2));

// Calculate HMAC signature for testing HMAC verification headers
const hmacSignature = crypto
  .createHmac('sha256', config.security.evolutionSecret)
  .update(JSON.stringify(encryptedBody))
  .digest('hex');

console.log('\n✍️ HMAC signature for this request (X-Evolution-Signature):');
console.log(hmacSignature);

async function testLocalServer() {
  const url = `http://localhost:${config.port}/webhooks/evolution/encrypted`;
  console.log(`\n📡 Testing server connection on: ${url}...`);

  try {
    const res = await axios.post(url, encryptedBody, {
      headers: {
        'Content-Type': 'application/json',
        'apikey': config.security.evolutionSecret,
        'X-Evolution-Signature': hmacSignature
      }
    });
    console.log('✅ Response from server:', res.status, res.data);
  } catch (err) {
    if (err.code === 'ECONNREFUSED') {
      console.log('\nℹ️ Info: The local server is not running right now.');
      console.log('   To test this manually:');
      console.log('   1. Open a terminal and run: npm start');
      console.log('   2. Open another terminal and run this script: node tests/manual_test.js');
    } else {
      console.error('❌ Error sending request:', err.message);
      if (err.response) {
        console.error('Response data:', err.response.data);
      }
    }
  }
}

// Execute connection test
testLocalServer();
