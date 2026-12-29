import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatShortDate, formatVerificationLabel } from '../lib/api.ts';
import type { PollItem } from '../types.ts';

interface PollsViewProps {
  isSignedIn: boolean;
  onRequireAuth: () => void;
}

export function PollsView({ isSignedIn, onRequireAuth }: PollsViewProps) {
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Record<number, number[]>>({});
  const [anonFlags, setAnonFlags] = useState<Record<number, boolean>>({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  const loadPolls = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ polls: PollItem[] }>('/api/polls');
      setPolls(data.polls);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load polls.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPolls();
  }, [loadPolls]);

  const toggleOption = (poll: PollItem, optionId: number) => {
    if (poll.hasVoted) return;
    setSelected((prev) => {
      const curr = prev[poll.id] ?? [];
      if (poll.pollType === 'multiple_choice') {
        return {
          ...prev,
          [poll.id]: curr.includes(optionId)
            ? curr.filter((id) => id !== optionId)
            : [...curr, optionId],
        };
      }
      return { ...prev, [poll.id]: [optionId] };
    });
  };

  const handleVote = async (poll: PollItem) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    const chosen = selected[poll.id] ?? [];
    if (chosen.length === 0) return;
    setSubmittingId(poll.id);
    setError('');
    try {
      await apiRequest(`/api/polls/${poll.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          optionIds: chosen,
          isAnonymous: Boolean(anonFlags[poll.id]),
        }),
      });
      await loadPolls();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record your vote.');
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
          Polls and feedback campaigns
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          One verified response per account prevents duplicate voting while supporting anonymous
          participation.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-52 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : polls.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-[#475569]">
          No active polls are available yet.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {polls.map((poll) => {
            const showResults = poll.hasVoted || poll.resultsVisibility === 'always';
            const chosen = selected[poll.id] ?? [];
            return (
              <div
                key={poll.id}
                className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="text-xs text-[#475569] flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-[#101C2C]">{poll.businessName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatVerificationLabel(poll.businessVerification)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">n={poll.totalResponses}</span>
                    {poll.endsAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Ends {formatShortDate(poll.endsAt)}</span>
                      </>
                    )}
                  </div>

                  <h2 className="mt-3 font-display text-lg font-semibold text-[#101C2C]">
                    {poll.title}
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">{poll.description}</p>

                  <div className="mt-5 space-y-2.5">
                    {poll.options.map((opt) => {
                      const pct =
                        poll.totalResponses > 0
                          ? Math.round((opt.votes / poll.totalResponses) * 100)
                          : 0;
                      const isPicked =
                        chosen.includes(opt.id) || poll.myOptionIds.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={poll.hasVoted}
                          onClick={() => toggleOption(poll, opt.id)}
                          className={`relative w-full overflow-hidden rounded-lg border px-4 py-2.5 text-left transition-colors ${
                            poll.hasVoted ? 'cursor-default' : 'cursor-pointer hover:bg-slate-50'
                          } ${
                            isPicked
                              ? 'border-[#16A37A] bg-[#16A37A]/5'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          {showResults && (
                            <div
                              className="absolute inset-y-0 left-0 bg-[#16A37A]/10 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          )}
                          <div className="relative flex items-center justify-between gap-4 text-sm">
                            <span className="text-[#101C2C] font-medium">{opt.label}</span>
                            {showResults && (
                              <span className="font-mono text-xs tabular-nums text-[#475569] shrink-0">
                                {pct}% ({opt.votes})
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4 flex items-center justify-between gap-3">
                  {poll.hasVoted ? (
                    <span className="text-xs font-medium text-[#16A37A]">
                      Response recorded
                    </span>
                  ) : (
                    <>
                      <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(anonFlags[poll.id])}
                          onChange={(e) =>
                            setAnonFlags((prev) => ({ ...prev, [poll.id]: e.target.checked }))
                          }
                          className="accent-[#16A37A]"
                        />
                        Anonymous vote
                      </label>
                      <button
                        onClick={() => handleVote(poll)}
                        disabled={chosen.length === 0 || submittingId === poll.id}
                        className="rounded-lg bg-[#101C2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B2C42] disabled:opacity-50 cursor-pointer"
                      >
                        {submittingId === poll.id ? 'Submitting...' : 'Submit Vote'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
