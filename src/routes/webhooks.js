const express = require('express');
const router = express.Router();
const config = require('../config');
const cryptoService = require('../services/crypto');
const evolutionService = require('../services/evolution');
const chatwootService = require('../services/chatwoot');
const sentCache = require('../services/cache');

// Helper to check authentication for Evolution API webhook
function authenticateEvolution(req) {
  const secret = config.security.evolutionSecret;
  // Support checking in query param 'token' or 'apikey' header
  const token = req.query.token || req.headers['apikey'] || req.headers['authorization']?.replace('Bearer ', '');
  
  if (token && token === secret) {
    return true;
  }

  // Also support HMAC signature in headers if configured
  const signature = req.headers['x-evolution-signature'];
  if (signature && req.rawBody) {
    return cryptoService.verifyHmacSignature(req.rawBody, signature, secret);
  }

  return false;
}

// Helper to check authentication for Chatwoot webhook
function authenticateChatwoot(req) {
  const secret = config.security.chatwootSecret;
  
  // Support query param token
  const token = req.query.token;
  if (token && token === secret) {
    return true;
  }

  // Support Chatwoot signature header (HMAC-SHA256 of raw body)
  const signature = req.headers['x-chatwoot-signature'];
  if (signature && req.rawBody) {
    return cryptoService.verifyHmacSignature(req.rawBody, signature, secret);
  }

  return false;
}

/**
 * Evolution API Webhook Receiver
 * Endpoint: POST /webhooks/evolution
 */
router.post('/evolution', async (req, res) => {
  try {
    if (!authenticateEvolution(req)) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token or signature' });
    }

    let payload = req.body;

    // Detect if payload is encrypted (E2EE)
    if (payload && payload.encryptedData) {
      try {
        const decryptedStr = cryptoService.decryptPayload(payload.encryptedData);
        payload = JSON.parse(decryptedStr);
      } catch (err) {
        return res.status(400).json({ error: 'Decryption failed: ' + err.message });
      }
    }

    // Process webhook event
    const event = payload.event;
    if (event === 'messages.upsert') {
      const data = payload.data;
      if (!data || !data.key) {
        return res.status(400).json({ error: 'Invalid payload structure: missing data.key' });
      }

      const messageId = data.key.id;
      const remoteJid = data.key.remoteJid;
      const fromMe = data.key.fromMe;
      const pushName = data.pushName || data.key.remoteJid.split('@')[0];

      // 1. Deduplicate message (if sent from Chatwoot, it is in our cache)
      if (sentCache.has(messageId)) {
        sentCache.delete(messageId);
        return res.status(200).json({ status: 'ignored', reason: 'message echo from agent' });
      }

      // Determine message type (incoming vs outgoing directly from device)
      const messageType = fromMe ? 'outgoing' : 'incoming';

      // 2. Parse message content and media
      let content = '';
      let mediaUrl = null;
      const messageObj = data.message;

      if (messageObj) {
        if (messageObj.conversation) {
          content = messageObj.conversation;
        } else if (messageObj.extendedTextMessage) {
          content = messageObj.extendedTextMessage.text;
        } else if (messageObj.imageMessage) {
          content = messageObj.imageMessage.caption || '';
          mediaUrl = messageObj.imageMessage.url;
        } else if (messageObj.videoMessage) {
          content = messageObj.videoMessage.caption || '';
          mediaUrl = messageObj.videoMessage.url;
        } else if (messageObj.audioMessage) {
          content = '';
          mediaUrl = messageObj.audioMessage.url;
        } else if (messageObj.documentMessage) {
          content = messageObj.documentMessage.caption || '';
          mediaUrl = messageObj.documentMessage.url;
        }
      }

      // If we don't have text or media, we can ignore this webhook (e.g. protocol messages)
      if (!content && !mediaUrl) {
        return res.status(200).json({ status: 'ignored', reason: 'empty message type' });
      }

      // 3. Find or create contact in Chatwoot
      const contact = await chatwootService.findOrCreateContact(pushName, remoteJid);

      // 4. Find or create open conversation in Chatwoot
      const conversation = await chatwootService.getOrCreateConversation(contact.id, remoteJid);

      // 5. Create message in Chatwoot
      if (mediaUrl) {
        await chatwootService.createMessageWithAttachmentUrl(
          conversation.id,
          content,
          messageType,
          mediaUrl
        );
      } else {
        await chatwootService.createMessage(
          conversation.id,
          content,
          messageType
        );
      }

      return res.status(200).json({ status: 'synced', messageId });
    }

    return res.status(200).json({ status: 'ignored', event });
  } catch (error) {
    console.error('Error handling Evolution webhook:', error);
    return res.status(500).json({ error: error.message });
  }
});

/**
 * Dedicated E2EE Webhook Receiver
 * Endpoint: POST /webhooks/evolution/encrypted
 */
router.post('/evolution/encrypted', async (req, res) => {
  try {
    if (!authenticateEvolution(req)) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token or signature' });
    }

    const payload = req.body;
    if (!payload || !payload.encryptedData) {
      return res.status(400).json({ error: 'Missing encryptedData field' });
    }

    const decryptedStr = cryptoService.decryptPayload(payload.encryptedData);
    const decryptedPayload = JSON.parse(decryptedStr);

    // Forward to the main processor by overriding body
    req.body = decryptedPayload;
    // We already decrypted, call main evolution handler logic
    const nextRoute = router.stack.find(s => s.route && s.route.path === '/evolution');
    return nextRoute.route.stack[0].handle_request(req, res);
  } catch (error) {
    console.error('Error handling encrypted Evolution webhook:', error);
    return res.status(500).json({ error: error.message });
  }
});

/**
 * Chatwoot Webhook Receiver
 * Endpoint: POST /webhooks/chatwoot
 */
router.post('/chatwoot', async (req, res) => {
  try {
    if (!authenticateChatwoot(req)) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token or signature' });
    }

    const payload = req.body;
    const event = payload.event;

    // We only process outgoing messages created by agent (message_type === 'outgoing')
    if (event === 'message_created' && payload.message_type === 'outgoing' && !payload.private) {
      const conversation = payload.conversation;
      const contact = payload.contact;
      
      // Get JID from conversation source_id or contact custom attributes
      const targetJid = conversation.source_id || contact.custom_attributes?.whatsapp_jid;

      if (!targetJid) {
        return res.status(200).json({ status: 'ignored', reason: 'no whatsapp JID associated with conversation' });
      }

      // Handle media message vs text message
      let response;
      if (payload.attachments && payload.attachments.length > 0) {
        const attachment = payload.attachments[0];
        const mediaUrl = attachment.data_url;
        
        // Determine type of media
        const mimeType = attachment.extension ? `image/${attachment.extension}` : 'image/jpeg';
        let mediatype = 'image';
        
        if (mimeType.startsWith('image/')) mediatype = 'image';
        else if (mimeType.startsWith('video/')) mediatype = 'video';
        else if (mimeType.startsWith('audio/')) mediatype = 'audio';
        else mediatype = 'document';

        response = await evolutionService.sendMedia(
          targetJid,
          mediaUrl,
          mediatype,
          mimeType,
          payload.content,
          `file.${attachment.extension || 'jpg'}`
        );
      } else {
        // Send plain text message
        response = await evolutionService.sendText(targetJid, payload.content);
      }

      // Cache the resulting message ID to prevent echo feedback loop
      const sentMessageId = response?.key?.id;
      if (sentMessageId) {
        sentCache.set(sentMessageId, true);
      }

      return res.status(200).json({ status: 'sent', messageId: sentMessageId });
    }

    return res.status(200).json({ status: 'ignored', event });
  } catch (error) {
    console.error('Error handling Chatwoot webhook:', error);
    return res.status(500).json({ error: error.message });
  }
});

module.exports = router;
