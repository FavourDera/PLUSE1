import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatShortDate } from '../lib/api.ts';

interface AdminOverview {
  stats: { users: number; businesses: number; opinions: number };
  verifications: Array<{
    id: number;
    businessId: number;
    businessName: string;
    registrationNumber: string;
    jurisdiction: string;
    documentSummary: string;
    status: string;
    submittedAt: string;
  }>;
  reports: Array<{
    id: number;
    targetType: string;
    targetId: number;
    reason: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
}

export function AdminView({ userRole }: { userRole: string | null }) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (userRole !== 'admin') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<AdminOverview>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    void load();
  }, [load]);

  const reviewVerification = async (id: number, status: 'verified' | 'rejected') => {
    try {
      await apiRequest(`/api/admin/verifications/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed.');
    }
  };

  if (userRole !== 'admin') {
    return (
      <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-8">
        <h1 className="font-display text-xl font-bold text-[#101C2C]">Platform administration</h1>
        <p className="mt-2 text-sm text-[#475569]">
          This workspace requires the <code>admin</code> role. Platform administrators review
          business verification applications, moderation reports, and audit logs without
          unrestricted access to private consumer opinions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
        Platform administration
      </h1>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs text-[#475569]">Accounts</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#101C2C]">
                {data.stats.users}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs text-[#475569]">Businesses</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#101C2C]">
                {data.stats.businesses}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="text-xs text-[#475569]">Immutable opinion records</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#101C2C]">
                {data.stats.opinions}
              </div>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-base font-semibold text-[#101C2C]">
              Verification queue ({data.verifications.length})
            </h2>
            <div className="mt-4 divide-y divide-slate-100">
              {data.verifications.map((v) => (
                <div
                  key={v.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#101C2C]">{v.businessName}</div>
                    <div className="text-xs text-[#475569]">
                      {v.registrationNumber} · {v.jurisdiction} · {v.status} ·{' '}
                      {formatShortDate(v.submittedAt)}
                    </div>
                    <p className="mt-1 text-xs text-[#475569]">{v.documentSummary}</p>
                  </div>
                  {v.status === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => reviewVerification(v.id, 'verified')}
                        className="rounded-lg bg-[#16A37A] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => reviewVerification(v.id, 'rejected')}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-base font-semibold text-[#101C2C]">
              Recent audit logs
            </h2>
            <div className="mt-3 divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {data.auditLogs.map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-mono text-[#101C2C]">
                    {l.action} · {l.entityType}
                    {l.entityId ? `#${l.entityId}` : ''}
                  </span>
                  <span className="text-[#475569]">{formatShortDate(l.createdAt)}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
