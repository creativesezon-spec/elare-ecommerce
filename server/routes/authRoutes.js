import { Router } from 'express';
import {
  forgotPassword,
  getCsrfToken,
  getMe,
  login,
  logout,
  register,
  resetPassword,
} from '../controllers/authController.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validateLogin, validateRegistration } from '../middleware/validation.js';

const router = Router();

router.get('/csrf', getCsrfToken);
router.get('/me', getMe);
router.post('/register', authRateLimiter, validateRegistration, register);
router.post('/login', authRateLimiter, validateLogin, login);
router.post('/logout', logout);
router.post('/forgot-password', authRateLimiter, forgotPassword);
router.post('/reset-password', authRateLimiter, resetPassword);

export default router;
