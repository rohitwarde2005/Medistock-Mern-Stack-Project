import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { formatIstTimestamp } from '../../lib/format.ts';
import type { NotificationItem } from '../../types/medistock.ts';

export function NotificationsPage({ onUnreadCountChange }: { onUnreadCountChange: () => void }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadNotifications() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, []);

  async function markNotification(id: string, acknowledge: boolean) {
    try {
      await apiFetch(`/api/notifications/${id}/read`, {
        method: 'POST',
        body: JSON.stringify({ acknowledge }),
      });
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, read: true, acknowledged: acknowledge || item.acknowledged } : item
        )
      );
      onUnreadCountChange();
    } catch {
      // ignore
    }
  }

  const visible = items.filter((i) => (filter === 'unread' ? !i.read : true));

  const categoryBadge = (category: NotificationItem['category']) => {
    switch (category) {
      case 'expiry':
        return 'bg-warning-container text-on-warning-container';
      case 'low_stock':
        return 'bg-light-error-container text-light-on-error-container';
      case 'po':
        return 'bg-light-secondary-container text-light-on-secondary-container';
      default:
        return 'bg-light-surface-container text-light-on-surface';
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[12px] text-light-on-surface-variant">FR-NOT-01 · SCOPED ALERTS</span>
          <h1 className="font-headline text-[32px] font-bold text-light-on-surface">Notifications</h1>
          <p className="text-[14px] text-light-on-surface-variant">
            Persistent low-stock, expiry, purchase order, and account governance alerts. Acknowledging alerts never alters stock quantities.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3.5 py-2 rounded-full text-[12px] font-semibold ${
              filter === 'all'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
            }`}
          >
            All ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3.5 py-2 rounded-full text-[12px] font-semibold ${
              filter === 'unread'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
            }`}
          >
            Unread ({items.filter((i) => !i.read).length})
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded bg-light-error-container text-light-on-error-container text-[14px]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-lg bg-light-surface-container-low animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-light-surface-container-lowest rounded-lg p-8 border border-light-outline-variant text-center text-[14px] text-light-on-surface-variant">
          No notifications match this filter.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((item) => (
            <article
              key={item.id}
              className={`rounded-lg p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                item.read
                  ? 'bg-light-surface-container-low border-light-outline-variant/80'
                  : 'bg-light-surface-container-lowest border-light-outline-variant'
              }`}
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${categoryBadge(item.category)}`}>
                    {item.category.replace('_', ' ').toUpperCase()}
                  </span>
                  <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                    {formatIstTimestamp(item.createdAt)}
                  </span>
                  {item.acknowledged && (
                    <span className="px-2 py-0.5 rounded bg-success-container text-on-success-container text-[11px] font-semibold">
                      Acknowledged
                    </span>
                  )}
                </div>
                <h2 className="text-[16px] font-semibold text-light-on-surface">{item.title}</h2>
                <p className="text-[14px] text-light-on-surface-variant">{item.message}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!item.read && (
                  <button
                    type="button"
                    onClick={() => markNotification(item.id, false)}
                    className="px-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-container"
                  >
                    Mark read
                  </button>
                )}
                {!item.acknowledged && (
                  <button
                    type="button"
                    onClick={() => markNotification(item.id, true)}
                    className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary text-[12px] font-semibold"
                  >
                    Acknowledge
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
