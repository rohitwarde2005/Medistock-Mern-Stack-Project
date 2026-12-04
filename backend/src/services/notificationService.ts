import { getRepo } from '../repositories/index.js';
import type { StoredUser } from '../types/domain.js';
import { AppError } from '../utils/appError.js';

export const notificationService = {
  async listForUser(user: StoredUser) {
    const notifications = await getRepo().listNotificationsForActor({
      role: user.role,
      userId: user.id,
      tenantId: user.tenantId,
    });
    return { notifications };
  },

  async markRead(user: StoredUser, notificationId: string, acknowledge = false) {
    const repo = getRepo();
    const item = await repo.findNotificationById(notificationId);
    if (!item) throw AppError.notFound('Notification not found.');

    const allowed =
      (user.role === 'admin' && item.recipientScope === 'admin') ||
      (user.tenantId && item.recipientScope === 'tenant' && item.recipientId === user.tenantId) ||
      (item.recipientScope === 'user' && item.recipientId === user.id);

    if (!allowed) {
      throw AppError.forbidden('Not authorized for this notification.');
    }

    const updated = await repo.updateNotification(notificationId, {
      read: true,
      acknowledged: acknowledge ? true : item.acknowledged,
    });

    return { notification: updated };
  },
};
