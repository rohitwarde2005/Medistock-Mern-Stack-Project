import crypto from 'node:crypto';
import { getRepo } from '../repositories/index.js';
import type { Batch, GoodsReceipt, PurchaseOrder, StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { isBatchExpired, normalizeExpiryDate } from '../utils/date.js';
import { recordAudit } from './auditService.js';

export const procurementService = {
  async listSuppliers() {
    const repo = getRepo();
    const [suppliers, allOffers] = await Promise.all([
      repo.listOrganizations({ type: 'wholesaler', status: 'approved' }),
      repo.listOffers({ status: 'active' }),
    ]);
    const approvedIds = new Set(suppliers.map((s) => s.id));
    const offers = allOffers.filter((o) => approvedIds.has(o.wholesalerId));
    return { suppliers, offers };
  },

  async listOrders(tenantId: string) {
    const orders = await getRepo().listPurchaseOrdersByBuyer(tenantId);
    return { orders };
  },

  async createOrder(
    tenantId: string,
    actor: StoredUser,
    input: {
      supplierTenantId: string;
      lines: Array<{ offerId: string; quantity: number }>;
      submitNow?: boolean;
      idempotencyKey?: string;
    }
  ) {
    const repo = getRepo();
    const key = (input.idempotencyKey || `po-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).trim();

    const preExisting = await repo.findPurchaseOrderByIdempotency(tenantId, key);
    if (preExisting) {
      return { order: preExisting, deduplicated: true };
    }

    const [buyer, supplier, activeOffers] = await Promise.all([
      repo.findOrganizationById(tenantId),
      repo.findOrganizationById(input.supplierTenantId),
      repo.listOffers({ wholesalerId: input.supplierTenantId, status: 'active' }),
    ]);

    if (!buyer) throw AppError.notFound('Buyer store not found.');
    if (!supplier || supplier.type !== 'wholesaler' || supplier.status !== 'approved') {
      throw AppError.badRequest('Selected wholesaler is not approved or unavailable.');
    }

    const poLines = input.lines.map((item) => {
      const offer = activeOffers.find((o) => o.id === item.offerId);
      if (!offer) {
        throw AppError.badRequest('One or more supplier catalog offers are inactive or invalid.');
      }
      if (item.quantity < offer.minOrderQty) {
        throw AppError.badRequest(
          `${offer.medicineName} requires minimum order quantity of ${offer.minOrderQty}.`
        );
      }
      return {
        offerId: offer.id,
        medicineId: offer.medicineId,
        medicineName: offer.medicineName,
        packSize: offer.packSize,
        requestedQty: item.quantity,
        agreedQty: item.quantity,
        unitPrice: offer.bulkPrice,
        receivedAcceptedQty: 0,
        receivedDisputedQty: 0,
      };
    });

    const now = new Date().toISOString();
    const submitNow = input.submitNow !== false;
    const status = submitNow ? 'submitted' : 'draft';
    const order: PurchaseOrder = {
      id: `PO-${Math.floor(4430 + Math.random() * 5000)}-${crypto.randomBytes(1).toString('hex')}`,
      buyerTenantId: tenantId,
      buyerName: buyer.name,
      supplierTenantId: supplier.id,
      supplierName: supplier.name,
      status,
      termsVersion: 1,
      lines: poLines,
      totalAmount: Math.round(poLines.reduce((s, l) => s + l.requestedQty * l.unitPrice, 0) * 100) / 100,
      history: [
        {
          status,
          actor: `${actor.name} (Store)`,
          note: submitNow ? 'Purchase order submitted to wholesaler' : 'Saved as draft PO',
          timestamp: now,
        },
      ],
      idempotencyKey: key,
      createdAt: now,
      updatedAt: now,
    };

    const created = await repo.createPurchaseOrder(order);

    if (submitNow) {
      try {
        await repo.createNotification({
          id: `NTF-${Date.now()}-${crypto.randomBytes(1).toString('hex')}`,
          recipientScope: 'tenant',
          recipientId: supplier.id,
          category: 'po',
          title: `New incoming ${order.id} from ${buyer.name}`,
          message: `${order.lines.length} line(s) totaling ₹${order.totalAmount.toFixed(2)}.`,
          read: false,
          acknowledged: false,
          createdAt: now,
        });
      } catch {
        // Non-critical notification failure
      }
    }

    return { order: created, deduplicated: false };
  },

  async acceptRevision(tenantId: string, poId: string, actor: StoredUser) {
    const repo = getRepo();

    const updated = await repo.withTransaction(async () => {
      const order = await repo.findPurchaseOrderByBuyerAndId(tenantId, poId);
      if (!order) throw AppError.notFound('Purchase order not found.');
      if (order.status !== 'revised') {
        throw AppError.badRequest('Only revised orders can be accepted by buyer.');
      }

      const now = new Date().toISOString();
      for (const line of order.lines) {
        const reserved = await repo.atomicReserveOffer(
          line.offerId,
          order.supplierTenantId,
          line.agreedQty,
          now
        );
        if (!reserved) {
          throw AppError.conflict(`Supplier stock insufficient for ${line.medicineName}.`);
        }
      }

      order.status = 'accepted';
      order.updatedAt = now;
      order.history.push({
        status: 'accepted',
        actor: `${actor.name} (Store)`,
        note: 'Store accepted revised PO terms; supplier quantity reserved',
        timestamp: now,
      });

      await repo.savePurchaseOrder(order);
      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'purchase_order',
        order.id,
        'po_revision_accepted',
        'success'
      );
      return order;
    });

    return { order: updated };
  },

  async cancelOrder(tenantId: string, poId: string, actor: StoredUser, reason?: string) {
    const repo = getRepo();

    const updated = await repo.withTransaction(async () => {
      const order = await repo.findPurchaseOrderByBuyerAndId(tenantId, poId);
      if (!order) throw AppError.notFound('Purchase order not found.');
      if (['dispatched', 'partially_received', 'received', 'discrepancy', 'cancelled'].includes(order.status)) {
        throw AppError.badRequest('Cannot cancel PO after dispatch; use discrepancy workflow.');
      }

      const now = new Date().toISOString();
      if (order.status === 'accepted') {
        for (const line of order.lines) {
          await repo.atomicReleaseOfferReservation(
            line.offerId,
            order.supplierTenantId,
            line.agreedQty,
            true,
            now
          );
        }
      }

      order.status = 'cancelled';
      order.updatedAt = now;
      order.history.push({
        status: 'cancelled',
        actor: `${actor.name} (Store)`,
        note: String(reason || 'Cancelled by store before dispatch'),
        timestamp: now,
      });

      await repo.savePurchaseOrder(order);
      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'purchase_order',
        order.id,
        'po_cancelled',
        'success',
        reason
      );
      return order;
    });

    return { order: updated };
  },

  async receiveGoods(
    tenantId: string,
    poId: string,
    actor: StoredUser,
    input: {
      lines: Array<{
        medicineId: string;
        lotNumber?: string;
        expiryDate: string;
        acceptedQty: number;
        disputedQty: number;
        sellingPrice?: number;
      }>;
      note?: string;
      settlementReference?: string;
      idempotencyKey?: string;
    }
  ) {
    const repo = getRepo();
    const key = (input.idempotencyKey || `rcp-${poId}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).trim();

    const preExistingReceipt = await repo.findReceiptByIdempotency(tenantId, key);
    if (preExistingReceipt) {
      const order = await repo.findPurchaseOrderByBuyerAndId(tenantId, poId);
      return { receipt: preExistingReceipt, order: order!, deduplicated: true };
    }

    return repo.withTransaction(async () => {
      const existingReceipt = await repo.findReceiptByIdempotency(tenantId, key);
      if (existingReceipt) {
        const order = await repo.findPurchaseOrderByBuyerAndId(tenantId, poId);
        return { receipt: existingReceipt, order: order!, deduplicated: true };
      }

      const order = await repo.findPurchaseOrderByBuyerAndId(tenantId, poId);
      if (!order) throw AppError.notFound('Purchase order not found.');

      if (!['dispatched', 'partially_received'].includes(order.status)) {
        throw AppError.badRequest('Goods receipt requires PO to be in dispatched status.');
      }

      const now = new Date().toISOString();
      const receiptLines: GoodsReceipt['lines'] = [];

      for (const rLine of input.lines) {
        const poLine = order.lines.find((l) => l.medicineId === rLine.medicineId);
        if (!poLine) {
          throw AppError.badRequest(`Medicine ${rLine.medicineId} is not part of this PO.`);
        }
        const acceptedQty = Number(rLine.acceptedQty || 0);
        const disputedQty = Number(rLine.disputedQty || 0);
        if (acceptedQty < 0 || disputedQty < 0 || acceptedQty + disputedQty <= 0) {
          throw AppError.badRequest('Accepted or disputed quantity must be positive.');
        }
        const remaining = poLine.agreedQty - poLine.receivedAcceptedQty - poLine.receivedDisputedQty;
        if (acceptedQty + disputedQty > remaining) {
          throw AppError.badRequest(
            `Receipt exceeds remaining agreed quantity (${remaining}) for ${poLine.medicineName}.`
          );
        }

        const normalizedExpiry = normalizeExpiryDate(rLine.expiryDate);
        if (isBatchExpired(normalizedExpiry)) {
          throw AppError.badRequest(`Cannot receive expired lot for ${poLine.medicineName}.`);
        }

        const lotNumber = String(
          rLine.lotNumber || `LOT-${Date.now().toString().slice(-5)}`
        )
          .trim()
          .toUpperCase();
        const sellingPrice = Number(rLine.sellingPrice || Math.round(poLine.unitPrice * 1.32));

        poLine.receivedAcceptedQty += acceptedQty;
        poLine.receivedDisputedQty += disputedQty;

        await repo.atomicReleaseOfferReservation(
          poLine.offerId,
          order.supplierTenantId,
          acceptedQty + disputedQty,
          false,
          now
        );

        // Merge into existing lot if same lot arrives across partial shipments
        const existingBatch = await repo.findBatchByTenantMedLot(tenantId, poLine.medicineId, lotNumber);
        let batchId: string;
        let balanceAfter: number;

        if (existingBatch) {
          const nextQty = existingBatch.quantity + acceptedQty;
          const nextQuarantine = existingBatch.quarantinedQuantity + disputedQty;
          const nextStatus: Batch['status'] =
            nextQty > 0 ? 'sellable' : nextQuarantine > 0 ? 'quarantined' : existingBatch.status;
          const updatedBatch = await repo.updateBatchByTenant(tenantId, existingBatch.id, {
            quantity: nextQty,
            quarantinedQuantity: nextQuarantine,
            status: nextStatus,
            sellingPrice,
            costPrice: poLine.unitPrice,
            updatedAt: now,
          });
          batchId = existingBatch.id;
          balanceAfter = updatedBatch!.quantity;
        } else {
          const newBatch: Batch = {
            id: `BAT-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId,
            medicineId: poLine.medicineId,
            lotNumber,
            expiryDate: normalizedExpiry,
            quantity: acceptedQty,
            quarantinedQuantity: disputedQty,
            costPrice: poLine.unitPrice,
            sellingPrice,
            status: acceptedQty > 0 ? 'sellable' : 'quarantined',
            threshold: 25,
            updatedAt: now,
          };
          await repo.createBatch(newBatch);
          batchId = newBatch.id;
          balanceAfter = acceptedQty;
        }

        if (acceptedQty > 0) {
          await repo.createMovement({
            id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId,
            batchId,
            medicineId: poLine.medicineId,
            medicineLabel: `${poLine.medicineName} (${poLine.packSize})`,
            lotNumber,
            expiryDate: normalizedExpiry,
            type: 'receipt',
            delta: acceptedQty,
            balanceAfter,
            actorName: actor.name,
            actorRole: 'Owner',
            reason: `${order.id} · ${order.supplierName}`,
            referenceId: order.id,
            timestamp: now,
            idempotencyKey: key,
          });
        }

        if (disputedQty > 0) {
          await repo.createMovement({
            id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId,
            batchId,
            medicineId: poLine.medicineId,
            medicineLabel: `${poLine.medicineName} (${poLine.packSize})`,
            lotNumber,
            expiryDate: normalizedExpiry,
            type: 'quarantine',
            delta: disputedQty,
            balanceAfter,
            actorName: actor.name,
            actorRole: 'Owner',
            reason: `Disputed/damaged on ${order.id} receipt · Quarantined`,
            referenceId: order.id,
            timestamp: now,
            idempotencyKey: key,
          });
        }

        receiptLines.push({
          medicineId: poLine.medicineId,
          medicineName: poLine.medicineName,
          lotNumber,
          expiryDate: normalizedExpiry,
          acceptedQty,
          disputedQty,
          costPrice: poLine.unitPrice,
          sellingPrice,
        });
      }

      const allDone = order.lines.every(
        (l) => l.receivedAcceptedQty + l.receivedDisputedQty >= l.agreedQty
      );
      const hasDispute = order.lines.some((l) => l.receivedDisputedQty > 0);
      order.status = allDone ? (hasDispute ? 'discrepancy' : 'received') : 'partially_received';
      if (input.settlementReference) order.settlementReference = input.settlementReference.trim();
      order.updatedAt = now;
      order.history.push({
        status: order.status,
        actor: `${actor.name} (Store)`,
        note: String(input.note || 'Batch-level goods receipt recorded'),
        timestamp: now,
      });

      const receipt: GoodsReceipt = {
        id: `RCP-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
        poId: order.id,
        buyerTenantId: tenantId,
        supplierTenantId: order.supplierTenantId,
        lines: receiptLines,
        note: String(input.note || ''),
        idempotencyKey: key,
        createdAt: now,
      };

      await repo.savePurchaseOrder(order);
      await repo.createReceipt(receipt);
      await repo.updateOrganization(tenantId, { lastVerifiedAt: now });
      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'goods_receipt',
        receipt.id,
        'po_goods_received',
        'success'
      );

      return { receipt, order, deduplicated: false };
    });
  },
};
