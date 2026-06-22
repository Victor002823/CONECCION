const axios = require('axios');
const config = require('../config');

// Create Axios client pre-configured with Evolution API URL and api key
const client = axios.create({
  baseURL: config.evolution.apiUrl,
  headers: {
    'Content-Type': 'application/json',
    'apikey': config.evolution.apiKey
  }
});

/**
 * Sends a text message to a WhatsApp number/JID
 * @param {string} number - WhatsApp number/JID (e.g., '5511999999999' or '5511999999999@s.whatsapp.net')
 * @param {string} text - Message content
 * @returns {Promise<Object>} - Evolution API response data
 */
async function sendText(number, text) {
  const instance = config.evolution.instanceName;
  const endpoint = `/message/sendText/${instance}`;
  
  // Clean number: if it's a JID, keep it. Otherwise, ensure it only contains numbers
  const target = number.includes('@') ? number : number.replace(/\D/g, '');

  try {
    const payload = {
      number: target,
      text: text,
      delay: 500,
      linkPreview: true
    };
    
    const response = await client.post(endpoint, payload);
    return response.data;
  } catch (error) {
    const status = error.response ? error.response.status : 'Network Error';
    const message = error.response ? JSON.stringify(error.response.data) : error.message;
    console.error(`Evolution API sendText failed (${status}):`, message);
    throw new Error(`Evolution API sendText failed: ${message}`);
  }
}

/**
 * Sends a media message (image, audio, video, document) to WhatsApp
 * @param {string} number - WhatsApp number/JID
 * @param {string} mediaUrlOrBase64 - Publicly accessible URL or Base64 string of the file
 * @param {string} mediaType - Type of media: 'image' | 'video' | 'audio' | 'document'
 * @param {string} mimeType - File mimetype (e.g., 'image/jpeg', 'audio/mp4')
 * @param {string} [caption] - Text caption (only for image/video)
 * @param {string} [fileName] - Name of the file (highly recommended for document)
 * @returns {Promise<Object>} - Evolution API response data
 */
async function sendMedia(number, mediaUrlOrBase64, mediaType, mimeType, caption = '', fileName = 'file') {
  const instance = config.evolution.instanceName;
  const endpoint = `/message/sendMedia/${instance}`;

  const target = number.includes('@') ? number : number.replace(/\D/g, '');

  try {
    const payload = {
      number: target,
      mediatype: mediaType,
      mimetype: mimeType,
      caption: caption || '',
      media: mediaUrlOrBase64,
      fileName: fileName
    };

    const response = await client.post(endpoint, payload);
    return response.data;
  } catch (error) {
    const status = error.response ? error.response.status : 'Network Error';
    const message = error.response ? JSON.stringify(error.response.data) : error.message;
    console.error(`Evolution API sendMedia failed (${status}):`, message);
    throw new Error(`Evolution API sendMedia failed: ${message}`);
  }
}

module.exports = {
  sendText,
  sendMedia
};
