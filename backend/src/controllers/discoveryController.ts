import type { Request, Response } from 'express';
import type { AuthedRequest } from '../middlewares/auth.js';
import { discoveryService } from '../services/discoveryService.js';

export const discoveryController = {
  async listMedicines(_req: Request, res: Response): Promise<void> {
    const result = await discoveryService.listActiveMedicines();
    res.json(result);
  },

  async search(req: AuthedRequest, res: Response): Promise<void> {
    const result = await discoveryService.search(
      {
        q: req.query.q as string | undefined,
        location: req.query.location as string | undefined,
        medicineId: req.query.medicineId as string | undefined,
        form: req.query.form as string | undefined,
        freshOnly: req.query.freshOnly === 'true',
        openOnly: req.query.openOnly === 'true',
        sort: req.query.sort as string | undefined,
      },
      req.authUser
    );
    res.json(result);
  },

  async getMedicine(req: Request, res: Response): Promise<void> {
    const result = await discoveryService.getMedicineDetails(String(req.params.id));
    res.json(result);
  },

  async getStore(req: Request, res: Response): Promise<void> {
    const result = await discoveryService.getStoreProfile(String(req.params.id));
    res.json(result);
  },

  async submitIssue(req: Request, res: Response): Promise<void> {
    const result = await discoveryService.submitIssue(req.body);
    if (result.deduplicated) {
      res.json(result);
      return;
    }
    res.status(201).json({ issue: result.issue });
  },
};
