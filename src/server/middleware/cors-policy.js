'use strict';

const cors = require('cors');

// Пустой список origin разрешает любые адреса (локальный режим); в хостинге CLIENT_ORIGIN задаёт точный список.
function createCorsPolicy(allowedOrigins) {
  return cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true
  });
}

module.exports = { createCorsPolicy };
