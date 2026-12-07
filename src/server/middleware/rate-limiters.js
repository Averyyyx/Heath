'use strict';

const rateLimit = require('express-rate-limit');

const createRateLimiter = (
  windowMs,
  max,
  message,
  keyGen = (req) => req.ip,
  skipFailedRequests = true
) => rateLimit({
  windowMs,
  max,
  message: { message },
  standardHeaders: true,
  legacyHeaders: false,
  skipFailedRequests,
  keyGenerator: keyGen
});

// Rate limiters for different endpoints
// Для входа/регистрации считаем и неудачные попытки, иначе брутфорс пароля не ограничивается.
const authLimiter = createRateLimiter(
  15 * 60 * 1000,
  20,
  'Too many login attempts, please try again later',
  undefined,
  false
);

const apiLimiter = createRateLimiter(
  15 * 60 * 1000, 
  100, 
  'Too many requests, please try again later'
);

const strictLimiter = createRateLimiter(
  60 * 1000, 
  10, 
  'Too many requests, please slow down'
);

const userScopedKey = (req) => (req.user?.id ? `user:${req.user.id}` : req.ip);

const messageLimiter = createRateLimiter(
  15 * 1000, 
  40, 
  'You are sending messages too quickly',
  userScopedKey
);

const deliveryLimiter = createRateLimiter(
  15 * 1000,
  240,
  'Too many delivery receipts',
  userScopedKey
);

const friendActionLimiter = createRateLimiter(
  15 * 60 * 1000,
  30,
  'Too many friend actions, please try again later',
  userScopedKey
);

module.exports = { createRateLimiter, authLimiter, apiLimiter, strictLimiter, messageLimiter, deliveryLimiter, friendActionLimiter };
