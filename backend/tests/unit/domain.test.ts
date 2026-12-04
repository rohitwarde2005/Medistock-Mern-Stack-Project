import { describe, expect, it } from 'vitest';
import { calculateForecastItem } from '../../src/services/forecastService.js';
import type { Batch, CanonicalMedicine, DailySalesPoint } from '../../src/types/domain.js';
import { hashPassword, verifyPassword } from '../../src/utils/crypto.js';
import { buildCsv } from '../../src/utils/csv.js';
import { signAccessToken, verifyAccessToken } from '../../src/utils/jwt.js';

describe('Unit: Crypto, JWT, CSV, and Forecast Logic', () => {
  it('hashes and verifies passwords with scrypt and rejects wrong password', () => {
    const hash = hashPassword('Medistock@2026');
    expect(hash).toContain(':');
    expect(verifyPassword('Medistock@2026', hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('signs and verifies access JWTs and rejects tampered tokens', () => {
    const token = signAccessToken({
      sub: 'USR-1',
      jti: 'jti-123',
      role: 'store_owner',
      tenantId: 'ORG-STR-01',
    });
    const payload = verifyAccessToken(token);
    expect(payload).toEqual({
      sub: 'USR-1',
      jti: 'jti-123',
      role: 'store_owner',
      tenantId: 'ORG-STR-01',
    });
    expect(verifyAccessToken(`${token}tampered`)).toBeNull();
  });

  it('escapes CSV values with commas, quotes, and newlines safely', () => {
    const csv = buildCsv(['ID', 'Note'], [['INV-1', 'Line "A", urgent\nCheck']]);
    expect(csv).toBe('ID,Note\nINV-1,"Line ""A"", urgent\nCheck"');
  });

  it('returns insufficient-data fallback when fewer than 14 days observed', () => {
    const med: CanonicalMedicine = {
      id: 'MED-1',
      name: 'Test Med',
      genericName: 'Test',
      strength: '10 mg',
      dosageForm: 'Tablet',
      packSize: '10 tabs',
      unitsPerPack: 10,
      unitLabel: 'tab',
      classification: 'otc',
      status: 'active',
    };
    const batches: Batch[] = [
      {
        id: 'BAT-1',
        tenantId: 'ORG-1',
        medicineId: 'MED-1',
        lotNumber: 'L1',
        expiryDate: '2029-01-01',
        quantity: 12,
        quarantinedQuantity: 0,
        costPrice: 10,
        sellingPrice: 15,
        status: 'sellable',
        threshold: 20,
        updatedAt: new Date().toISOString(),
      },
    ];
    const history: DailySalesPoint[] = Array.from({ length: 6 }, (_, i) => ({
      date: `2026-11-0${i + 1}`,
      medicineId: 'MED-1',
      tenantId: 'ORG-1',
      units: 3,
      revenue: 45,
    }));

    const result = calculateForecastItem({
      med,
      medBatches: batches,
      history,
      buyerOrders: [],
      activeOffers: [],
      todayIso: '2026-12-04',
    });

    expect(result.eligible).toBe(false);
    expect(result.next7DayUnits).toBeNull();
    expect(result.suggestedReorderQty).toBeNull();
  });

  it('computes 7-day forecast, MAE, and reorder suggestion when >= 14 days observed', () => {
    const med: CanonicalMedicine = {
      id: 'MED-1',
      name: 'Test Med',
      genericName: 'Test',
      strength: '10 mg',
      dosageForm: 'Tablet',
      packSize: '10 tabs',
      unitsPerPack: 10,
      unitLabel: 'tab',
      classification: 'otc',
      status: 'active',
    };
    const batches: Batch[] = [
      {
        id: 'BAT-1',
        tenantId: 'ORG-1',
        medicineId: 'MED-1',
        lotNumber: 'L1',
        expiryDate: '2029-01-01',
        quantity: 10,
        quarantinedQuantity: 0,
        costPrice: 10,
        sellingPrice: 15,
        status: 'sellable',
        threshold: 25,
        updatedAt: new Date().toISOString(),
      },
    ];
    const history: DailySalesPoint[] = Array.from({ length: 21 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      medicineId: 'MED-1',
      tenantId: 'ORG-1',
      units: 5,
      revenue: 75,
    }));

    const result = calculateForecastItem({
      med,
      medBatches: batches,
      history,
      buyerOrders: [],
      activeOffers: [
        {
          id: 'OFR-1',
          wholesalerId: 'WHL-1',
          wholesalerName: 'W',
          wholesalerCity: 'B',
          medicineId: 'MED-1',
          medicineName: 'Test Med',
          packSize: '10 tabs',
          bulkPrice: 9,
          availableQty: 100,
          reservedQty: 0,
          minOrderQty: 10,
          leadTimeDays: 2,
          status: 'active',
          updatedAt: new Date().toISOString(),
        },
      ],
      todayIso: '2026-12-04',
    });

    expect(result.eligible).toBe(true);
    expect(result.dailyAverage).toBe(5);
    expect(result.next7DayUnits).toBe(35);
    expect(result.maeModel).toBe(0);
    // expectedLeadTimeDemand (10) + safetyStock (25) - sellableStock (10) - inbound (0) = 25
    expect(result.suggestedReorderQty).toBe(25);
  });
});
