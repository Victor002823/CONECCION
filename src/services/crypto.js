const crypto = require('crypto');
const config = require('../config');

/**
 * Verifies if an incoming webhook payload matches the signature (HMAC-SHA256)
 * @param {string|Buffer} rawBody - The raw request body
 * @param {string} signature - The signature header received
 * @param {string} secret - The webhook pre-shared secret key
 * @returns {boolean} - True if signature is valid
 */
function verifyHmacSignature(rawBody, signature, secret) {
  if (!signature || !secret) return false;
  
  try {
    const computedSignature = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    const computedBuffer = Buffer.from(computedSignature, 'utf8');
    const receivedBuffer = Buffer.from(signature, 'utf8');

    if (computedBuffer.length !== receivedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(computedBuffer, receivedBuffer);
  } catch (err) {
    console.error('Error verifying HMAC signature:', err);
    return false;
  }
}

/**
 * Encrypts a string payload using AES-256-GCM
 * @param {string} text - Plain text message/payload to encrypt
 * @returns {string} - Combined encrypted payload formatted as 'iv:tag:ciphertext'
 */
function encryptPayload(text) {
  try {
    const key = Buffer.from(config.security.encryptionKey, 'hex');
    const iv = crypto.randomBytes(12); // 12-byte IV is standard for GCM
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const tag = cipher.getAuthTag();

    // Format: iv(hex):tag(hex):ciphertext(hex)
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
  } catch (err) {
    console.error('Encryption failed:', err);
    throw new Error('Encryption failed: ' + err.message);
  }
}

/**
 * Decrypts a payload that was encrypted using AES-256-GCM
 * @param {string} encryptedString - Format 'iv:tag:ciphertext'
 * @returns {string} - Decrypted plaintext
 */
function decryptPayload(encryptedString) {
  try {
    const parts = encryptedString.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted payload format. Expected iv:tag:ciphertext');
    }

    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const encryptedText = Buffer.from(parts[2], 'hex');
    const key = Buffer.from(config.security.encryptionKey, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);

    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (err) {
    throw new Error('Decryption failed: ' + err.message);
  }
}

module.exports = {
  verifyHmacSignature,
  encryptPayload,
  decryptPayload
};
