import type { Response } from 'express';
import type { AuthedRequest } from '../middlewares/auth.js';
import { enforceTenantBoundary } from '../middlewares/tenant.js';
import { wholesalerService } from '../services/wholesalerService.js';

export const wholesalerController = {
  async dashboard(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await wholesalerService.getDashboard(tenantId));
  },

  async createOffer(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    const result = await wholesalerService.createOffer(tenantId, req.body);
    res.status(201).json(result);
  },

  async updateOffer(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(await wholesalerService.updateOffer(tenantId, String(req.params.id), req.body));
  },

  async decideOrder(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(
      await wholesalerService.decideOrder(tenantId, String(req.params.id), req.authUser!, req.body)
    );
  },

  async dispatchOrder(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(
      await wholesalerService.dispatchOrder(
        tenantId,
        String(req.params.id),
        req.authUser!,
        req.body?.dispatchNote
      )
    );
  },
};
