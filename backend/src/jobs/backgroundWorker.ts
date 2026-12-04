import crypto from 'node:crypto';
import { logger } from '../config/logger.js';
import { EXPIRY_ALERT_DAYS } from '../constants/index.js';
import { getRepo } from '../repositories/index.js';
import { daysUntil, isBatchExpired } from '../utils/date.js';

let workerTimer: NodeJS.Timeout | null = null;

export async function runAlertSweep(): Promise<{ alertsCreated: number }> {
  const repo = getRepo();
  const [stores, medicines] = await Promise.all([
    repo.listOrganizations({ type: 'store', status: 'approved' }),
    repo.listMedicines({ status: 'active' }),
  ]);

  let alertsCreated = 0;

  for (const store of stores) {
    const batches = await repo.listBatchesByTenant(store.id);
    const sellable = batches.filter(
      (b) => b.status === 'sellable' && b.quantity > 0 && !isBatchExpired(b.expiryDate)
    );

    // 30-day expiry alerts (FR-INV-05) with duplicate suppression
    for (const batch of sellable) {
      const remaining = daysUntil(batch.expiryDate);
      if (remaining <= EXPIRY_ALERT_DAYS) {
        const dedupeKey = `expiry:${store.id}:${batch.id}`;
        const existing = await repo.findNotificationByDedupeKey(dedupeKey);
        if (!existing) {
          const med = medicines.find((m) => m.id === batch.medicineId);
          await repo.createNotification({
            id: `NTF-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            recipientScope: 'tenant',
            recipientId: store.id,
            category: 'expiry',
            title: `Expiry within ${EXPIRY_ALERT_DAYS} days: ${med?.name || batch.medicineId}`,
            message: `Lot ${batch.lotNumber} (${batch.quantity} packs) expires in ${remaining} day(s).`,
            read: false,
            acknowledged: false,
            dedupeKey,
            createdAt: new Date().toISOString(),
          });
          alertsCreated += 1;
        }
      }
    }

    // Low-stock threshold alerts (FR-INV-05) with duplicate suppression
    const totals = new Map<string, { qty: number; threshold: number }>();
    for (const b of sellable) {
      const cur = totals.get(b.medicineId) || { qty: 0, threshold: b.threshold };
      cur.qty += b.quantity;
      cur.threshold = Math.max(cur.threshold, b.threshold);
      totals.set(b.medicineId, cur);
    }
    for (const [medicineId, stat] of totals.entries()) {
      if (stat.qty < stat.threshold) {
        const dedupeKey = `low_stock:${store.id}:${medicineId}`;
        const existing = await repo.findNotificationByDedupeKey(dedupeKey);
        if (!existing) {
          const med = medicines.find((m) => m.id === medicineId);
          await repo.createNotification({
            id: `NTF-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            recipientScope: 'tenant',
            recipientId: store.id,
            category: 'low_stock',
            title: `Low stock threshold reached: ${med?.name || medicineId}`,
            message: `${stat.qty} packs remaining, below threshold of ${stat.threshold}.`,
            read: false,
            acknowledged: false,
            dedupeKey,
            createdAt: new Date().toISOString(),
          });
          alertsCreated += 1;
        }
      }
    }
  }

  return { alertsCreated };
}

async function processPendingJobs(): Promise<void> {
  const repo = getRepo();
  const nowIso = new Date().toISOString();
  const leaseUntilIso = new Date(Date.now() + 30_000).toISOString();
  const job = await repo.claimNextPendingJob(nowIso, leaseUntilIso);
  if (!job) return;

  try {
    if (job.type === 'alert_sweep') {
      await runAlertSweep();
    }
    await repo.completeJob(job.id, new Date().toISOString());
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown worker error';
    await repo.failJob(job.id, msg, new Date().toISOString());
    logger.error('background_job_failed', { jobId: job.id, type: job.type, error: msg });
  }
}

export function startBackgroundWorker(intervalMs = 60_000): void {
  if (workerTimer) return;
  // Initial non-blocking alert sweep after startup
  setTimeout(() => {
    runAlertSweep().catch((err) => {
      logger.warn('initial_alert_sweep_failed', {
        error: err instanceof Error ? err.message : 'unknown',
      });
    });
  }, 2000).unref();

  workerTimer = setInterval(() => {
    processPendingJobs()
      .then(() => runAlertSweep())
      .catch((err) => {
        logger.warn('worker_tick_failed', {
          error: err instanceof Error ? err.message : 'unknown',
        });
      });
  }, intervalMs);
  workerTimer.unref();
}

export function stopBackgroundWorker(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
