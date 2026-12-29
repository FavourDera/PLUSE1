import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError, apiRequest, formatShortDate } from '../lib/api.ts';
import type { BusinessItem, IntelligenceReport } from '../types.ts';

interface IntelligenceViewProps {
  businesses: BusinessItem[];
  initialBusinessId: number | null;
  onGoToBilling: (businessId: number) => void;
}

const PERIODS = [
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
  { key: 'weekly', label: 'Weekly (Pro)' },
  { key: 'daily', label: 'Daily (Pro)' },
];

export function IntelligenceView({
  businesses,
  initialBusinessId,
  onGoToBilling,
}: IntelligenceViewProps) {
  const [businessId, setBusinessId] = useState<string>(
    initialBusinessId ? String(initialBusinessId) : businesses[0] ? String(businesses[0].id) : '',
  );
  const [period, setPeriod] = useState('monthly');
  const [report, setReport] = useState<IntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lockedPlan, setLockedPlan] = useState(false);

  useEffect(() => {
    if (initialBusinessId) setBusinessId(String(initialBusinessId));
    else if (!businessId && businesses[0]) setBusinessId(String(businesses[0].id));
  }, [initialBusinessId, businesses, businessId]);

  const loadReport = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setError('');
    setLockedPlan(false);
    try {
      const data = await apiRequest<IntelligenceReport>(
        `/api/businesses/${businessId}/intelligence?period=${period}`,
      );
      setReport(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setLockedPlan(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load intelligence report.');
      }
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [businessId, period]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
            Customer intelligence
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Aggregated native feedback, longitudinal opinion shifts, and separated external reviews.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#101C2C]"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.subscriptionPlan}){b.isSeeded ? ' · Sample' : ''}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                onClick={() => setPeriod(p.key)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  period === p.key
                    ? 'bg-white text-[#101C2C] shadow-sm'
                    : 'text-[#475569] hover:text-[#101C2C]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {lockedPlan && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-amber-900">
              Pro plan required for {period} intelligence
            </h2>
            <p className="mt-1 text-xs text-amber-800">
              {error} Free plans include full monthly and yearly customer intelligence reports.
            </p>
          </div>
          <button
            onClick={() => businessId && onGoToBilling(Number(businessId))}
            className="rounded-lg bg-[#101C2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B2C42] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Manage Plan
          </button>
        </div>
      )}

      {!lockedPlan && error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        report && (
          <>
            {/* Provenance & Sample Notice */}
            <div className="text-xs text-[#475569] flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#101C2C]">{report.business.name}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{report.period} report</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatShortDate(report.reportingWindowStart)} –{' '}
                {formatShortDate(report.reportingWindowEnd)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Native sample n={report.nativeFeedback.sampleSize}
              </span>
              {report.business.isSeeded && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#101C2C]">Sample pilot dataset</span>
                </>
              )}
              {report.nativeFeedback.smallSampleWarning && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700">
                    Small sample — interpret percentages cautiously
                  </span>
                </>
              )}
            </div>

            {/* Key Metrics Strip */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs text-[#475569]">Positive position</div>
                <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#16A37A]">
                  {report.nativeFeedback.positivePct}%
                </div>
                <div className="mt-1 text-xs text-[#475569] font-mono tabular-nums">
                  {report.nativeFeedback.positiveCount} of n={report.nativeFeedback.sampleSize}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs text-[#475569]">Negative position</div>
                <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#101C2C]">
                  {report.nativeFeedback.negativePct}%
                </div>
                <div className="mt-1 text-xs text-[#475569] font-mono tabular-nums">
                  {report.nativeFeedback.negativeCount} of n={report.nativeFeedback.sampleSize}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs text-[#475569]">Opinion improvement rate</div>
                <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#16A37A]">
                  {report.longitudinalChanges.improvementRatePct}%
                </div>
                <div className="mt-1 text-xs text-[#475569] font-mono tabular-nums">
                  {report.longitudinalChanges.improvedCount} improved of n=
                  {report.longitudinalChanges.reassessmentsCompleted}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="text-xs text-[#475569]">Reassessment participation</div>
                <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#101C2C]">
                  {report.longitudinalChanges.participationRatePct}%
                </div>
                <div className="mt-1 text-xs text-[#475569] font-mono tabular-nums">
                  {report.longitudinalChanges.reassessmentsCompleted} of{' '}
                  {report.longitudinalChanges.reassessmentsRequested} invited
                </div>
              </div>
            </div>

            {/* Charts */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-base font-semibold text-[#101C2C]">
                  Opinion trajectory over time
                </h2>
                <p className="mt-1 text-xs text-[#475569]">
                  Direct native PLUSE1 opinion submissions grouped by month (all-time n=
                  {report.nativeFeedback.allTimeSampleSize}).
                </p>
                <div className="mt-5 h-64">
                  {report.trendSeries.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-xs text-[#475569]">
                      No historical opinion records yet.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={report.trendSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="positive" name="Positive" fill="#16A37A" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="neutral" name="Neutral" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="negative" name="Negative" fill="#101C2C" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#101C2C]">
                    By topic
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">
                    Sentiment distribution across tracked topics.
                  </p>
                </div>

                {report.topicBreakdown.length === 0 ? (
                  <p className="text-xs text-[#475569]">No topic data recorded yet.</p>
                ) : (
                  <div className="space-y-4">
                    {report.topicBreakdown.map((t) => {
                      const posW = t.total ? (t.positive / t.total) * 100 : 0;
                      const neuW = t.total ? (t.neutral / t.total) * 100 : 0;
                      const negW = t.total ? (t.negative / t.total) * 100 : 0;
                      return (
                        <div key={t.topic}>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium text-[#101C2C]">{t.topic}</span>
                            <span className="font-mono tabular-nums text-[#475569]">
                              n={t.total}
                            </span>
                          </div>
                          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div style={{ width: `${posW}%` }} className="bg-[#16A37A]" />
                            <div style={{ width: `${neuW}%` }} className="bg-slate-400" />
                            <div style={{ width: `${negW}%` }} className="bg-[#101C2C]" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Source Separation + Recurring Complaints */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-base font-semibold text-[#101C2C]">
                  Recurring negative themes
                </h2>
                {report.recurringComplaints.length === 0 ? (
                  <p className="mt-3 text-xs text-[#475569]">
                    No recurring negative themes recorded in this period.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {report.recurringComplaints.map((c) => (
                      <div key={c.reason} className="flex items-center justify-between py-2.5 text-sm">
                        <span className="text-[#101C2C]">{c.reason}</span>
                        <span className="font-mono text-xs tabular-nums text-[#475569]">
                          {c.count} mentions
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-base font-semibold text-[#101C2C]">
                  Data provenance & external sources
                </h2>
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="text-[#475569]">Native PLUSE1 submissions</span>
                    <span className="font-mono text-xs tabular-nums text-[#101C2C]">
                      n={report.nativeFeedback.sampleSize} ({report.nativeFeedback.voiceCount} voice)
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="text-[#475569]">Participating unique customers</span>
                    <span className="font-mono text-xs tabular-nums text-[#101C2C]">
                      {report.nativeFeedback.participatingCustomers}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pb-1">
                    <span className="text-[#475569]">External imported reviews (separate)</span>
                    <span className="font-mono text-xs tabular-nums text-[#101C2C]">
                      n={report.externalReviews.sampleSize} ({report.externalReviews.positiveCount}{' '}
                      pos / {report.externalReviews.neutralCount} neu /{' '}
                      {report.externalReviews.negativeCount} neg)
                    </span>
                  </div>
                  <p className="text-xs text-[#475569]">{report.externalReviews.note}</p>
                </div>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
