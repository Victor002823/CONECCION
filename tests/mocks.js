/**
 * Mock payloads and mock data for testing webhooks and integration APIs
 */

const mockEvolutionTextWebhook = {
  event: 'messages.upsert',
  instance: 'whatsapp_instance',
  data: {
    key: {
      remoteJid: '5511999999999@s.whatsapp.net',
      fromMe: false,
      id: 'EVO_MSG_ID_TEXT_123'
    },
    pushName: 'Juan Pérez',
    message: {
      conversation: 'Hola, esta es una prueba de texto.'
    },
    messageType: 'conversation',
    messageTimestamp: Math.floor(Date.now() / 1000)
  },
  destination: 'http://localhost:3000/webhooks/evolution',
  date_time: new Date().toISOString()
};

const mockEvolutionMediaWebhook = {
  event: 'messages.upsert',
  instance: 'whatsapp_instance',
  data: {
    key: {
      remoteJid: '5511999999999@s.whatsapp.net',
      fromMe: false,
      id: 'EVO_MSG_ID_MEDIA_456'
    },
    pushName: 'Juan Pérez',
    message: {
      imageMessage: {
        url: 'https://example.com/mock-image.png',
        mimetype: 'image/png',
        caption: 'Mira esta imagen'
      }
    },
    messageType: 'imageMessage',
    messageTimestamp: Math.floor(Date.now() / 1000)
  },
  destination: 'http://localhost:3000/webhooks/evolution',
  date_time: new Date().toISOString()
};

const mockEvolutionEchoWebhook = {
  event: 'messages.upsert',
  instance: 'whatsapp_instance',
  data: {
    key: {
      remoteJid: '5511999999999@s.whatsapp.net',
      fromMe: true, // message sent from WhatsApp device
      id: 'EVO_ECHO_MSG_ID_789'
    },
    pushName: 'Agent WhatsApp',
    message: {
      conversation: 'Respuesta desde el dispositivo WhatsApp'
    },
    messageType: 'conversation',
    messageTimestamp: Math.floor(Date.now() / 1000)
  },
  destination: 'http://localhost:3000/webhooks/evolution',
  date_time: new Date().toISOString()
};

const mockChatwootTextWebhook = {
  event: 'message_created',
  id: 300,
  content: 'Hola, soy el agente de Chatwoot.',
  message_type: 'outgoing',
  private: false,
  conversation: {
    id: 200,
    display_id: 200,
    source_id: '5511999999999@s.whatsapp.net',
    inbox_id: 1
  },
  contact: {
    id: 100,
    name: 'Juan Pérez',
    custom_attributes: {
      whatsapp_jid: '5511999999999@s.whatsapp.net'
    }
  }
};

const mockChatwootMediaWebhook = {
  event: 'message_created',
  id: 301,
  content: 'Aquí tienes el archivo',
  message_type: 'outgoing',
  private: false,
  conversation: {
    id: 200,
    display_id: 200,
    source_id: '5511999999999@s.whatsapp.net',
    inbox_id: 1
  },
  contact: {
    id: 100,
    name: 'Juan Pérez',
    custom_attributes: {
      whatsapp_jid: '5511999999999@s.whatsapp.net'
    }
  },
  attachments: [
    {
      id: 50,
      data_url: 'https://chatwoot.com/rails/active_storage/blobs/xyz.jpg',
      extension: 'jpg'
    }
  ]
};

module.exports = {
  mockEvolutionTextWebhook,
  mockEvolutionMediaWebhook,
  mockEvolutionEchoWebhook,
  mockChatwootTextWebhook,
  mockChatwootMediaWebhook
};
