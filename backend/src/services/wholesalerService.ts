import crypto from 'node:crypto';
import { getRepo } from '../repositories/index.js';
import type { StoredUser, SupplierOffer } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { recordAudit } from './auditService.js';

export const wholesalerService = {
  async getDashboard(tenantId: string) {
    const repo = getRepo();
    const [org, offers, orders, medicines] = await Promise.all([
      repo.findOrganizationById(tenantId),
      repo.listOffers({ wholesalerId: tenantId }),
      repo.listPurchaseOrdersBySupplier(tenantId),
      repo.listMedicines({ status: 'active' }),
    ]);

    if (!org) throw AppError.notFound('Wholesaler organization not found.');

    return {
      organization: org,
      metrics: {
        activeOffers: offers.filter((o) => o.status === 'active').length,
        pendingDecision: orders.filter((p) => p.status === 'submitted').length,
        readyToDispatch: orders.filter((p) => p.status === 'accepted').length,
        dispatchedCount: orders.filter((p) => p.status === 'dispatched').length,
        totalAssignedValue: orders
          .filter((p) => !['rejected', 'cancelled'].includes(p.status))
          .reduce((s, o) => s + o.totalAmount, 0),
      },
      offers,
      orders,
      medicines,
    };
  },

  async createOffer(
    tenantId: string,
    input: {
      medicineId: string;
      bulkPrice: number;
      availableQty: number;
      minOrderQty: number;
      leadTimeDays: number;
    }
  ) {
    const repo = getRepo();
    const [org, med] = await Promise.all([
      repo.findOrganizationById(tenantId),
      repo.findMedicineById(input.medicineId),
    ]);

    if (!org) throw AppError.notFound('Wholesaler organization not found.');
    if (!med || med.status !== 'active') throw AppError.notFound('Canonical medicine not found.');

    const offer: SupplierOffer = {
      id: `OFR-${Date.now().toString().slice(-4)}-${crypto.randomBytes(1).toString('hex')}`,
      wholesalerId: tenantId,
      wholesalerName: org.name,
      wholesalerCity: org.city,
      medicineId: med.id,
      medicineName: med.name,
      packSize: med.packSize,
      bulkPrice: input.bulkPrice,
      availableQty: input.availableQty,
      reservedQty: 0,
      minOrderQty: input.minOrderQty,
      leadTimeDays: input.leadTimeDays,
      status: 'active',
      updatedAt: new Date().toISOString(),
    };

    const created = await repo.createOffer(offer);
    return { offer: created };
  },

  async updateOffer(
    tenantId: string,
    offerId: string,
    input: {
      bulkPrice?: number;
      availableQty?: number;
      minOrderQty?: number;
      leadTimeDays?: number;
      status?: 'active' | 'inactive';
    }
  ) {
    const repo = getRepo();
    const existing = await repo.findOfferByWholesalerAndId(tenantId, offerId);
    if (!existing) throw AppError.notFound('Catalog offer not found.');

    const patch: Partial<SupplierOffer> = { updatedAt: new Date().toISOString() };
    if (input.bulkPrice !== undefined) patch.bulkPrice = input.bulkPrice;
    if (input.availableQty !== undefined) patch.availableQty = input.availableQty;
    if (input.minOrderQty !== undefined) patch.minOrderQty = input.minOrderQty;
    if (input.leadTimeDays !== undefined) patch.leadTimeDays = input.leadTimeDays;
    if (input.status !== undefined) patch.status = input.status;

    const updated = await repo.updateOfferByWholesaler(tenantId, offerId, patch);
    return { offer: updated };
  },

  async decideOrder(
    tenantId: string,
    poId: string,
    actor: StoredUser,
    input: {
      decision: 'accept' | 'reject' | 'revise';
      note?: string;
      revisedLines?: Array<{ medicineId: string; agreedQty?: number; unitPrice?: number }>;
    }
  ) {
    const repo = getRepo();

    const updatedOrder = await repo.withTransaction(async () => {
      const order = await repo.findPurchaseOrderBySupplierAndId(tenantId, poId);
      if (!order) throw AppError.notFound('Assigned purchase order not found.');
      if (order.status !== 'submitted') {
        throw AppError.badRequest('Only submitted orders can be decided.');
      }

      const now = new Date().toISOString();

      if (input.decision === 'reject') {
        order.status = 'rejected';
        order.updatedAt = now;
        order.history.push({
          status: 'rejected',
          actor: `${actor.name} (Wholesaler)`,
          note: String(input.note || 'Rejected by wholesaler'),
          timestamp: now,
        });
      } else if (input.decision === 'revise') {
        if (Array.isArray(input.revisedLines)) {
          for (const rev of input.revisedLines) {
            const line = order.lines.find((l) => l.medicineId === rev.medicineId);
            if (line) {
              if (rev.agreedQty !== undefined) line.agreedQty = rev.agreedQty;
              if (rev.unitPrice !== undefined) line.unitPrice = rev.unitPrice;
            }
          }
        }
        order.termsVersion += 1;
        order.totalAmount =
          Math.round(order.lines.reduce((s, l) => s + l.agreedQty * l.unitPrice, 0) * 100) / 100;
        order.status = 'revised';
        order.updatedAt = now;
        order.history.push({
          status: 'revised',
          actor: `${actor.name} (Wholesaler)`,
          note: String(input.note || 'Proposed revised quantity/price terms — awaiting buyer confirmation'),
          timestamp: now,
        });
      } else {
        for (const line of order.lines) {
          const reserved = await repo.atomicReserveOffer(
            line.offerId,
            tenantId,
            line.agreedQty,
            now
          );
          if (!reserved) {
            throw AppError.conflict(
              `Insufficient available wholesaler stock to reserve ${line.medicineName}.`
            );
          }
        }
        order.status = 'accepted';
        order.updatedAt = now;
        order.history.push({
          status: 'accepted',
          actor: `${actor.name} (Wholesaler)`,
          note: String(input.note || 'Accepted and quantity reserved atomically'),
          timestamp: now,
        });
      }

      await repo.savePurchaseOrder(order);
      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'purchase_order',
        order.id,
        `po_${input.decision}`,
        'success',
        input.note
      );
      return order;
    });

    if (input.decision === 'accept') {
      try {
        await repo.createNotification({
          id: `NTF-${Date.now()}-${crypto.randomBytes(1).toString('hex')}`,
          recipientScope: 'tenant',
          recipientId: updatedOrder.buyerTenantId,
          category: 'po',
          title: `${updatedOrder.id} accepted by ${updatedOrder.supplierName}`,
          message: 'Supplier reserved stock and is preparing dispatch.',
          read: false,
          acknowledged: false,
          createdAt: updatedOrder.updatedAt,
        });
      } catch {
        // Non-critical notification failure
      }
    }

    return { order: updatedOrder };
  },

  async dispatchOrder(tenantId: string, poId: string, actor: StoredUser, dispatchNote?: string) {
    const repo = getRepo();
    const order = await repo.findPurchaseOrderBySupplierAndId(tenantId, poId);
    if (!order) throw AppError.notFound('Purchase order not found.');
    if (order.status !== 'accepted') {
      throw AppError.badRequest('Dispatch is only permitted after PO acceptance (FR-PO-04).');
    }

    const now = new Date().toISOString();
    order.status = 'dispatched';
    order.dispatchNote = String(dispatchNote || 'Dispatched from depot').trim();
    order.updatedAt = now;
    order.history.push({
      status: 'dispatched',
      actor: `${actor.name} (Wholesaler)`,
      note: order.dispatchNote,
      timestamp: now,
    });

    await repo.savePurchaseOrder(order);
    await recordAudit(
      { id: actor.id, name: actor.name, role: actor.role, tenantId },
      'purchase_order',
      order.id,
      'po_dispatched',
      'success',
      order.dispatchNote
    );

    try {
      await repo.createNotification({
        id: `NTF-${Date.now()}-${crypto.randomBytes(1).toString('hex')}`,
        recipientScope: 'tenant',
        recipientId: order.buyerTenantId,
        category: 'po',
        title: `${order.id} dispatched by ${order.supplierName}`,
        message: `${order.dispatchNote}. Ready for batch receipt.`,
        read: false,
        acknowledged: false,
        createdAt: now,
      });
    } catch {
      // Non-critical notification failure
    }

    return { order };
  },
};
