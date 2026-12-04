import type { Response } from 'express';
import type { AuthedRequest } from '../middlewares/auth.js';
import { notificationService } from '../services/notificationService.js';

export const notificationController = {
  async list(req: AuthedRequest, res: Response): Promise<void> {
    res.json(await notificationService.listForUser(req.authUser!));
  },

  async markRead(req: AuthedRequest, res: Response): Promise<void> {
    res.json(
      await notificationService.markRead(
        req.authUser!,
        String(req.params.id),
        Boolean(req.body?.acknowledge)
      )
    );
  },
};
