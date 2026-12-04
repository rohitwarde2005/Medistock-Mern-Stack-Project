import type { Response } from 'express';
import type { AuthedRequest } from '../middlewares/auth.js';
import { patientService } from '../services/patientService.js';

export const patientController = {
  async dashboard(req: AuthedRequest, res: Response): Promise<void> {
    const result = await patientService.getDashboard(req.authUser!);
    res.json(result);
  },

  async updatePreferences(req: AuthedRequest, res: Response): Promise<void> {
    const result = await patientService.updatePreferences(req.authUser!, req.body);
    res.json(result);
  },

  async toggleFavorite(req: AuthedRequest, res: Response): Promise<void> {
    const result = await patientService.toggleFavorite(req.authUser!, req.body.kind, req.body.id);
    res.json(result);
  },

  async requestDeletion(req: AuthedRequest, res: Response): Promise<void> {
    const result = await patientService.requestDeletion(req.authUser!);
    res.json(result);
  },
};
