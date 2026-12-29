import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, Search } from 'lucide-react';
import { apiRequest, formatShortDate, formatVerificationLabel } from '../lib/api.ts';
import type { BusinessItem, BusinessUpdateItem, OpinionItem, TopicItem } from '../types.ts';

interface DiscoverViewProps {
  isSignedIn: boolean;
  onRequireAuth: () => void;
  selectedBusinessId: number | null;
  onSelectBusiness: (id: number | null) => void;
  onOpenIntelligence: (businessId: number) => void;
}

const INDUSTRIES = ['All', 'Fintech', 'Logistics', 'SaaS', 'Retail', 'Healthcare', 'Education'];

export function DiscoverView({
  isSignedIn,
  onRequireAuth,
  selectedBusinessId,
  onSelectBusiness,
  onOpenIntelligence,
}: DiscoverViewProps) {
  const [query, setQuery] = useState('');
  const [industry, setIndustry] = useState('All');
  const [businesses, setBusinesses] = useState<BusinessItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Business Detail State
  const [detail, setDetail] = useState<{
    business: BusinessItem;
    topics: TopicItem[];
    updates: BusinessUpdateItem[];
    opinions: OpinionItem[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Submit opinion form
  const [topicId, setTopicId] = useState<string>('');
  const [question, setQuestion] = useState('How do you feel about this product or service overall?');
  const [responseText, setResponseText] = useState('');
  const [sentimentChoice, setSentimentChoice] = useState<'auto' | 'positive' | 'neutral' | 'negative'>('auto');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (industry !== 'All') params.set('industry', industry);
      const data = await apiRequest<{ businesses: BusinessItem[] }>(
        `/api/businesses?${params.toString()}`,
      );
      setBusinesses(data.businesses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load businesses.');
    } finally {
      setLoading(false);
    }
  }, [query, industry]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    setSubmitNotice('');
    try {
      const data = await apiRequest<{
        business: BusinessItem;
        topics: TopicItem[];
        updates: BusinessUpdateItem[];
        opinions: OpinionItem[];
      }>(`/api/businesses/${id}`);
      setDetail(data);
      setTopicId(data.topics[0] ? String(data.topics[0].id) : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load business profile.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedBusinessId) {
      void loadDetail(selectedBusinessId);
    } else {
      setDetail(null);
    }
  }, [selectedBusinessId, loadDetail]);

  const toggleFollow = async (biz: BusinessItem) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    try {
      if (biz.isFollowing) {
        await apiRequest(`/api/businesses/${biz.id}/follow`, { method: 'DELETE' });
      } else {
        await apiRequest(`/api/businesses/${biz.id}/follow`, { method: 'POST' });
      }
      await loadList();
      if (selectedBusinessId === biz.id) await loadDetail(biz.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update follow status.');
    }
  };

  const handleSubmitOpinion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!detail) return;
    setSubmitting(true);
    setError('');
    setSubmitNotice('');
    try {
      await apiRequest('/api/opinions', {
        method: 'POST',
        body: JSON.stringify({
          businessId: detail.business.id,
          topicId: topicId ? Number(topicId) : null,
          questionOrStatement: question.trim(),
          responseText: responseText.trim(),
          sentiment: sentimentChoice,
          isAnonymous,
        }),
      });
      setResponseText('');
      setSubmitNotice(
        'Your opinion has been recorded as an immutable historical entry. Future updates on this topic may invite a reassessment.',
      );
      await loadDetail(detail.business.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit opinion.');
    } finally {
      setSubmitting(false);
    }
  };

  if (selectedBusinessId) {
    return (
      <div className="space-y-6">
        <button
          onClick={() => onSelectBusiness(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#101C2C] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Discover
        </button>

        {detailLoading || !detail ? (
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ) : (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white"
                    style={{ backgroundColor: detail.business.accentColor || '#101C2C' }}
                  >
                    {detail.business.logoInitials}
                  </div>
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#101C2C]">
                      {detail.business.name}
                    </h1>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                      <span>{detail.business.industry}</span>
                      <span aria-hidden="true">·</span>
                      <span>{detail.business.location}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          detail.business.verificationStatus === 'verified'
                            ? 'text-[#16A37A] font-medium'
                            : ''
                        }
                      >
                        {formatVerificationLabel(detail.business.verificationStatus)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {detail.business.followerCount ?? 0} followers
                      </span>
                      {detail.business.isSeeded && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Sample pilot workspace</span>
                        </>
                      )}
                    </div>
                    <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#475569]">
                      {detail.business.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => onOpenIntelligence(detail.business.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#101C2C] hover:bg-slate-50 cursor-pointer"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    Intelligence
                  </button>
                  <button
                    onClick={() => toggleFollow(detail.business)}
                    className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      detail.business.isFollowing
                        ? 'border border-slate-300 bg-slate-100 text-[#101C2C]'
                        : 'bg-[#101C2C] text-white hover:bg-[#1B2C42]'
                    }`}
                  >
                    {detail.business.isFollowing ? 'Following' : 'Follow'}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Record New Opinion Form */}
              <form
                onSubmit={handleSubmitOpinion}
                className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <div>
                  <h2 className="font-display text-base font-semibold text-[#101C2C]">
                    Record an opinion
                  </h2>
                  <p className="mt-1 text-xs text-[#475569]">
                    Stored permanently in your timeline. When this business publishes an update on
                    the same topic, PLUSE1 can request a reassessment.
                  </p>
                </div>

                {submitNotice && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    {submitNotice}
                  </div>
                )}
                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#101C2C] mb-1">Topic</label>
                  <select
                    value={topicId}
                    onChange={(e) => setTopicId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
                  >
                    <option value="">General feedback</option>
                    {detail.topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#101C2C] mb-1">
                    Question or aspect
                  </label>
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#101C2C] mb-1">
                    Your honest position
                  </label>
                  <textarea
                    rows={3}
                    value={responseText}
                    onChange={(e) => setResponseText(e.target.value)}
                    required
                    placeholder="Explain what works well or what needs improvement..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <select
                    value={sentimentChoice}
                    onChange={(e) =>
                      setSentimentChoice(
                        e.target.value as 'auto' | 'positive' | 'neutral' | 'negative',
                      )
                    }
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-[#101C2C]"
                  >
                    <option value="auto">Sentiment: Auto-classify</option>
                    <option value="positive">Positive</option>
                    <option value="neutral">Neutral</option>
                    <option value="negative">Negative</option>
                  </select>

                  <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAnonymous}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="accent-[#16A37A]"
                    />
                    Submit anonymously
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#16A37A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#118463] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Saving opinion...' : 'Submit Opinion'}
                </button>
              </form>

              {/* Recent Updates & Historical Opinions */}
              <div className="lg:col-span-6 space-y-6">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="font-display text-base font-semibold text-[#101C2C]">
                    Published updates ({detail.updates.length})
                  </h2>
                  {detail.updates.length === 0 ? (
                    <p className="mt-2 text-xs text-[#475569]">No product updates logged yet.</p>
                  ) : (
                    <div className="mt-4 divide-y divide-slate-100">
                      {detail.updates.map((u) => (
                        <div key={u.id} className="py-3 first:pt-0 last:pb-0">
                          <div className="text-xs text-[#475569]">
                            {u.updateType} · {formatShortDate(u.publishedAt)}
                            {u.versionLabel ? ` · ${u.versionLabel}` : ''}
                          </div>
                          <div className="mt-1 text-sm font-semibold text-[#101C2C]">{u.title}</div>
                          <p className="mt-1 text-xs leading-relaxed text-[#475569]">{u.summary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="font-display text-base font-semibold text-[#101C2C]">
                    Recent recorded opinions (n={detail.opinions.length})
                  </h2>
                  {detail.opinions.length === 0 ? (
                    <p className="mt-2 text-xs text-[#475569]">Be the first to share feedback.</p>
                  ) : (
                    <div className="mt-4 divide-y divide-slate-100 max-h-80 overflow-y-auto">
                      {detail.opinions.map((op) => (
                        <div key={op.id} className="py-3 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                            <span
                              className={
                                op.sentiment === 'positive'
                                  ? 'font-semibold text-[#16A37A]'
                                  : op.sentiment === 'negative'
                                    ? 'font-semibold text-red-600'
                                    : 'font-semibold text-slate-600'
                              }
                            >
                              {op.sentiment}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{op.sourceMethod}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatShortDate(op.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-sm text-[#101C2C]">{op.responseText}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
          Discover businesses
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Follow organizations, inspect verification status, and track opinion transparency.
        </p>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, category, or city..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 overflow-x-auto">
          {INDUSTRIES.map((ind) => (
            <button
              key={ind}
              onClick={() => setIndustry(ind)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                industry === ind
                  ? 'bg-white text-[#101C2C] shadow-sm'
                  : 'text-[#475569] hover:text-[#101C2C]'
              }`}
            >
              {ind}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : businesses.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-[#475569]">
          No businesses match your search criteria.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {businesses.map((biz) => {
            const sample = biz.opinionSummary?.sampleSize ?? 0;
            return (
              <div
                key={biz.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <button
                      onClick={() => onSelectBusiness(biz.id)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white cursor-pointer"
                      style={{ backgroundColor: biz.accentColor || '#101C2C' }}
                    >
                      {biz.logoInitials}
                    </button>
                    <button
                      onClick={() => toggleFollow(biz)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        biz.isFollowing
                          ? 'border border-slate-300 bg-slate-100 text-[#101C2C]'
                          : 'bg-[#101C2C] text-white hover:bg-[#1B2C42]'
                      }`}
                    >
                      {biz.isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </div>

                  <button
                    onClick={() => onSelectBusiness(biz.id)}
                    className="mt-4 block text-left font-display text-lg font-semibold text-[#101C2C] hover:underline cursor-pointer"
                  >
                    {biz.name}
                  </button>
                  <div className="mt-1 text-xs text-[#475569]">
                    {biz.industry} · {biz.location} ·{' '}
                    <span
                      className={
                        biz.verificationStatus === 'verified' ? 'text-[#16A37A] font-medium' : ''
                      }
                    >
                      {formatVerificationLabel(biz.verificationStatus)}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#475569] line-clamp-3">
                    {biz.description}
                  </p>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-3.5 flex items-center justify-between text-xs text-[#475569]">
                  <span className="font-mono tabular-nums">
                    {sample > 0
                      ? `${biz.opinionSummary?.positivePct}% pos · n=${sample}`
                      : 'No opinions yet'}
                  </span>
                  <button
                    onClick={() => onSelectBusiness(biz.id)}
                    className="font-medium text-[#101C2C] hover:text-[#16A37A] cursor-pointer"
                  >
                    View profile
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
