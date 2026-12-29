import { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { apiRequest, formatShortDate } from '../lib/api.ts';
import type { OpinionItem, ReassessmentItem } from '../types.ts';

interface OpinionsViewProps {
  isSignedIn: boolean;
  onRequireAuth: () => void;
  onRefreshAccount: () => void;
}

const OUTCOMES = [
  { value: 'improved', label: 'My opinion has improved' },
  { value: 'unchanged', label: 'I still feel the same' },
  { value: 'worsened', label: 'My opinion has become worse' },
  { value: 'undecided', label: 'I am undecided' },
  { value: 'stopped_using', label: 'I no longer use this product' },
] as const;

export function OpinionsView({
  isSignedIn,
  onRequireAuth,
  onRefreshAccount,
}: OpinionsViewProps) {
  const [opinions, setOpinions] = useState<OpinionItem[]>([]);
  const [reassessments, setReassessments] = useState<ReassessmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedOutcome, setSelectedOutcome] = useState<Record<number, string>>({});
  const [explanations, setExplanations] = useState<Record<number, string>>({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    if (!isSignedIn) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{
        opinions: OpinionItem[];
        reassessments: ReassessmentItem[];
      }>('/api/opinions/mine');
      setOpinions(data.opinions);
      setReassessments(data.reassessments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load opinion history.');
    } finally {
      setLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRespond = async (reqId: number) => {
    const outcome = selectedOutcome[reqId];
    if (!outcome) return;
    setSubmittingId(reqId);
    setError('');
    try {
      await apiRequest(`/api/reassessments/${reqId}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          changeOutcome: outcome,
          explanation: explanations[reqId]?.trim() || '',
        }),
      });
      await loadData();
      onRefreshAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record reassessment.');
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSkip = async (reqId: number) => {
    setSubmittingId(reqId);
    try {
      await apiRequest(`/api/reassessments/${reqId}/skip`, { method: 'POST' });
      await loadData();
      onRefreshAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to skip reassessment.');
    } finally {
      setSubmittingId(null);
    }
  };

  if (!isSignedIn) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center max-w-xl">
        <h1 className="font-display text-xl font-bold text-[#101C2C]">
          Track how your opinions evolve over time
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          Sign in to view your immutable opinion history and respond when businesses ask if recent
          updates changed your mind.
        </p>
        <button
          onClick={onRequireAuth}
          className="mt-5 rounded-lg bg-[#101C2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1B2C42] cursor-pointer"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  const pending = reassessments.filter((r) => r.status === 'pending');
  const completed = reassessments.filter((r) => r.status !== 'pending');

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
          My opinions and reassessments
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Every opinion is preserved permanently as historical evidence. Reassessments append a new
          record so your changing position stays visible—silence is never counted as agreement.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : (
        <>
          {/* Pending Reassessments */}
          <section className="space-y-4">
            <h2 className="font-display text-base font-semibold text-[#101C2C]">
              Pending reassessments ({pending.length})
            </h2>
            {pending.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-[#475569]">
                No pending reassessment requests. When a business publishes an update on a topic you
                previously gave feedback on, it will appear here.
              </div>
            ) : (
              pending.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div className="text-xs text-[#475569]">
                    <span className="font-semibold text-[#101C2C]">{item.businessName}</span>
                    {item.topicName ? ` · ${item.topicName}` : ''} · Prior position:{' '}
                    <span className="font-medium capitalize">{item.previousSentiment}</span> ·
                    Requested {formatShortDate(item.requestedAt)}
                  </div>
                  {item.updateTitle && (
                    <div className="rounded-lg bg-[#F8FAFC] p-3.5 text-xs text-[#475569]">
                      <span className="font-semibold text-[#101C2C]">Update: {item.updateTitle}</span>
                      {item.updateSummary ? ` — ${item.updateSummary}` : ''}
                    </div>
                  )}
                  <p className="font-display text-base font-semibold text-[#101C2C]">
                    {item.promptText}
                  </p>

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {OUTCOMES.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setSelectedOutcome((prev) => ({ ...prev, [item.id]: opt.value }))
                        }
                        className={`rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors cursor-pointer ${
                          selectedOutcome[item.id] === opt.value
                            ? 'border-[#16A37A] bg-[#16A37A]/10 text-[#101C2C]'
                            : 'border-slate-200 text-[#475569] hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={2}
                    value={explanations[item.id] ?? ''}
                    onChange={(e) =>
                      setExplanations((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="Explain in your own words (optional)..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
                  />

                  <div className="flex items-center justify-end gap-3">
                    <button
                      onClick={() => handleSkip(item.id)}
                      disabled={submittingId === item.id}
                      className="rounded-lg px-4 py-2 text-xs font-medium text-[#475569] hover:bg-slate-100 cursor-pointer"
                    >
                      Skip for now
                    </button>
                    <button
                      onClick={() => handleRespond(item.id)}
                      disabled={!selectedOutcome[item.id] || submittingId === item.id}
                      className="rounded-lg bg-[#16A37A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#118463] disabled:opacity-50 cursor-pointer"
                    >
                      {submittingId === item.id ? 'Saving...' : 'Submit Reassessment'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          {/* Completed Reassessment Comparisons */}
          {completed.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-[#101C2C]">
                Recorded position shifts ({completed.length})
              </h2>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {completed.map((r) => (
                  <div key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#475569]">
                        <span className="font-semibold text-[#101C2C]">{r.businessName}</span>
                        {r.topicName ? ` · ${r.topicName}` : ''} ·{' '}
                        {r.respondedAt ? formatShortDate(r.respondedAt) : ''}
                      </div>
                      <p className="mt-1 text-sm text-[#101C2C]">{r.explanation || r.status}</p>
                    </div>
                    <div className="inline-flex items-center gap-2 text-xs font-mono shrink-0">
                      <span className="capitalize text-[#475569]">{r.previousSentiment}</span>
                      {r.status === 'completed' && (
                        <>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          <span
                            className={`capitalize font-semibold ${
                              r.changeOutcome === 'improved'
                                ? 'text-[#16A37A]'
                                : r.changeOutcome === 'worsened'
                                  ? 'text-red-600'
                                  : 'text-[#101C2C]'
                            }`}
                          >
                            {r.newSentiment} ({r.changeOutcome})
                          </span>
                        </>
                      )}
                      {r.status === 'skipped' && <span className="text-slate-400">Skipped</span>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Full Immutable Opinion History */}
          <section className="space-y-3">
            <h2 className="font-display text-base font-semibold text-[#101C2C]">
              Immutable opinion timeline (n={opinions.length})
            </h2>
            {opinions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-[#475569]">
                You have not submitted any opinions yet. Visit Discover or Voice Feedback to record
                your first position.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {opinions.map((op) => (
                  <div key={op.id} className="p-5 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                      <span className="font-semibold text-[#101C2C]">{op.businessName}</span>
                      {op.topicName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{op.topicName}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold capitalize ${
                          op.sentiment === 'positive'
                            ? 'text-[#16A37A]'
                            : op.sentiment === 'negative'
                              ? 'text-red-600'
                              : 'text-slate-600'
                        }`}
                      >
                        {op.sentiment}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{op.sourceMethod}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatShortDate(op.createdAt)}</span>
                      {op.isAnonymous && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Anonymous</span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-[#475569]">{op.questionOrStatement}</div>
                    <p className="text-sm text-[#101C2C]">{op.responseText}</p>
                    {op.audioSubmissionId && (
                      <audio
                        controls
                        src={`/api/voice/${op.audioSubmissionId}/audio`}
                        className="mt-2 h-8 w-full max-w-sm"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
