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
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get('/csrf', asyncHandler(getCsrfToken));
router.get('/me', asyncHandler(getMe));
router.post('/register', authRateLimiter, validateRegistration, asyncHandler(register));
router.post('/login', authRateLimiter, validateLogin, asyncHandler(login));
router.post('/logout', asyncHandler(logout));
router.post('/forgot-password', authRateLimiter, asyncHandler(forgotPassword));
router.post('/reset-password', authRateLimiter, asyncHandler(resetPassword));

export default router;
