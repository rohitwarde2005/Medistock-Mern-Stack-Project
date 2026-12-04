import {
  FORECAST_HORIZON_DAYS,
  FORECAST_MAX_HISTORY_DAYS,
  FORECAST_MIN_OBSERVED_DAYS,
} from '../constants/index.js';
import { getRepo } from '../repositories/index.js';
import type {
  Batch,
  CanonicalMedicine,
  DailySalesPoint,
  ForecastItem,
  PurchaseOrder,
  SupplierOffer,
} from '../types/domain.js';
import { todayIsoDate } from '../utils/date.js';

export function calculateForecastItem(params: {
  med: CanonicalMedicine;
  medBatches: Batch[];
  history: DailySalesPoint[];
  buyerOrders: PurchaseOrder[];
  activeOffers: SupplierOffer[];
  todayIso: string;
}): ForecastItem {
  const { med, medBatches, history, buyerOrders, activeOffers, todayIso } = params;

  const sellableStock = medBatches
    .filter((b) => b.status === 'sellable' && b.expiryDate > todayIso)
    .reduce((s, b) => s + b.quantity, 0);
  const safetyStock = medBatches.reduce((max, b) => Math.max(max, b.threshold), 20);

  const confirmedInbound = buyerOrders
    .filter((po) =>
      po.status === 'accepted' || po.status === 'dispatched' || po.status === 'partially_received'
    )
    .reduce((sum, po) => {
      const lineSum = po.lines
        .filter((l) => l.medicineId === med.id)
        .reduce(
          (ls, l) => ls + Math.max(0, l.agreedQty - l.receivedAcceptedQty - l.receivedDisputedQty),
          0
        );
      return sum + lineSum;
    }, 0);

  const matchingOffers = activeOffers.filter((o) => o.medicineId === med.id);
  const leadTimeDays =
    matchingOffers.length > 0 ? Math.min(...matchingOffers.map((o) => o.leadTimeDays)) : 3;

  const sortedHistory = [...history]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-FORECAST_MAX_HISTORY_DAYS);

  const observedDays = sortedHistory.length;
  const eligible = observedDays >= FORECAST_MIN_OBSERVED_DAYS;

  if (!eligible) {
    return {
      medicineId: med.id,
      medicineName: med.name,
      packSize: med.packSize,
      observedDays,
      eligible: false,
      next7DayUnits: null,
      dailyAverage: null,
      method: `Insufficient history (minimum ${FORECAST_MIN_OBSERVED_DAYS} observed days required)`,
      maeBaseline: null,
      maeModel: null,
      lastRunAt: new Date().toISOString(),
      sellableStock,
      confirmedInbound,
      safetyStock,
      leadTimeDays,
      expectedLeadTimeDemand: null,
      suggestedReorderQty: null,
    };
  }

  const train = sortedHistory.slice(0, -FORECAST_HORIZON_DAYS);
  const test = sortedHistory.slice(-FORECAST_HORIZON_DAYS);
  const trainAvg = train.reduce((s, p) => s + p.units, 0) / Math.max(1, train.length);
  const lastPeriod = train.length > 0 ? train[train.length - 1].units : trainAvg;

  const maeModel =
    Math.round((test.reduce((s, p) => s + Math.abs(p.units - trainAvg), 0) / test.length) * 100) /
    100;
  const maeBaseline =
    Math.round((test.reduce((s, p) => s + Math.abs(p.units - lastPeriod), 0) / test.length) * 100) /
    100;

  const recent7 =
    sortedHistory.slice(-FORECAST_HORIZON_DAYS).reduce((s, p) => s + p.units, 0) /
    FORECAST_HORIZON_DAYS;
  const fullAvg = sortedHistory.reduce((s, p) => s + p.units, 0) / observedDays;
  const dailyAverage = Math.round((0.6 * recent7 + 0.4 * fullAvg) * 10) / 10;
  const next7DayUnits = Math.round(dailyAverage * FORECAST_HORIZON_DAYS);
  const expectedLeadTimeDemand = Math.round(dailyAverage * leadTimeDays);
  const suggestedReorderQty = Math.max(
    0,
    expectedLeadTimeDemand + safetyStock - sellableStock - confirmedInbound
  );

  return {
    medicineId: med.id,
    medicineName: med.name,
    packSize: med.packSize,
    observedDays,
    eligible: true,
    next7DayUnits,
    dailyAverage,
    method: `Trailing ${FORECAST_MAX_HISTORY_DAYS}-day weighted moving baseline (${FORECAST_HORIZON_DAYS}-day horizon)`,
    maeBaseline,
    maeModel,
    lastRunAt: new Date().toISOString(),
    sellableStock,
    confirmedInbound,
    safetyStock,
    leadTimeDays,
    expectedLeadTimeDemand,
    suggestedReorderQty,
  };
}

export const forecastService = {
  async computeForecasts(tenantId: string): Promise<ForecastItem[]> {
    const repo = getRepo();
    const [storeBatches, medicines, buyerOrders, activeOffers, dailySales] = await Promise.all([
      repo.listBatchesByTenant(tenantId),
      repo.listMedicines(),
      repo.listPurchaseOrdersByBuyer(tenantId),
      repo.listOffers({ status: 'active' }),
      repo.listDailySalesByTenant(tenantId),
    ]);

    const todayIso = todayIsoDate();
    const medIds = Array.from(new Set(storeBatches.map((b) => b.medicineId)));

    return medIds
      .map((medicineId): ForecastItem | null => {
        const med = medicines.find((m) => m.id === medicineId);
        if (!med) return null;
        return calculateForecastItem({
          med,
          medBatches: storeBatches.filter((b) => b.medicineId === medicineId),
          history: dailySales.filter((pt) => pt.medicineId === medicineId),
          buyerOrders,
          activeOffers,
          todayIso,
        });
      })
      .filter((item): item is ForecastItem => item !== null);
  },

  async getStoreAnalytics(tenantId: string) {
    const repo = getRepo();
    const [sales, dailySales, forecasts] = await Promise.all([
      repo.listSalesByTenant(tenantId),
      repo.listDailySalesByTenant(tenantId),
      this.computeForecasts(tenantId),
    ]);

    const nonVoidSales = sales.filter((s) => s.status === 'finalized');
    const dailyMap = new Map<string, { date: string; units: number; revenue: number }>();

    for (const pt of dailySales) {
      const existing = dailyMap.get(pt.date) || { date: pt.date, units: 0, revenue: 0 };
      existing.units += pt.units;
      existing.revenue += pt.revenue;
      dailyMap.set(pt.date, existing);
    }

    const dailySeries = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-FORECAST_MAX_HISTORY_DAYS);
    const total28DayUnits = dailySeries.reduce((s, d) => s + d.units, 0);
    const total28DayRevenue = dailySeries.reduce((s, d) => s + d.revenue, 0);

    return {
      summary: {
        finalizedInvoices: nonVoidSales.length,
        total28DayUnits,
        total28DayRevenue,
        averageDailyRevenue:
          dailySeries.length > 0 ? Math.round(total28DayRevenue / dailySeries.length) : 0,
      },
      dailySeries,
      forecasts,
    };
  },
};
