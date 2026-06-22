const axios = require('axios');
const FormData = require('form-data');
const config = require('../config');

// Create Axios client pre-configured with Chatwoot API URL and access token
const client = axios.create({
  baseURL: config.chatwoot.apiUrl,
  headers: {
    'api_access_token': config.chatwoot.apiKey
  }
});

/**
 * Downloads a file from a URL as a buffer
 * @param {string} url - Direct download URL
 * @returns {Promise<{buffer: Buffer, contentType: string, filename: string}>}
 */
async function downloadFile(url) {
  try {
    const response = await axios.get(url, { responseType: 'arraybuffer' });
    const buffer = Buffer.from(response.data);
    
    // Attempt to extract content type and filename
    const contentType = response.headers['content-type'] || 'application/octet-stream';
    const contentDisposition = response.headers['content-disposition'] || '';
    
    let filename = 'file';
    const filenameMatch = contentDisposition.match(/filename="?([^"]+)"?/);
    if (filenameMatch && filenameMatch[1]) {
      filename = filenameMatch[1];
    } else {
      // Guess filename extension from content-type
      const ext = contentType.split('/')[1] || 'bin';
      filename = `file_${Date.now()}.${ext}`;
    }

    return { buffer, contentType, filename };
  } catch (error) {
    console.error('Failed to download media file from URL:', url, error.message);
    throw new Error(`Media download failed: ${error.message}`);
  }
}

/**
 * Clean JID to E.164 phone number format (e.g. '+5511999999999')
 * @param {string} phoneOrJid 
 * @returns {string|null}
 */
function formatPhone(phoneOrJid) {
  if (!phoneOrJid) return null;
  // If it's a WhatsApp JID, extract the numeric part
  const numeric = phoneOrJid.split('@')[0].replace(/\D/g, '');
  return `+${numeric}`;
}

/**
 * Search for a contact in Chatwoot or create one
 * @param {string} name - Contact name
 * @param {string} phoneOrJid - WhatsApp number or JID
 * @returns {Promise<Object>} - Chatwoot contact object
 */
async function findOrCreateContact(name, phoneOrJid) {
  const accountId = config.chatwoot.accountId;
  const phone = formatPhone(phoneOrJid);

  try {
    // Search contact by phone number
    if (phone) {
      const searchRes = await client.get(`/api/v1/accounts/${accountId}/contacts/search`, {
        params: { q: phone }
      });

      if (searchRes.data && searchRes.data.payload && searchRes.data.payload.length > 0) {
        return searchRes.data.payload[0];
      }
    }

    // Not found, create contact
    const payload = {
      inbox_id: config.chatwoot.inboxId,
      name: name || phone || 'WhatsApp User',
      phone_number: phone || undefined,
      custom_attributes: {
        whatsapp_jid: phoneOrJid
      }
    };

    const createRes = await client.post(`/api/v1/accounts/${accountId}/contacts`, payload);
    return createRes.data.payload;
  } catch (error) {
    const message = error.response ? JSON.stringify(error.response.data) : error.message;
    console.error('Chatwoot findOrCreateContact failed:', message);
    throw new Error(`Chatwoot findOrCreateContact failed: ${message}`);
  }
}

/**
 * Get an active conversation or create one
 * @param {number} contactId - Chatwoot contact ID
 * @param {string} sourceId - JID or unique ID of connection
 * @returns {Promise<Object>} - Chatwoot conversation object
 */
async function getOrCreateConversation(contactId, sourceId) {
  const accountId = config.chatwoot.accountId;
  const inboxId = config.chatwoot.inboxId;

  try {
    // 1. Get contact's existing conversations
    const convsRes = await client.get(`/api/v1/accounts/${accountId}/contacts/${contactId}/conversations`);
    
    // Look for an open/snoozed conversation in the configured inbox
    const activeConv = convsRes.data.find(
      conv => conv.inbox_id === inboxId && conv.status !== 'resolved'
    );

    if (activeConv) {
      return activeConv;
    }

    // 2. Create new conversation if none exists
    const payload = {
      source_id: sourceId,
      inbox_id: inboxId,
      contact_id: contactId
    };

    const createRes = await client.post(`/api/v1/accounts/${accountId}/conversations`, payload);
    return createRes.data;
  } catch (error) {
    const message = error.response ? JSON.stringify(error.response.data) : error.message;
    console.error('Chatwoot getOrCreateConversation failed:', message);
    throw new Error(`Chatwoot getOrCreateConversation failed: ${message}`);
  }
}

/**
 * Creates a message (text or media) in Chatwoot conversation
 * @param {number} conversationId - Chatwoot conversation ID
 * @param {string} content - Message text
 * @param {'incoming'|'outgoing'} messageType - Origin of message
 * @param {Object} [attachment] - Optional attachment { buffer, contentType, filename }
 * @returns {Promise<Object>} - Created message object
 */
async function createMessage(conversationId, content, messageType, attachment = null) {
  const accountId = config.chatwoot.accountId;
  const endpoint = `/api/v1/accounts/${accountId}/conversations/${conversationId}/messages`;

  try {
    const form = new FormData();
    if (content) {
      form.append('content', content);
    }
    form.append('message_type', messageType);
    form.append('private', 'false');

    if (attachment && attachment.buffer) {
      form.append('attachments[]', attachment.buffer, {
        filename: attachment.filename,
        contentType: attachment.contentType
      });
    }

    const response = await client.post(endpoint, form, {
      headers: {
        ...form.getHeaders()
      }
    });

    return response.data;
  } catch (error) {
    const message = error.response ? JSON.stringify(error.response.data) : error.message;
    console.error('Chatwoot createMessage failed:', message);
    throw new Error(`Chatwoot createMessage failed: ${message}`);
  }
}

/**
 * Creates a message by downloading file from URL first (convenience helper)
 * @param {number} conversationId 
 * @param {string} content 
 * @param {'incoming'|'outgoing'} messageType 
 * @param {string} attachmentUrl 
 */
async function createMessageWithAttachmentUrl(conversationId, content, messageType, attachmentUrl) {
  let attachment = null;
  if (attachmentUrl) {
    try {
      attachment = await downloadFile(attachmentUrl);
    } catch (e) {
      console.warn(`Could not attach media, fallback to text-only link. Error: ${e.message}`);
      content = content 
        ? `${content}\n\n[Attachment: ${attachmentUrl}]`
        : `[Attachment: ${attachmentUrl}]`;
    }
  }

  return createMessage(conversationId, content, messageType, attachment);
}

module.exports = {
  findOrCreateContact,
  getOrCreateConversation,
  createMessage,
  createMessageWithAttachmentUrl,
  downloadFile
};
