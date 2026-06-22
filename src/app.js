const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config');
const webhooksRouter = require('./routes/webhooks');

const app = express();

// Security Middlewares
app.use(helmet()); // Sets various HTTP headers for security
app.use(cors());   // Enables CORS

// HTTP Request Logger (skip logging during tests)
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// JSON Body Parser with raw body capture for HMAC verification
app.use(express.json({
  limit: '10mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health Check Route
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', timestamp: new Date() });
});

// Register Webhooks Routes
app.use('/webhooks', webhooksRouter);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  res.status(500).json({ error: 'Internal Server Error', message: err.message });
});

// Start Server if not loaded as a module in tests
if (require.main === module) {
  const PORT = config.port;
  app.listen(PORT, () => {
    console.log(`🚀 Middleware API integration running on port ${PORT}`);
    console.log(`🔒 Encryption Security (AES-256-GCM) is Active.`);
    console.log(`👉 Evolution Webhook Endpoint: http://localhost:${PORT}/webhooks/evolution`);
    console.log(`👉 Chatwoot Webhook Endpoint: http://localhost:${PORT}/webhooks/chatwoot`);
  });
}

module.exports = app;
