import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import { validate } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  loginSchema,
  partnerApplySchema,
  recoveryRequestSchema,
  recoveryResetSchema,
  registerSchema,
} from '../validators/schemas.js';

export const authRouter = Router();

authRouter.post('/login', validate({ body: loginSchema }), asyncHandler(authController.login));
authRouter.post('/logout', asyncHandler(authController.logout));
authRouter.get('/me', asyncHandler(authController.me));
authRouter.post('/register', validate({ body: registerSchema }), asyncHandler(authController.register));
authRouter.post(
  '/partner-apply',
  validate({ body: partnerApplySchema }),
  asyncHandler(authController.partnerApply)
);
authRouter.post(
  '/recovery-request',
  validate({ body: recoveryRequestSchema }),
  asyncHandler(authController.recoveryRequest)
);
authRouter.post(
  '/recovery-reset',
  validate({ body: recoveryResetSchema }),
  asyncHandler(authController.recoveryReset)
);
