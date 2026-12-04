import crypto from 'node:crypto';
import { EXPIRY_ALERT_DAYS } from '../constants/index.js';
import { getRepo } from '../repositories/index.js';
import type { Batch, StockMovement, StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { buildCsv } from '../utils/csv.js';
import { daysUntil, hoursSince, isBatchExpired, normalizeExpiryDate } from '../utils/date.js';
import { recordAudit } from './auditService.js';

export const inventoryService = {
  async getDashboard(tenantId: string) {
    const repo = getRepo();
    const [org, storeBatches, medicines, allSales, allBuyerPOs] = await Promise.all([
      repo.findOrganizationById(tenantId),
      repo.listBatchesByTenant(tenantId),
      repo.listMedicines(),
      repo.listSalesByTenant(tenantId),
      repo.listPurchaseOrdersByBuyer(tenantId),
    ]);

    if (!org) throw AppError.notFound('Store organization not found.');

    const sellableBatches = storeBatches.filter(
      (b) => b.status === 'sellable' && b.quantity > 0 && !isBatchExpired(b.expiryDate)
    );
    const expiringBatches = sellableBatches.filter((b) => daysUntil(b.expiryDate) <= EXPIRY_ALERT_DAYS);

    const lowStockAlerts: Array<{
      medicineId: string;
      medicineName: string;
      qty: number;
      threshold: number;
    }> = [];
    const medTotals = new Map<string, { qty: number; threshold: number }>();
    for (const b of sellableBatches) {
      const cur = medTotals.get(b.medicineId) || { qty: 0, threshold: b.threshold };
      cur.qty += b.quantity;
      cur.threshold = Math.max(cur.threshold, b.threshold);
      medTotals.set(b.medicineId, cur);
    }

    for (const [medicineId, stats] of medTotals.entries()) {
      if (stats.qty < stats.threshold) {
        const med = medicines.find((m) => m.id === medicineId);
        lowStockAlerts.push({
          medicineId,
          medicineName: med ? `${med.name} (${med.packSize})` : medicineId,
          qty: stats.qty,
          threshold: stats.threshold,
        });
      }
    }

    const nonVoidSales = allSales.filter((s) => s.status === 'finalized');
    const todayRevenue = nonVoidSales.reduce((s, inv) => s + inv.total, 0);
    const activePOs = allBuyerPOs.filter(
      (po) => !['received', 'cancelled', 'rejected'].includes(po.status)
    );

    return {
      organization: org,
      metrics: {
        todayRevenue,
        billCount: nonVoidSales.length,
        sellableBatchCount: sellableBatches.length,
        expiringCount: expiringBatches.length,
        activePoCount: activePOs.length,
        dispatchedPoCount: activePOs.filter((p) => p.status === 'dispatched').length,
        lastVerifiedHours: hoursSince(org.lastVerifiedAt),
      },
      expiringBatches: expiringBatches.map((b) => ({
        ...b,
        medicine: medicines.find((m) => m.id === b.medicineId),
        daysRemaining: daysUntil(b.expiryDate),
      })),
      lowStockAlerts,
      incomingOrders: activePOs,
    };
  },

  async getInventory(tenantId: string) {
    const repo = getRepo();
    const [rawBatches, allMedicines] = await Promise.all([
      repo.listBatchesByTenant(tenantId),
      repo.listMedicines(),
    ]);

    const batches = rawBatches
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
      .map((b) => ({
        ...b,
        medicine: allMedicines.find((m) => m.id === b.medicineId),
        daysToExpiry: daysUntil(b.expiryDate),
        isExpired: isBatchExpired(b.expiryDate),
      }));

    return {
      batches,
      medicines: allMedicines.filter((m) => m.status === 'active'),
    };
  },

  async createBatch(
    tenantId: string,
    actor: StoredUser,
    input: {
      medicineId: string;
      lotNumber: string;
      expiryDate: string;
      quantity: number;
      costPrice: number;
      sellingPrice: number;
      threshold?: number;
    }
  ) {
    const normalizedExpiry = normalizeExpiryDate(input.expiryDate);
    if (isBatchExpired(normalizedExpiry)) {
      throw AppError.badRequest('Expired batch cannot enter sellable stock (FR-INV-01).');
    }

    const repo = getRepo();
    const med = await repo.findMedicineById(input.medicineId);
    if (!med || med.status !== 'active') {
      throw AppError.notFound('Canonical medicine not found.');
    }

    const cleanLot = input.lotNumber.trim().toUpperCase();
    const existing = await repo.findBatchByTenantMedLot(tenantId, input.medicineId, cleanLot);
    if (existing) {
      throw AppError.conflict(
        `Batch ${cleanLot} already exists for this medicine. Edit or adjust the existing lot.`
      );
    }

    const now = new Date().toISOString();
    const batch: Batch = {
      id: `BAT-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
      tenantId,
      medicineId: input.medicineId,
      lotNumber: cleanLot,
      expiryDate: normalizedExpiry,
      quantity: input.quantity,
      quarantinedQuantity: 0,
      costPrice: input.costPrice,
      sellingPrice: input.sellingPrice,
      status: input.quantity > 0 ? 'sellable' : 'depleted',
      threshold: input.threshold ?? 25,
      updatedAt: now,
    };

    await repo.withTransaction(async () => {
      await repo.createBatch(batch);
      await repo.updateOrganization(tenantId, { lastVerifiedAt: now });

      if (input.quantity > 0) {
        await repo.createMovement({
          id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
          tenantId,
          batchId: batch.id,
          medicineId: med.id,
          medicineLabel: `${med.name} (${med.packSize})`,
          lotNumber: batch.lotNumber,
          expiryDate: batch.expiryDate,
          type: 'receipt',
          delta: input.quantity,
          balanceAfter: input.quantity,
          actorName: actor.name,
          actorRole: 'Owner',
          reason: 'Manual batch entry',
          referenceId: batch.id,
          timestamp: now,
        });
      }

      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'batch',
        batch.id,
        'batch_created',
        'success'
      );
    });

    return { batch };
  },

  async updateBatch(
    tenantId: string,
    batchId: string,
    input: {
      sellingPrice?: number;
      costPrice?: number;
      threshold?: number;
      expiryDate?: string;
    }
  ) {
    const repo = getRepo();
    const batch = await repo.findBatchByTenantAndId(tenantId, batchId);
    if (!batch) {
      throw AppError.forbidden('Batch not found in your store.');
    }

    const patch: Partial<Batch> = {};
    if (input.sellingPrice !== undefined) patch.sellingPrice = input.sellingPrice;
    if (input.costPrice !== undefined) patch.costPrice = input.costPrice;
    if (input.threshold !== undefined) patch.threshold = input.threshold;
    if (input.expiryDate) {
      const normalized = normalizeExpiryDate(input.expiryDate);
      if (isBatchExpired(normalized) && batch.status === 'sellable') {
        throw AppError.badRequest('Cannot set an expired date on a sellable batch.');
      }
      patch.expiryDate = normalized;
    }

    const now = new Date().toISOString();
    patch.updatedAt = now;

    const updated = await repo.withTransaction(async () => {
      const saved = await repo.updateBatchByTenant(tenantId, batchId, patch);
      await repo.updateOrganization(tenantId, { lastVerifiedAt: now });
      return saved;
    });

    return { batch: updated };
  },

  async adjustBatch(
    tenantId: string,
    batchId: string,
    actor: StoredUser,
    input: {
      action: 'reconcile' | 'quarantine' | 'dispose';
      quantity?: number;
      countedQuantity?: number;
      reason: string;
    }
  ) {
    const repo = getRepo();

    const updated = await repo.withTransaction(async () => {
      const batch = await repo.findBatchByTenantAndId(tenantId, batchId);
      if (!batch) {
        throw AppError.forbidden('Batch not found in your store.');
      }
      const med = await repo.findMedicineById(batch.medicineId);
      const now = new Date().toISOString();

      let delta = 0;
      let movementType: StockMovement['type'] = 'adjustment';
      const patch: Partial<Batch> = { updatedAt: now };

      if (input.action === 'reconcile') {
        const counted = Number(input.countedQuantity);
        if (Number.isNaN(counted) || counted < 0) {
          throw AppError.badRequest('Counted quantity must be non-negative.');
        }
        delta = counted - batch.quantity;
        patch.quantity = counted;
        if (counted === 0 && batch.status === 'sellable') patch.status = 'depleted';
        if (counted > 0 && !isBatchExpired(batch.expiryDate) && batch.status === 'depleted') {
          patch.status = 'sellable';
        }
        movementType = 'adjustment';
      } else if (input.action === 'quarantine') {
        const moveQty = Number(input.quantity);
        if (Number.isNaN(moveQty) || moveQty <= 0 || moveQty > batch.quantity) {
          throw AppError.badRequest('Invalid quantity to quarantine.');
        }
        const nextQty = batch.quantity - moveQty;
        patch.quantity = nextQty;
        patch.quarantinedQuantity = batch.quarantinedQuantity + moveQty;
        if (nextQty === 0) patch.status = 'quarantined';
        delta = -moveQty;
        movementType = 'quarantine';
      } else {
        const disposeQty = batch.quarantinedQuantity > 0 ? batch.quarantinedQuantity : batch.quantity;
        if (batch.quarantinedQuantity > 0) {
          patch.quarantinedQuantity = 0;
          patch.quantity = batch.quantity;
        } else {
          patch.quantity = 0;
        }
        if ((patch.quantity ?? batch.quantity) === 0) patch.status = 'disposed';
        delta = -disposeQty;
        movementType = 'disposal';
      }

      const savedBatch = await repo.updateBatchByTenant(tenantId, batchId, patch);
      await repo.updateOrganization(tenantId, { lastVerifiedAt: now });

      await repo.createMovement({
        id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
        tenantId,
        batchId: batch.id,
        medicineId: batch.medicineId,
        medicineLabel: med ? `${med.name} (${med.packSize})` : batch.medicineId,
        lotNumber: batch.lotNumber,
        expiryDate: batch.expiryDate,
        type: movementType,
        delta,
        balanceAfter: savedBatch!.quantity,
        actorName: actor.name,
        actorRole: 'Owner',
        reason: input.reason.trim(),
        referenceId: `${input.action.toUpperCase()}-${Date.now().toString().slice(-4)}`,
        timestamp: now,
      });

      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'batch',
        batch.id,
        `batch_${input.action}`,
        'success',
        input.reason.trim()
      );

      return savedBatch;
    });

    return { batch: updated };
  },

  async listMovements(tenantId: string) {
    const movements = await getRepo().listMovementsByTenant(tenantId);
    return { movements };
  },

  async exportMovementsCsv(tenantId: string, filters: { type?: string; q?: string }): Promise<string> {
    const movements = await getRepo().listMovementsByTenant(tenantId);
    const typeFilter = filters.type || 'all';
    const q = (filters.q || '').trim().toLowerCase();

    const rows = movements
      .filter((m) => typeFilter === 'all' || m.type === typeFilter)
      .filter(
        (m) =>
          !q ||
          m.medicineLabel.toLowerCase().includes(q) ||
          m.lotNumber.toLowerCase().includes(q) ||
          m.referenceId.toLowerCase().includes(q)
      )
      .map((m) => [
        m.id,
        m.timestamp,
        m.type,
        m.medicineLabel,
        m.lotNumber,
        m.delta,
        m.balanceAfter,
        m.actorName,
        m.reason,
        m.referenceId,
      ]);

    return buildCsv(
      ['Movement ID', 'Timestamp', 'Type', 'Medicine', 'Lot', 'Delta', 'Balance After', 'Actor', 'Reason', 'Reference'],
      rows
    );
  },
};
