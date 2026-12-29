import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatShortDate } from '../lib/api.ts';
import type { ConsumerProfile, NotificationItem } from '../types.ts';

interface NotificationsPrivacyViewProps {
  isSignedIn: boolean;
  onRequireAuth: () => void;
  profile: ConsumerProfile | null;
  onRefreshAccount: () => void;
}

export function NotificationsPrivacyView({
  isSignedIn,
  onRequireAuth,
  profile,
  onRefreshAccount,
}: NotificationsPrivacyViewProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [allowIdentifiable, setAllowIdentifiable] = useState(
    profile?.allowIdentifiableFeedback ?? false,
  );
  const [frequency, setFrequency] = useState(profile?.reassessmentFrequency ?? 'monthly');
  const [notifyUpdates, setNotifyUpdates] = useState(profile?.notifyUpdates ?? true);
  const [notifyReassessments, setNotifyReassessments] = useState(
    profile?.notifyReassessments ?? true,
  );
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!isSignedIn) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(data.notifications);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (profile) {
      setAllowIdentifiable(profile.allowIdentifiableFeedback);
      setFrequency(profile.reassessmentFrequency);
      setNotifyUpdates(profile.notifyUpdates);
      setNotifyReassessments(profile.notifyReassessments);
    }
  }, [profile]);

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    await loadNotifications();
    onRefreshAccount();
  };

  const savePrivacy = async () => {
    setNotice('');
    await apiRequest('/api/me/privacy', {
      method: 'PATCH',
      body: JSON.stringify({
        allowIdentifiableFeedback: allowIdentifiable,
        reassessmentFrequency: frequency,
        notifyUpdates,
        notifyReassessments,
      }),
    });
    setNotice('Privacy and notification preferences saved.');
    onRefreshAccount();
  };

  const handleDeleteData = async () => {
    await apiRequest('/api/me/data', { method: 'DELETE' });
    setConfirmDelete(false);
    setNotice('Personal profile data deleted and historical opinions anonymized.');
    onRefreshAccount();
    await loadNotifications();
  };

  if (!isSignedIn) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center max-w-xl">
        <h1 className="font-display text-xl font-bold text-[#101C2C]">
          Notifications and privacy controls
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          Sign in to manage reassessment reminders, data consent preferences, and personal data
          deletion.
        </p>
        <button
          onClick={onRequireAuth}
          className="mt-5 rounded-lg bg-[#101C2C] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <section className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
            Notifications
          </h1>
          {items.some((n) => !n.isRead) && (
            <button
              onClick={markAllRead}
              className="text-xs font-medium text-[#16A37A] hover:underline cursor-pointer"
            >
              Mark all read
            </button>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {loading ? (
            <div className="p-6 text-sm text-[#475569]">Loading notifications...</div>
          ) : items.length === 0 ? (
            <div className="p-6 text-sm text-[#475569]">
              You are caught up. Reassessment requests and business update alerts will appear here.
            </div>
          ) : (
            items.map((n) => (
              <div key={n.id} className={`p-4 ${n.isRead ? '' : 'bg-[#16A37A]/[0.03]'}`}>
                <div className="text-xs text-[#475569]">
                  {n.type.replace(/_/g, ' ')} · {formatShortDate(n.createdAt)}
                  {!n.isRead ? ' · Unread' : ''}
                </div>
                <div className="mt-1 text-sm font-semibold text-[#101C2C]">{n.title}</div>
                <p className="mt-0.5 text-xs text-[#475569]">{n.body}</p>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="lg:col-span-5 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#101C2C]">
          Privacy & data controls
        </h2>

        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {notice}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={allowIdentifiable}
              onChange={(e) => setAllowIdentifiable(e.target.checked)}
              className="mt-0.5 accent-[#16A37A]"
            />
            <span>
              Allow businesses to see my display name on non-anonymous feedback (default off).
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={notifyUpdates}
              onChange={(e) => setNotifyUpdates(e.target.checked)}
              className="mt-0.5 accent-[#16A37A]"
            />
            <span>Notify me when followed businesses publish updates.</span>
          </label>

          <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={notifyReassessments}
              onChange={(e) => setNotifyReassessments(e.target.checked)}
              className="mt-0.5 accent-[#16A37A]"
            />
            <span>Allow reassessment invitations after updates to topics I commented on.</span>
          </label>

          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">
              Reassessment reminder pace
            </label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#101C2C]"
            >
              <option value="updates_only">Only on major product updates</option>
              <option value="monthly">At most monthly</option>
              <option value="weekly">Weekly digest</option>
              <option value="paused">Paused</option>
            </select>
          </div>

          <button
            onClick={savePrivacy}
            className="w-full rounded-lg bg-[#101C2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B2C42] cursor-pointer"
          >
            Save Preferences
          </button>

          <div className="border-t border-slate-100 pt-4 space-y-2">
            <div className="text-xs font-semibold text-[#101C2C]">
              Personal data deletion (NDPA / GDPR)
            </div>
            <p className="text-xs text-[#475569]">
              Deletes your profile details, follows, audio clips, and anonymizes historical opinion
              links so aggregate counts remain honest without personal identifiers.
            </p>
            {!confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                Delete my personal data
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDeleteData}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                >
                  Confirm deletion
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-[#475569] hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
