import crypto from 'node:crypto';
import { STALE_LISTING_HOURS } from '../constants/index.js';
import { getRepo } from '../repositories/index.js';
import type { Batch, PublicListing, StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { computeIsOpenNow, hoursSince, todayIsoDate } from '../utils/date.js';

export async function derivePublicListings(): Promise<PublicListing[]> {
  const repo = getRepo();
  const today = todayIsoDate();
  const [orgs, medicines, sellableBatches] = await Promise.all([
    repo.listOrganizations({ type: 'store', status: 'approved' }),
    repo.listMedicines({ status: 'active' }),
    repo.listAllSellableBatches(today),
  ]);

  const medMap = new Map(medicines.map((m) => [m.id, m]));
  const batchesByTenant = new Map<string, Batch[]>();
  for (const b of sellableBatches) {
    const arr = batchesByTenant.get(b.tenantId) || [];
    arr.push(b);
    batchesByTenant.set(b.tenantId, arr);
  }

  const listings: PublicListing[] = [];

  for (const org of orgs) {
    const orgBatches = batchesByTenant.get(org.id) || [];
    const byMed = new Map<string, Batch[]>();
    for (const b of orgBatches) {
      const list = byMed.get(b.medicineId) || [];
      list.push(b);
      byMed.set(b.medicineId, list);
    }

    for (const [medicineId, medBatches] of byMed.entries()) {
      const med = medMap.get(medicineId);
      if (!med) continue;
      medBatches.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      const primaryBatch = medBatches[0];
      const totalQty = medBatches.reduce((sum, item) => sum + item.quantity, 0);
      const latestUpdate = medBatches.reduce(
        (latest, item) => (item.updatedAt > latest ? item.updatedAt : latest),
        org.lastVerifiedAt
      );
      const hrs = hoursSince(latestUpdate);
      const unitPrice =
        med.unitsPerPack > 0 ? Math.round((primaryBatch.sellingPrice / med.unitsPerPack) * 100) / 100 : null;

      listings.push({
        listingId: `${org.id}__${med.id}`,
        storeId: org.id,
        storeName: org.name,
        storeAddress: org.address,
        storeCity: org.city,
        storeState: org.state,
        storePin: org.pin,
        storeHours: org.hours || 'Hours unknown',
        storePhone: org.phone,
        storeLicense: org.licenseNumber,
        distanceKm: org.distanceKm ?? 2.5,
        medicineId: med.id,
        medicineName: med.name,
        genericName: med.genericName,
        strength: med.strength,
        dosageForm: med.dosageForm,
        packSize: med.packSize,
        unitsPerPack: med.unitsPerPack,
        unitLabel: med.unitLabel,
        classification: med.classification,
        price: primaryBatch.sellingPrice,
        unitPrice,
        availableQuantity: totalQty,
        lastVerifiedAt: latestUpdate,
        hoursSinceVerified: hrs,
        isStale: hrs > STALE_LISTING_HOURS,
        isOpenNow: computeIsOpenNow(org.hours),
      });
    }
  }

  return listings;
}

export const discoveryService = {
  async listActiveMedicines() {
    const medicines = await getRepo().listMedicines({ status: 'active' });
    return { medicines };
  },

  async search(
    params: {
      q?: string;
      location?: string;
      medicineId?: string;
      form?: string;
      freshOnly?: boolean;
      openOnly?: boolean;
      sort?: string;
    },
    authUser?: StoredUser
  ) {
    const q = String(params.q || '').trim();
    const location = String(params.location || '').trim().toLowerCase();
    const medicineId = String(params.medicineId || '').trim();
    const form = String(params.form || '').trim().toLowerCase();
    const freshOnly = Boolean(params.freshOnly);
    const openOnly = Boolean(params.openOnly);
    const sort = String(params.sort || 'distance');

    if (!q && !medicineId) {
      throw AppError.badRequest('Please enter a medicine name, strength, or select a medicine.');
    }

    const repo = getRepo();
    let listings = await derivePublicListings();

    if (medicineId) {
      listings = listings.filter((l) => l.medicineId === medicineId);
    } else if (q) {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      listings = listings.filter((l) => {
        const hay = `${l.medicineName} ${l.genericName} ${l.strength} ${l.dosageForm} ${l.packSize}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
    }

    if (location) {
      const cleanLoc = location.replace(/·/g, ' ');
      const pinMatch = cleanLoc.match(/\b\d{6}\b/);
      if (pinMatch) {
        const pin = pinMatch[0];
        const pinPrefix = pin.slice(0, 3);
        listings = listings.filter((l) => l.storePin === pin || l.storePin.startsWith(pinPrefix));
      } else {
        listings = listings.filter(
          (l) =>
            l.storeCity.toLowerCase().includes(cleanLoc) ||
            l.storeState.toLowerCase().includes(cleanLoc) ||
            l.storeAddress.toLowerCase().includes(cleanLoc)
        );
      }
    }

    if (form && form !== 'all') {
      listings = listings.filter((l) => l.dosageForm.toLowerCase().includes(form));
    }
    if (freshOnly) {
      listings = listings.filter((l) => !l.isStale);
    }
    if (openOnly) {
      listings = listings.filter((l) => l.isOpenNow);
    }

    if (sort === 'price_asc') {
      listings.sort((a, b) => a.price - b.price);
    } else if (sort === 'freshness') {
      listings.sort((a, b) => a.hoursSinceVerified - b.hoursSinceVerified);
    } else {
      listings.sort((a, b) => a.distanceKm - b.distanceKm);
    }

    if (authUser && authUser.role === 'patient' && listings.length > 0) {
      const top = listings[0];
      const existing = authUser.recentSearches || [];
      const filtered = existing.filter((item) => item.medicineId !== top.medicineId);
      filtered.unshift({
        query: q || top.medicineName,
        pin: location || top.storePin,
        medicineId: top.medicineId,
        searchedAt: new Date().toISOString(),
      });
      await repo.updateUser(authUser.id, { recentSearches: filtered.slice(0, 6) });
    }

    const activeMedicines = listings.length === 0 ? await repo.listMedicines({ status: 'active' }) : [];
    const suggestions = activeMedicines.slice(0, 4);

    return {
      listings,
      suggestions,
      count: listings.length,
    };
  },

  async getMedicineDetails(medicineId: string) {
    const repo = getRepo();
    const med = await repo.findMedicineById(medicineId);
    if (!med || med.status !== 'active') {
      throw AppError.notFound('Canonical medicine not found.');
    }

    const [allListings, activeMeds] = await Promise.all([
      derivePublicListings(),
      repo.listMedicines({ status: 'active' }),
    ]);

    const identicalOffers = allListings
      .filter((l) => l.medicineId === med.id)
      .sort((a, b) => a.price - b.price);

    const otherPacks = activeMeds
      .filter(
        (m) =>
          m.id !== med.id &&
          m.genericName === med.genericName &&
          m.strength === med.strength
      )
      .map((otherMed) => {
        const offers = allListings.filter((l) => l.medicineId === otherMed.id);
        return {
          medicine: otherMed,
          storeCount: offers.length,
          minPrice: offers.length > 0 ? Math.min(...offers.map((o) => o.price)) : null,
        };
      });

    return {
      medicine: med,
      identicalOffers,
      otherPacks,
    };
  },

  async getStoreProfile(storeId: string) {
    const repo = getRepo();
    const store = await repo.findOrganizationById(storeId);
    if (!store || store.type !== 'store' || store.status !== 'approved') {
      throw AppError.notFound('Approved medical store not found.');
    }
    const offerings = (await derivePublicListings()).filter((l) => l.storeId === store.id);
    return {
      store: {
        ...store,
        hours: store.hours || 'Hours unknown',
      },
      offerings,
    };
  },

  async submitIssue(input: {
    category: string;
    reference?: string;
    description: string;
    reporterEmail?: string;
    idempotencyKey?: string;
  }) {
    const repo = getRepo();
    const key = (input.idempotencyKey || `iss-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`).trim();
    const existing = await repo.findIssueByIdempotency(key);
    if (existing) {
      return { issue: existing, deduplicated: true };
    }

    const now = new Date().toISOString();
    const issue = await repo.createIssue({
      id: `ISS-${Date.now().toString().slice(-4)}-${crypto.randomBytes(1).toString('hex')}`,
      category: input.category.trim(),
      reference: (input.reference || 'General listing').trim(),
      description: input.description.trim(),
      reporterEmail: input.reporterEmail ? input.reporterEmail.trim() : undefined,
      status: 'open',
      idempotencyKey: key,
      createdAt: now,
    });

    try {
      await repo.createNotification({
        id: `NTF-${Date.now()}-${crypto.randomBytes(1).toString('hex')}`,
        recipientScope: 'admin',
        recipientId: 'ADMIN',
        category: 'account',
        title: `New issue report ${issue.id}: ${issue.category}`,
        message: `${issue.reference} — ${issue.description.slice(0, 90)}`,
        read: false,
        acknowledged: false,
        createdAt: now,
      });
    } catch {
      // Non-critical notification failure does not roll back issue creation
    }

    return { issue, deduplicated: false };
  },
};
