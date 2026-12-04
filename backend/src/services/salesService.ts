import crypto from 'node:crypto';
import { getRepo } from '../repositories/index.js';
import type { Batch, CanonicalMedicine, SaleInvoice, StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { buildCsv } from '../utils/csv.js';
import { todayIsoDate } from '../utils/date.js';
import { recordAudit } from './auditService.js';

export interface SalesFilterOptions {
  from?: string;
  to?: string;
  status?: string;
  q?: string;
}

function filterSales(sales: SaleInvoice[], filters?: SalesFilterOptions): SaleInvoice[] {
  if (!filters) return sales;
  const from = filters.from?.trim();
  const to = filters.to?.trim();
  const status = filters.status?.trim();
  const q = filters.q?.trim().toLowerCase();

  return sales.filter((s) => {
    const datePart = s.createdAt.slice(0, 10);
    if (from && datePart < from) return false;
    if (to && datePart > to) return false;
    if (status && status !== 'all' && s.status !== status) return false;
    if (q) {
      const hay = `${s.id} ${s.cashierName} ${s.paymentMode} ${s.lines.map((l) => l.medicineName).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export const salesService = {
  async listSales(tenantId: string, filters?: SalesFilterOptions) {
    const sales = filterSales(await getRepo().listSalesByTenant(tenantId), filters);
    return { sales };
  },

  async exportSalesCsv(tenantId: string, filters?: SalesFilterOptions): Promise<string> {
    const sales = filterSales(await getRepo().listSalesByTenant(tenantId), filters);
    const rows = sales.map((s) => [
      s.id,
      s.createdAt,
      s.status,
      s.paymentMode.toUpperCase(),
      s.paymentStatus,
      s.paymentReference || '',
      s.total.toFixed(2),
      s.cashierName,
      s.pharmacistVerifiedBy || 'N/A',
    ]);

    return buildCsv(
      [
        'Invoice ID',
        'Timestamp',
        'Status',
        'Payment Mode',
        'Payment Status',
        'Reference',
        'Total INR',
        'Cashier',
        'Pharmacist Check',
      ],
      rows
    );
  },

  async createSale(
    tenantId: string,
    actor: StoredUser,
    input: {
      items: Array<{ medicineId: string; quantity: number }>;
      discount?: number;
      paymentMode: 'cash' | 'upi';
      paymentStatus?: 'confirmed' | 'pending' | 'failed';
      paymentReference?: string;
      offlineRxConfirmed?: boolean;
      pharmacistVerifiedBy?: string;
      idempotencyKey?: string;
    }
  ): Promise<{ invoice: SaleInvoice; deduplicated: boolean; isDraft: boolean; message?: string }> {
    const repo = getRepo();
    const key = (input.idempotencyKey || `sale-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).trim();

    const preExisting = await repo.findSaleByIdempotency(tenantId, key);
    if (preExisting) {
      return { invoice: preExisting, deduplicated: true, isDraft: false };
    }

    return repo.withTransaction(async () => {
      const existing = await repo.findSaleByIdempotency(tenantId, key);
      if (existing) {
        return { invoice: existing, deduplicated: true, isDraft: false };
      }

      const [org, medicines, tenantBatches] = await Promise.all([
        repo.findOrganizationById(tenantId),
        repo.listMedicines({ status: 'active' }),
        repo.listBatchesByTenant(tenantId),
      ]);
      if (!org) throw AppError.notFound('Store organization not found.');

      const today = todayIsoDate();
      let requiresRxCheck = false;
      const plannedAllocations: Array<{ batch: Batch; med: CanonicalMedicine; qty: number }> = [];

      for (const reqItem of input.items) {
        const med = medicines.find((m) => m.id === reqItem.medicineId);
        if (!med) {
          throw AppError.notFound(`Medicine ${reqItem.medicineId} not found.`);
        }
        if (med.classification !== 'otc') {
          requiresRxCheck = true;
        }

        const eligible = tenantBatches
          .filter(
            (b) =>
              b.medicineId === med.id &&
              b.status === 'sellable' &&
              b.quantity > 0 &&
              b.expiryDate > today
          )
          .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

        const totalAvailable = eligible.reduce((s, b) => s + b.quantity, 0);
        if (totalAvailable < reqItem.quantity) {
          throw AppError.conflict(
            `Insufficient sellable stock for ${med.name}. Requested ${reqItem.quantity}, available ${totalAvailable}.`
          );
        }

        let remaining = reqItem.quantity;
        for (const batch of eligible) {
          if (remaining <= 0) break;
          const take = Math.min(batch.quantity, remaining);
          plannedAllocations.push({ batch, med, qty: take });
          remaining -= take;
        }
      }

      if (requiresRxCheck) {
        const canConfirm = actor.role === 'pharmacist' || actor.role === 'store_owner';
        if (!input.offlineRxConfirmed) {
          throw AppError.badRequest(
            'Offline pharmacist prescription check is required for flagged/Rx medicines (FR-SAL-02).'
          );
        }
        if (!canConfirm && !String(input.pharmacistVerifiedBy || '').trim()) {
          throw AppError.forbidden(
            'An authorized pharmacist or owner must confirm the offline prescription check.'
          );
        }
      }

      const lines = plannedAllocations.map((a) => ({
        medicineId: a.med.id,
        medicineName: a.med.name,
        packSize: a.med.packSize,
        batchId: a.batch.id,
        lotNumber: a.batch.lotNumber,
        quantity: a.qty,
        unitPrice: a.batch.sellingPrice,
        lineTotal: Math.round(a.qty * a.batch.sellingPrice * 100) / 100,
      }));

      const subtotal = Math.round(lines.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
      const disc = Math.max(0, Math.min(subtotal, Number(input.discount || 0)));
      const total = Math.round((subtotal - disc) * 100) / 100;

      if (input.paymentStatus && input.paymentStatus !== 'confirmed') {
        const draftInvoice: SaleInvoice = {
          id: `DRF-${Date.now().toString().slice(-5)}-${crypto.randomBytes(1).toString('hex')}`,
          tenantId,
          storeName: org.name,
          storeAddress: `${org.address}, ${org.city} ${org.pin}`,
          storeLicense: org.licenseNumber,
          cashierName: actor.name,
          pharmacistVerifiedBy: requiresRxCheck
            ? String(input.pharmacistVerifiedBy || actor.name)
            : undefined,
          offlineRxConfirmed: Boolean(input.offlineRxConfirmed),
          lines,
          subtotal,
          discount: disc,
          tax: 0,
          total,
          paymentMode: input.paymentMode === 'upi' ? 'upi' : 'cash',
          paymentStatus: input.paymentStatus === 'failed' ? 'failed' : 'pending',
          paymentReference: input.paymentReference ? input.paymentReference.trim() : undefined,
          status: 'draft',
          idempotencyKey: key,
          createdAt: new Date().toISOString(),
        };
        await repo.createSale(draftInvoice);
        return {
          invoice: draftInvoice,
          deduplicated: false,
          isDraft: true,
          message: 'External payment not confirmed. Saved as unpaid draft with no stock deduction.',
        };
      }

      const now = new Date().toISOString();
      const todayDate = now.slice(0, 10);
      const invoiceId = `INV-2026-${Math.floor(1100 + Math.random() * 8800)}-${crypto.randomBytes(1).toString('hex')}`;

      for (const alloc of plannedAllocations) {
        const deductedBatch = await repo.atomicDeductBatch(tenantId, alloc.batch.id, alloc.qty, now);
        if (!deductedBatch) {
          throw AppError.conflict(
            `Concurrent stock conflict on batch ${alloc.batch.lotNumber}. Refresh stock and retry.`
          );
        }

        await repo.createMovement({
          id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId,
          batchId: alloc.batch.id,
          medicineId: alloc.med.id,
          medicineLabel: `${alloc.med.name} (${alloc.med.packSize})`,
          lotNumber: alloc.batch.lotNumber,
          expiryDate: alloc.batch.expiryDate,
          type: 'sale',
          delta: -alloc.qty,
          balanceAfter: deductedBatch.quantity,
          actorName: actor.name,
          actorRole: actor.role === 'store_owner' ? 'Owner' : 'Staff',
          reason: `Counter Bill ${invoiceId} · ${input.paymentMode === 'upi' ? 'UPI' : 'Cash'}`,
          referenceId: invoiceId,
          timestamp: now,
          idempotencyKey: key,
        });

        await repo.incrementDailySale(
          tenantId,
          alloc.med.id,
          todayDate,
          alloc.qty,
          alloc.qty * alloc.batch.sellingPrice
        );
      }

      await repo.updateOrganization(tenantId, { lastVerifiedAt: now });

      const invoice: SaleInvoice = {
        id: invoiceId,
        tenantId,
        storeName: org.name,
        storeAddress: `${org.address}, ${org.city} ${org.pin}`,
        storeLicense: org.licenseNumber,
        cashierName: actor.name,
        pharmacistVerifiedBy: requiresRxCheck
          ? String(input.pharmacistVerifiedBy || actor.name)
          : undefined,
        offlineRxConfirmed: Boolean(input.offlineRxConfirmed),
        lines,
        subtotal,
        discount: disc,
        tax: 0,
        total,
        paymentMode: input.paymentMode === 'upi' ? 'upi' : 'cash',
        paymentStatus: 'confirmed',
        paymentReference: input.paymentReference ? input.paymentReference.trim() : undefined,
        status: 'finalized',
        idempotencyKey: key,
        createdAt: now,
      };

      await repo.createSale(invoice);
      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'sale',
        invoice.id,
        'sale_finalized',
        'success'
      );

      return { invoice, deduplicated: false, isDraft: false };
    });
  },

  async reverseSale(tenantId: string, invoiceId: string, actor: StoredUser, reason: string) {
    const repo = getRepo();

    return repo.withTransaction(async () => {
      const sale = await repo.findSaleByTenantAndId(tenantId, invoiceId);
      if (!sale) {
        throw AppError.forbidden('Invoice not found in your store.');
      }
      if (sale.status === 'reversed') {
        throw AppError.conflict('Invoice has already been reversed. Repeat reversal rejected (FR-SAL-05).');
      }
      if (sale.status === 'draft') {
        throw AppError.badRequest('Unpaid draft invoices cannot be reversed.');
      }

      const now = new Date().toISOString();
      const updatedSale = await repo.updateSaleByTenant(tenantId, invoiceId, {
        status: 'reversed',
        paymentStatus: 'reversed',
        reversalReason: reason.trim(),
      });

      for (const line of sale.lines) {
        const batch = await repo.findBatchByTenantAndId(tenantId, line.batchId);
        if (batch) {
          await repo.updateBatchByTenant(tenantId, batch.id, {
            quarantinedQuantity: batch.quarantinedQuantity + line.quantity,
            updatedAt: now,
          });
          await repo.createMovement({
            id: `MOV-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId,
            batchId: batch.id,
            medicineId: line.medicineId,
            medicineLabel: `${line.medicineName} (${line.packSize})`,
            lotNumber: line.lotNumber,
            expiryDate: batch.expiryDate,
            type: 'return',
            delta: line.quantity,
            balanceAfter: batch.quantity,
            actorName: actor.name,
            actorRole: 'Owner',
            reason: `Reversal of ${sale.id} · Held in quarantine (${reason.trim()})`,
            referenceId: sale.id,
            timestamp: now,
          });
        }
      }

      await recordAudit(
        { id: actor.id, name: actor.name, role: actor.role, tenantId },
        'sale',
        sale.id,
        'sale_reversed',
        'success',
        reason.trim()
      );

      return { invoice: updatedSale! };
    });
  },
};
