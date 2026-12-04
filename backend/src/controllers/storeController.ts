import type { Response } from 'express';
import type { AuthedRequest } from '../middlewares/auth.js';
import { enforceTenantBoundary } from '../middlewares/tenant.js';
import { forecastService } from '../services/forecastService.js';
import { inventoryService } from '../services/inventoryService.js';
import { procurementService } from '../services/procurementService.js';
import { salesService } from '../services/salesService.js';
import { storeSettingsService } from '../services/storeSettingsService.js';

export const storeController = {
  async dashboard(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await inventoryService.getDashboard(tenantId));
  },

  async inventory(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await inventoryService.getInventory(tenantId));
  },

  async createBatch(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    const result = await inventoryService.createBatch(tenantId, req.authUser!, req.body);
    res.status(201).json(result);
  },

  async updateBatch(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(await inventoryService.updateBatch(tenantId, String(req.params.id), req.body));
  },

  async adjustBatch(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(
      await inventoryService.adjustBatch(tenantId, String(req.params.id), req.authUser!, req.body)
    );
  },

  async movements(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await inventoryService.listMovements(tenantId));
  },

  async exportMovementsCsv(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    const csv = await inventoryService.exportMovementsCsv(tenantId, {
      type: req.query.type as string | undefined,
      q: req.query.q as string | undefined,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medistock-batch-movements.csv"');
    res.send(csv);
  },

  async listSales(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(
      await salesService.listSales(tenantId, {
        from: req.query.from as string | undefined,
        to: req.query.to as string | undefined,
        status: req.query.status as string | undefined,
        q: req.query.q as string | undefined,
      })
    );
  },

  async exportSalesCsv(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    const csv = await salesService.exportSalesCsv(tenantId, {
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
      status: req.query.status as string | undefined,
      q: req.query.q as string | undefined,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medistock-sales-history.csv"');
    res.send(csv);
  },

  async createSale(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    const result = await salesService.createSale(tenantId, req.authUser!, req.body);
    if (result.deduplicated) {
      res.json({ invoice: result.invoice, deduplicated: true });
      return;
    }
    if (result.isDraft) {
      res.status(202).json({ invoice: result.invoice, message: result.message });
      return;
    }
    res.status(201).json({ invoice: result.invoice });
  },

  async reverseSale(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(
      await salesService.reverseSale(
        tenantId,
        String(req.params.id),
        req.authUser!,
        req.body.reason
      )
    );
  },

  async analytics(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await forecastService.getStoreAnalytics(tenantId));
  },

  async suppliers(req: AuthedRequest, res: Response): Promise<void> {
    await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await procurementService.listSuppliers());
  },

  async listOrders(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await procurementService.listOrders(tenantId));
  },

  async createOrder(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    const result = await procurementService.createOrder(tenantId, req.authUser!, req.body);
    if (result.deduplicated) {
      res.json({ order: result.order, deduplicated: true });
      return;
    }
    res.status(201).json({ order: result.order });
  },

  async acceptRevision(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(
      await procurementService.acceptRevision(tenantId, String(req.params.id), req.authUser!)
    );
  },

  async cancelOrder(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(
      await procurementService.cancelOrder(
        tenantId,
        String(req.params.id),
        req.authUser!,
        req.body?.reason
      )
    );
  },

  async receiveGoods(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    const result = await procurementService.receiveGoods(
      tenantId,
      String(req.params.id),
      req.authUser!,
      req.body
    );
    if (result.deduplicated) {
      res.json(result);
      return;
    }
    res.status(201).json({ receipt: result.receipt, order: result.order });
  },

  async listStaff(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.query.tenantId as string | undefined);
    res.json(await storeSettingsService.listStaff(tenantId));
  },

  async inviteStaff(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    const result = await storeSettingsService.inviteStaff(tenantId, req.authUser!, req.body);
    res.status(201).json(result);
  },

  async updateStaffStatus(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(
      await storeSettingsService.updateStaffStatus(
        tenantId,
        String(req.params.id),
        req.authUser!,
        req.body.status
      )
    );
  },

  async updateSettings(req: AuthedRequest, res: Response): Promise<void> {
    const tenantId = await enforceTenantBoundary(req, req.body?.tenantId);
    res.json(await storeSettingsService.updateSettings(tenantId, req.authUser!, req.body));
  },
};
