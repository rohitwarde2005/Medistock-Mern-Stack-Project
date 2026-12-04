import { Router } from 'express';
import { notificationController } from '../controllers/notificationController.js';
import { requireAuth } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const notificationRouter = Router();

notificationRouter.use(requireAuth());

notificationRouter.get('/', asyncHandler(notificationController.list));
notificationRouter.post('/:id/read', asyncHandler(notificationController.markRead));
