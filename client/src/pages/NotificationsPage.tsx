import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Sparkles } from 'lucide-react';
import type { NotificationRecord } from '@lost-found/shared';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';

export function NotificationsPage() {
  const { refreshUnreadCount } = useAuth();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listNotifications();
      setNotifications(res.notifications);
      await refreshUnreadCount();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load notifications.'
      );
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCount]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    setError(null);
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      await refreshUnreadCount();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to mark notification as read.'
      );
    }
  };

  const handleMarkAllRead = async () => {
    setError(null);
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      await refreshUnreadCount();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to mark notifications as read.'
      );
    }
  };

  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
            Alert Center
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-navy-900">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Stay updated on potential AI matches, claim reviews, and item recoveries.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter(filter === 'all' ? 'unread' : 'all')}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            {filter === 'all' ? 'Show Unread Only' : 'Show All'}
          </button>
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Mark All Read
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 space-y-3" role="status">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Bell className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-navy-900">
            {filter === 'unread' ? 'All caught up!' : 'No notifications yet'}
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3" aria-label="Notification list">
          {visible.map((notif) => (
            <li
              key={notif.id}
              className={`rounded-2xl border p-5 transition ${
                notif.read
                  ? 'border-slate-200 bg-white'
                  : 'border-cyan-200 bg-cyan-50/40 shadow-card'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      notif.read
                        ? 'bg-slate-100 text-slate-500'
                        : 'bg-navy-900 text-cyan-300'
                    }`}
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-navy-900">{notif.title}</h2>
                      {!notif.read && (
                        <span className="rounded-full bg-brand-cyan px-2 py-0.5 text-[10px] font-bold uppercase text-navy-950">
                          New
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{notif.message}</p>
                    <p className="mt-1.5 text-[11px] text-slate-600">
                      {new Date(notif.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {notif.relatedMatchId && (
                    <Link
                      to="/matches"
                      className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-brand-blue hover:bg-blue-100"
                    >
                      View Match
                    </Link>
                  )}
                  {!notif.read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(notif.id)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
