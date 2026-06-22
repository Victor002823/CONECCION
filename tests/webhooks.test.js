const request = require('supertest');
const crypto = require('crypto');
const axios = require('axios');

// Mock axios globally
jest.mock('axios', () => {
  const mockClient = {
    get: jest.fn(),
    post: jest.fn(),
    defaults: { headers: {} },
    interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } }
  };
  return {
    create: jest.fn(() => mockClient),
    get: jest.fn(),
    post: jest.fn(),
    mockInstance: mockClient // reference to mock instances
  };
});

const app = require('../src/app');
const config = require('../src/config');
const cryptoService = require('../src/services/crypto');
const sentCache = require('../src/services/cache');
const mocks = require('./mocks');

const mockAxiosInstance = axios.mockInstance;

describe('Integration Bridge Tests', () => {
  
  beforeEach(() => {
    jest.clearAllMocks();
    sentCache.clear();
    
    // Default mocks for Chatwoot API calls
    mockAxiosInstance.get.mockImplementation((url, params) => {
      // Chatwoot Contact Search
      if (url.includes('/contacts/search')) {
        return Promise.resolve({
          data: {
            payload: [
              { id: 100, name: 'Juan Pérez', phone_number: '+5511999999999' }
            ]
          }
        });
      }
      // Chatwoot Contact Conversations
      if (url.includes('/conversations') && url.includes('/contacts/')) {
        return Promise.resolve({
          data: [
            { id: 200, inbox_id: 1, status: 'open', source_id: '5511999999999@s.whatsapp.net' }
          ]
        });
      }
      
      // File download (Axios global or instance)
      if (url.includes('rails/active_storage') || url.includes('mock-image')) {
        return Promise.resolve({
          data: Buffer.from('mock_file_data'),
          headers: {
            'content-type': 'image/jpeg',
            'content-disposition': 'attachment; filename="test_image.jpg"'
          }
        });
      }
      
      return Promise.reject(new Error(`Unhandled mock GET: ${url}`));
    });

    mockAxiosInstance.post.mockImplementation((url, payload, options) => {
      // Chatwoot create message
      if (url.includes('/messages')) {
        return Promise.resolve({
          data: { id: 300, content: 'Text synced', message_type: 'incoming' }
        });
      }
      // Chatwoot create contact
      if (url.includes('/contacts')) {
        return Promise.resolve({
          data: { payload: { id: 100, name: 'Juan Pérez', phone_number: '+5511999999999' } }
        });
      }
      // Chatwoot create conversation
      if (url.includes('/conversations')) {
        return Promise.resolve({
          data: { id: 200, inbox_id: 1, status: 'open', contact_id: 100 }
        });
      }
      
      // Evolution API sendText
      if (url.includes('/message/sendText/')) {
        return Promise.resolve({
          data: { key: { id: 'EVO_SENT_123' } }
        });
      }
      // Evolution API sendMedia
      if (url.includes('/message/sendMedia/')) {
        return Promise.resolve({
          data: { key: { id: 'EVO_SENT_MEDIA_456' } }
        });
      }

      return Promise.reject(new Error(`Unhandled mock POST: ${url}`));
    });

    // Make global axios mocks follow similar behaviors
    axios.get.mockImplementation(mockAxiosInstance.get);
    axios.post.mockImplementation(mockAxiosInstance.post);
  });

  describe('1. Security & Cryptography (E2EE & Signatures)', () => {
    
    test('Should successfully encrypt and decrypt a message using AES-256-GCM', () => {
      const plaintext = 'Mensaje secreto super protegido!';
      const encrypted = cryptoService.encryptPayload(plaintext);
      
      expect(encrypted).toContain(':');
      expect(encrypted.split(':')).toHaveLength(3); // iv:tag:ciphertext
      
      const decrypted = cryptoService.decryptPayload(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    test('Should reject decryption of tampered payloads', () => {
      const plaintext = 'Mensaje secreto';
      const encrypted = cryptoService.encryptPayload(plaintext);
      const parts = encrypted.split(':');
      // Modify ciphertext slightly
      parts[2] = parts[2].substring(0, parts[2].length - 2) + '00';
      const tampered = parts.join(':');

      expect(() => cryptoService.decryptPayload(tampered)).toThrow();
    });

    test('Should verify valid HMAC-SHA256 signatures', () => {
      const payload = JSON.stringify({ test: 'data' });
      const secret = 'test-secret';
      const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');

      const isValid = cryptoService.verifyHmacSignature(Buffer.from(payload), signature, secret);
      expect(isValid).toBe(true);
    });

    test('Should reject invalid HMAC signatures', () => {
      const payload = JSON.stringify({ test: 'data' });
      const isValid = cryptoService.verifyHmacSignature(Buffer.from(payload), 'wrong-sig', 'test-secret');
      expect(isValid).toBe(false);
    });
  });

  describe('2. Evolution API Webhooks (/webhooks/evolution)', () => {
    
    test('Should block unauthorized webhook requests', async () => {
      const response = await request(app)
        .post('/webhooks/evolution')
        .send(mocks.mockEvolutionTextWebhook);

      expect(response.statusCode).toBe(401);
      expect(response.body.error).toContain('Unauthorized');
    });

    test('Should authorize webhook request with query token', async () => {
      const response = await request(app)
        .post(`/webhooks/evolution?token=${config.security.evolutionSecret}`)
        .send(mocks.mockEvolutionTextWebhook);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('synced');
    });

    test('Should authorize webhook request with apiKey header', async () => {
      const response = await request(app)
        .post('/webhooks/evolution')
        .set('apikey', config.security.evolutionSecret)
        .send(mocks.mockEvolutionTextWebhook);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('synced');
      expect(mockAxiosInstance.post).toHaveBeenCalled();
    });

    test('Should ignore messages echoing back from Chatwoot (deduplication)', async () => {
      // Simulate that the message was sent from Chatwoot by caching its ID
      sentCache.set(mocks.mockEvolutionEchoWebhook.data.key.id, true);

      const response = await request(app)
        .post('/webhooks/evolution')
        .set('apikey', config.security.evolutionSecret)
        .send(mocks.mockEvolutionEchoWebhook);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('ignored');
      expect(response.body.reason).toContain('echo');
      // Verify cache was cleared
      expect(sentCache.has(mocks.mockEvolutionEchoWebhook.data.key.id)).toBe(false);
    });

    test('Should sync outgoing message sent directly from WhatsApp mobile device', async () => {
      // "fromMe: true" but NOT in cache (meaning sent directly from WhatsApp phone, not Chatwoot)
      const response = await request(app)
        .post('/webhooks/evolution')
        .set('apikey', config.security.evolutionSecret)
        .send(mocks.mockEvolutionEchoWebhook);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('synced');
    });

    test('Should process and download media webhook message and sync to Chatwoot', async () => {
      const response = await request(app)
        .post('/webhooks/evolution')
        .set('apikey', config.security.evolutionSecret)
        .send(mocks.mockEvolutionMediaWebhook);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('synced');
      // Axios should have made a call to download media and upload it to Chatwoot
      expect(mockAxiosInstance.get).toHaveBeenCalledWith('https://example.com/mock-image.png', expect.anything());
    });

    test('Should decrypt and process encrypted (E2EE) Evolution webhook', async () => {
      const plaintext = JSON.stringify(mocks.mockEvolutionTextWebhook);
      const encryptedData = cryptoService.encryptPayload(plaintext);

      const response = await request(app)
        .post('/webhooks/evolution/encrypted')
        .set('apikey', config.security.evolutionSecret)
        .send({ encryptedData });

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('synced');
    });
  });

  describe('3. Chatwoot Webhooks (/webhooks/chatwoot)', () => {
    
    test('Should block unauthorized Chatwoot webhooks', async () => {
      const response = await request(app)
        .post('/webhooks/chatwoot')
        .send(mocks.mockChatwootTextWebhook);

      expect(response.statusCode).toBe(401);
    });

    test('Should send outgoing Chatwoot text replies to WhatsApp', async () => {
      const response = await request(app)
        .post(`/webhooks/chatwoot?token=${config.security.chatwootSecret}`)
        .send(mocks.mockChatwootTextWebhook);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('sent');
      expect(response.body.messageId).toBe('EVO_SENT_123');

      // Verify it was added to sentCache
      expect(sentCache.has('EVO_SENT_123')).toBe(true);
    });

    test('Should download Chatwoot attachments and send as media to WhatsApp', async () => {
      const response = await request(app)
        .post(`/webhooks/chatwoot?token=${config.security.chatwootSecret}`)
        .send(mocks.mockChatwootMediaWebhook);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('sent');
      expect(response.body.messageId).toBe('EVO_SENT_MEDIA_456');

      // Verify it was added to sentCache
      expect(sentCache.has('EVO_SENT_MEDIA_456')).toBe(true);
    });

    test('Should ignore incoming Chatwoot webhooks', async () => {
      const incomingPayload = {
        ...mocks.mockChatwootTextWebhook,
        message_type: 'incoming'
      };

      const response = await request(app)
        .post(`/webhooks/chatwoot?token=${config.security.chatwootSecret}`)
        .send(incomingPayload);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('ignored');
    });

    test('Should ignore Chatwoot private notes', async () => {
      const privatePayload = {
        ...mocks.mockChatwootTextWebhook,
        private: true
      };

      const response = await request(app)
        .post(`/webhooks/chatwoot?token=${config.security.chatwootSecret}`)
        .send(privatePayload);

      expect(response.statusCode).toBe(200);
      expect(response.body.status).toBe('ignored');
    });
  });
});
