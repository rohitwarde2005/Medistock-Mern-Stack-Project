import type { Response } from 'express';
import type { AuthedRequest } from '../middlewares/auth.js';
import { adminService } from '../services/adminService.js';

export const adminController = {
  async dashboard(_req: AuthedRequest, res: Response): Promise<void> {
    res.json(await adminService.getDashboard());
  },

  async decideOrganization(req: AuthedRequest, res: Response): Promise<void> {
    res.json(
      await adminService.decideOrganization(
        String(req.params.id),
        req.authUser!,
        req.body.decision,
        req.body.reason
      )
    );
  },

  async createCatalog(req: AuthedRequest, res: Response): Promise<void> {
    const result = await adminService.createCatalogMedicine(req.authUser!, req.body);
    res.status(201).json(result);
  },

  async updateCatalog(req: AuthedRequest, res: Response): Promise<void> {
    res.json(await adminService.updateCatalogMedicine(String(req.params.id), req.authUser!, req.body));
  },

  async resolveIssue(req: AuthedRequest, res: Response): Promise<void> {
    res.json(
      await adminService.resolveIssue(
        String(req.params.id),
        req.authUser!,
        req.body.status,
        req.body.resolutionReason
      )
    );
  },
};
