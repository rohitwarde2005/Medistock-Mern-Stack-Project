import { getRepo } from '../repositories/index.js';
import type { StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { recordAudit } from './auditService.js';
import { toPublicUser } from './authService.js';
import { derivePublicListings } from './discoveryService.js';

export const patientService = {
  async getDashboard(user: StoredUser) {
    const repo = getRepo();
    const [medicines, orgs, listings] = await Promise.all([
      repo.listMedicines(),
      repo.listOrganizations({ type: 'store', status: 'approved' }),
      derivePublicListings(),
    ]);

    const recent = (user.recentSearches || []).map((item) => {
      const med = medicines.find((m) => m.id === item.medicineId);
      const storeCount = listings.filter((l) => l.medicineId === item.medicineId).length;
      return { ...item, medicine: med, storeCount };
    });

    const favoriteMedicines = (user.favoriteMedicines || [])
      .map((id) => {
        const med = medicines.find((m) => m.id === id);
        const offers = listings.filter((l) => l.medicineId === id);
        return med ? { medicine: med, storeCount: offers.length } : null;
      })
      .filter(Boolean);

    const favoriteStores = (user.favoriteStores || [])
      .map((id) => orgs.find((o) => o.id === id))
      .filter(Boolean);

    return { recent, favoriteMedicines, favoriteStores };
  },

  async updatePreferences(
    user: StoredUser,
    input: { name?: string; preferredPin?: string; preferredCity?: string }
  ) {
    const repo = getRepo();
    const patch: Partial<StoredUser> = {};
    if (input.name && input.name.trim()) patch.name = input.name.trim();
    if (input.preferredPin !== undefined) patch.preferredPin = input.preferredPin.trim();
    if (input.preferredCity !== undefined) patch.preferredCity = input.preferredCity.trim();

    const updated = await repo.updateUser(user.id, patch);
    if (!updated) throw AppError.notFound('User not found.');
    const orgs = await repo.listOrganizations();
    return { user: toPublicUser(updated, orgs) };
  },

  async toggleFavorite(user: StoredUser, kind: 'medicine' | 'store', id: string) {
    const repo = getRepo();
    const patch: Partial<StoredUser> = {};

    if (kind === 'medicine') {
      const set = new Set(user.favoriteMedicines || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      patch.favoriteMedicines = Array.from(set);
    } else {
      const set = new Set(user.favoriteStores || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      patch.favoriteStores = Array.from(set);
    }

    const updated = await repo.updateUser(user.id, patch);
    if (!updated) throw AppError.notFound('User not found.');
    const orgs = await repo.listOrganizations();
    return { user: toPublicUser(updated, orgs) };
  },

  async requestDeletion(user: StoredUser) {
    const repo = getRepo();
    await repo.withTransaction(async () => {
      await repo.updateUser(user.id, {
        status: 'deletion_requested',
        recentSearches: [],
        favoriteMedicines: [],
        favoriteStores: [],
      });
      await repo.revokeSessionsByUserId(user.id);
    });

    await recordAudit(
      { id: user.id, name: user.name, role: user.role },
      'user',
      user.id,
      'account_deletion_requested',
      'success',
      'Patient privacy deletion request logged'
    );

    return { message: 'Account deletion request logged under Medistock privacy policy.' };
  },
};
