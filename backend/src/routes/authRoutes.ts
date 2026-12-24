import { Router } from 'express';
import {
  login,
  logout,
  me,
  googleAuth,
  googleCallback,
  googleVerifyCredential,
  googleVerifyAdminCredential,
  customerMe,
  customerLogout,
  customerLogin,
  customerRegister,
} from '../controllers/authController.js';
import { createRateLimitMiddleware } from '../auth/rateLimiter.js';

const router = Router();

const oauthLimiter = createRateLimitMiddleware({
  prefix: 'oauth_flow',
  maxRequests: 30,
  windowMs: 15 * 60 * 1000,
  message: 'Too many authentication attempts. Please wait a few minutes.',
});

const registerBurstLimiter = createRateLimitMiddleware({
  prefix: 'customer_register_burst',
  maxRequests: 12,
  windowMs: 15 * 60 * 1000,
  message: 'Too many registration attempts. Please wait a few minutes.',
});

// Admin Authentication
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', me);
router.post('/google/verify-admin', oauthLimiter, googleVerifyAdminCredential);

// Customer Google OAuth 2.0
router.get('/google', oauthLimiter, googleAuth);
router.get('/google/callback', oauthLimiter, googleCallback);
router.post('/google/verify', oauthLimiter, googleVerifyCredential);

// Customer Session & Direct Authentication Management
router.post('/customer/login', customerLogin);
router.post('/customer/register', registerBurstLimiter, customerRegister);
router.get('/customer/me', customerMe);
router.post('/customer/logout', customerLogout);

export default router;
