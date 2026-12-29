import { useCallback, useEffect, useState } from 'react';
import { apiRequest, formatShortDate, formatVerificationLabel } from '../lib/api.ts';
import type { BusinessItem, TopicItem } from '../types.ts';

interface BusinessHubViewProps {
  isSignedIn: boolean;
  onRequireAuth: () => void;
  ownedBusinesses: BusinessItem[];
  onRefreshAccount: () => void;
  onOpenIntelligence: (businessId: number) => void;
  initialFocusId?: number | null;
}

export function BusinessHubView({
  isSignedIn,
  onRequireAuth,
  ownedBusinesses,
  onRefreshAccount,
  onOpenIntelligence,
  initialFocusId,
}: BusinessHubViewProps) {
  const [selectedId, setSelectedId] = useState<number | null>(
    initialFocusId ?? ownedBusinesses[0]?.id ?? null,
  );
  const [subTab, setSubTab] = useState<'updates' | 'polls' | 'integrations' | 'verification' | 'register'>(
    ownedBusinesses.length > 0 ? 'updates' : 'register',
  );
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Register new business form
  const [regName, setRegName] = useState('');
  const [regIndustry, setRegIndustry] = useState('Fintech');
  const [regCategory, setRegCategory] = useState('Software');
  const [regLocation, setRegLocation] = useState('Lagos, Nigeria');
  const [regDesc, setRegDesc] = useState('');
  const [regTopics, setRegTopics] = useState('Pricing, Product Quality, Customer Support');

  // Update form
  const [updTitle, setUpdTitle] = useState('');
  const [updSummary, setUpdSummary] = useState('');
  const [updType, setUpdType] = useState<'pricing' | 'feature' | 'policy' | 'service' | 'product'>('feature');
  const [updTopicId, setUpdTopicId] = useState('');
  const [updTrigger, setUpdTrigger] = useState(true);

  // Poll form
  const [pollTitle, setPollTitle] = useState('');
  const [pollDesc, setPollDesc] = useState('');
  const [pollOpts, setPollOpts] = useState('Option A\nOption B\nOption C');

  // CSV Import
  const [csvSource, setCsvSource] = useState('Google Play Export');
  const [csvText, setCsvText] = useState(
    'externalId,rating,author,review\nrev-101,4,Ngozi,Fast transfers and clear receipts\nrev-102,2,David,Login occasionally stalls on 3G',
  );

  // Verification form
  const [verRegNo, setVerRegNo] = useState('');
  const [verJurisdiction, setVerJurisdiction] = useState('CAC Nigeria');
  const [verSummary, setVerSummary] = useState('');

  // Billing
  const [currency, setCurrency] = useState<'USD' | 'NGN'>('USD');

  const activeBiz = ownedBusinesses.find((b) => b.id === selectedId) ?? ownedBusinesses[0] ?? null;

  const loadTopics = useCallback(async () => {
    if (!activeBiz) return;
    try {
      const data = await apiRequest<{ topics: TopicItem[] }>(`/api/businesses/${activeBiz.id}`);
      setTopics(data.topics);
      setUpdTopicId(data.topics[0] ? String(data.topics[0].id) : '');
    } catch {
      setTopics([]);
    }
  }, [activeBiz]);

  useEffect(() => {
    if (ownedBusinesses.length > 0 && !selectedId) {
      setSelectedId(ownedBusinesses[0].id);
      setSubTab('updates');
    }
  }, [ownedBusinesses, selectedId]);

  useEffect(() => {
    void loadTopics();
  }, [loadTopics]);

  const [integrations, setIntegrations] = useState<
    Array<{
      id: number;
      displayName: string;
      status: string;
      configSummary: string;
      recordCount: number;
      lastSyncedAt: string | null;
    }>
  >([]);

  const loadIntegrations = useCallback(async () => {
    if (!activeBiz || !isSignedIn) return;
    try {
      const data = await apiRequest<{
        integrations: Array<{
          id: number;
          displayName: string;
          status: string;
          configSummary: string;
          recordCount: number;
          lastSyncedAt: string | null;
        }>;
      }>(`/api/businesses/${activeBiz.id}/integrations`);
      setIntegrations(data.integrations);
    } catch {
      setIntegrations([]);
    }
  }, [activeBiz, isSignedIn]);

  useEffect(() => {
    if (subTab === 'integrations') void loadIntegrations();
  }, [subTab, loadIntegrations]);

  if (!isSignedIn) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center max-w-xl">
        <h1 className="font-display text-xl font-bold text-[#101C2C]">Business Studio</h1>
        <p className="mt-2 text-sm text-[#475569]">
          Sign in to register your business, publish updates that trigger reassessment requests,
          launch polls, import CSV reviews, and manage verification.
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

  const clearStatus = () => {
    setNotice('');
    setError('');
  };

  const handleRegisterBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await apiRequest<{ business: BusinessItem }>('/api/businesses', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          industry: regIndustry,
          category: regCategory,
          location: regLocation,
          description: regDesc,
          initialTopics: regTopics
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      setRegName('');
      setRegDesc('');
      onRefreshAccount();
      setSelectedId(res.business.id);
      setSubTab('updates');
      setNotice(
        `${res.business.name} registered with status: unverified. Submit registration documents under Verification & Billing to request review.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register business.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBiz) return;
    clearStatus();
    setBusy(true);
    try {
      const res = await apiRequest<{ triggeredReassessments: number }>(
        `/api/businesses/${activeBiz.id}/updates`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: updTitle,
            summary: updSummary,
            updateType: updType,
            topicId: updTopicId ? Number(updTopicId) : null,
            triggersReassessment: updTrigger,
          }),
        },
      );
      setUpdTitle('');
      setUpdSummary('');
      setNotice(
        `Update published to community feed. ${res.triggeredReassessments} reassessment invitation(s) queued for prior contributors.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish update.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBiz) return;
    clearStatus();
    setBusy(true);
    try {
      const options = pollOpts
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiRequest('/api/polls', {
        method: 'POST',
        body: JSON.stringify({
          businessId: activeBiz.id,
          topicId: updTopicId ? Number(updTopicId) : null,
          title: pollTitle,
          description: pollDesc,
          pollType: 'single_choice',
          resultsVisibility: 'always',
          options,
        }),
      });
      setPollTitle('');
      setPollDesc('');
      setNotice('Poll published and open for responses.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create poll.');
    } finally {
      setBusy(false);
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBiz) return;
    clearStatus();
    setBusy(true);
    try {
      const res = await apiRequest<{ importedCount: number; skippedDuplicates: number }>(
        `/api/businesses/${activeBiz.id}/integrations/csv-import`,
        {
          method: 'POST',
          body: JSON.stringify({ sourcePlatform: csvSource, csvText }),
        },
      );
      setNotice(
        `Imported ${res.importedCount} external review(s). Skipped ${res.skippedDuplicates} duplicate(s).`,
      );
      await loadIntegrations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBiz) return;
    clearStatus();
    setBusy(true);
    try {
      await apiRequest(`/api/businesses/${activeBiz.id}/verification`, {
        method: 'POST',
        body: JSON.stringify({
          registrationNumber: verRegNo,
          jurisdiction: verJurisdiction,
          documentSummary: verSummary,
        }),
      });
      setVerRegNo('');
      setVerSummary('');
      onRefreshAccount();
      setNotice('Verification application submitted for administrator review (status: pending).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification submission failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePlan = async (plan: 'free' | 'pro' | 'enterprise') => {
    if (!activeBiz) return;
    clearStatus();
    setBusy(true);
    try {
      await apiRequest(`/api/businesses/${activeBiz.id}/subscription`, {
        method: 'POST',
        body: JSON.stringify({ plan, currency }),
      });
      onRefreshAccount();
      setNotice(
        `Plan updated to ${plan.toUpperCase()} (${currency}) via sandbox billing switch. Backend feature access updated immediately.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch plan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
            Business Studio
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Publish updates, trigger opinion reassessments, manage verification, and import external
            reviews.
          </p>
        </div>

        {activeBiz && (
          <div className="flex items-center gap-2">
            <select
              value={activeBiz.id}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#101C2C]"
            >
              {ownedBusinesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.subscriptionPlan})
                </option>
              ))}
            </select>
            <button
              onClick={() => onOpenIntelligence(activeBiz.id)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#101C2C] hover:bg-slate-50 cursor-pointer"
            >
              View Intelligence
            </button>
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 overflow-x-auto w-fit">
        {[
          { key: 'updates', label: 'Updates & reassessments', disabled: !activeBiz },
          { key: 'polls', label: 'Create poll', disabled: !activeBiz },
          { key: 'integrations', label: 'Integrations & CSV', disabled: !activeBiz },
          { key: 'verification', label: 'Verification & billing', disabled: !activeBiz },
          { key: 'register', label: 'Register business', disabled: false },
        ].map((t) => (
          <button
            key={t.key}
            disabled={t.disabled}
            onClick={() => {
              clearStatus();
              setSubTab(t.key as typeof subTab);
            }}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
              subTab === t.key
                ? 'bg-white text-[#101C2C] shadow-sm'
                : 'text-[#475569] hover:text-[#101C2C]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {subTab === 'register' && (
        <form
          onSubmit={handleRegisterBusiness}
          className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-[#101C2C]">
            Register a business profile
          </h2>
          <p className="text-xs text-[#475569]">
            All newly registered businesses start as unverified until registration details are
            reviewed by a platform administrator.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Business name</label>
              <input
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Industry</label>
              <select
                value={regIndustry}
                onChange={(e) => setRegIndustry(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {['Fintech', 'Logistics', 'SaaS', 'Retail', 'Healthcare', 'Education', 'Energy'].map(
                  (i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Category</label>
              <input
                type="text"
                required
                value={regCategory}
                onChange={(e) => setRegCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Location</label>
              <input
                type="text"
                value={regLocation}
                onChange={(e) => setRegLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">Description</label>
            <textarea
              rows={3}
              required
              minLength={10}
              value={regDesc}
              onChange={(e) => setRegDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">
              Initial tracked topics (comma separated)
            </label>
            <input
              type="text"
              value={regTopics}
              onChange={(e) => setRegTopics(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#16A37A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#118463] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Creating...' : 'Create Business Profile'}
          </button>
        </form>
      )}

      {subTab === 'updates' && activeBiz && (
        <form
          onSubmit={handlePublishUpdate}
          className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-[#101C2C]">
            Publish update & request reassessments
          </h2>
          <p className="text-xs text-[#475569]">
            Publishing an update posts to your community feed and optionally asks customers who
            previously commented on this topic whether their opinion changed.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Update type</label>
              <select
                value={updType}
                onChange={(e) => setUpdType(e.target.value as typeof updType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="pricing">Pricing change</option>
                <option value="feature">Feature release</option>
                <option value="service">Service improvement</option>
                <option value="policy">Policy change</option>
                <option value="product">Product launch</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Related topic</label>
              <select
                value={updTopicId}
                onChange={(e) => setUpdTopicId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">All topics</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">Headline</label>
            <input
              type="text"
              required
              value={updTitle}
              onChange={(e) => setUpdTitle(e.target.value)}
              placeholder="e.g., Lowered monthly fee by 30%"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">Summary</label>
            <textarea
              rows={3}
              required
              minLength={10}
              value={updSummary}
              onChange={(e) => setUpdSummary(e.target.value)}
              placeholder="Explain concretely what changed in response to feedback..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={updTrigger}
              onChange={(e) => setUpdTrigger(e.target.checked)}
              className="accent-[#16A37A]"
            />
            Send reassessment requests to consumers with prior opinions on this topic
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#16A37A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#118463] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Publishing...' : 'Publish Update'}
          </button>
        </form>
      )}

      {subTab === 'polls' && activeBiz && (
        <form
          onSubmit={handleCreatePoll}
          className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-[#101C2C]">
            Create structured poll
          </h2>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">Poll question</label>
            <input
              type="text"
              required
              value={pollTitle}
              onChange={(e) => setPollTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">Description</label>
            <textarea
              rows={2}
              required
              value={pollDesc}
              onChange={(e) => setPollDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">
              Options (one per line)
            </label>
            <textarea
              rows={4}
              required
              value={pollOpts}
              onChange={(e) => setPollOpts(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#101C2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1B2C42] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Publishing...' : 'Launch Poll'}
          </button>
        </form>
      )}

      {subTab === 'integrations' && activeBiz && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#101C2C]">
              Connector status
            </h2>
            <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
              {integrations.map((intg) => (
                <div key={intg.id} className="p-4">
                  <div className="flex items-center justify-between text-sm font-semibold text-[#101C2C]">
                    <span>{intg.displayName}</span>
                    <span
                      className={`text-xs font-normal ${
                        intg.status === 'active' ? 'text-[#16A37A]' : 'text-[#475569]'
                      }`}
                    >
                      {intg.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">{intg.configSummary}</p>
                  <div className="mt-1.5 text-xs font-mono text-[#475569]">
                    {intg.recordCount} imported
                    {intg.lastSyncedAt ? ` · Last synced ${formatShortDate(intg.lastSyncedAt)}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCsvImport}
            className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-semibold text-[#101C2C]">
                Import external reviews via CSV (Pro / Enterprise)
              </h2>
              <p className="mt-1 text-xs text-[#475569]">
                Rows are deduplicated on external ID and kept strictly separate from native PLUSE1
                feedback. Current plan: <strong className="uppercase">{activeBiz.subscriptionPlan}</strong>.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">
                Source label
              </label>
              <input
                type="text"
                value={csvSource}
                onChange={(e) => setCsvSource(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">
                CSV rows (externalId,rating,author,review)
              </label>
              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#101C2C] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1B2C42] disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Importing...' : 'Run Deduplicated CSV Import'}
            </button>
          </form>
        </div>
      )}

      {subTab === 'verification' && activeBiz && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSubmitVerification}
            className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-semibold text-[#101C2C]">
                Business verification
              </h2>
              <p className="mt-1 text-xs text-[#475569]">
                Current status:{' '}
                <strong className="text-[#101C2C]">
                  {formatVerificationLabel(activeBiz.verificationStatus)}
                </strong>
                . Verification is never granted automatically from an email address.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">
                Registration / RC number
              </label>
              <input
                type="text"
                required
                value={verRegNo}
                onChange={(e) => setVerRegNo(e.target.value)}
                placeholder="e.g., RC-1234567"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Jurisdiction</label>
              <input
                type="text"
                required
                value={verJurisdiction}
                onChange={(e) => setVerJurisdiction(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">
                Supporting document notes
              </label>
              <textarea
                rows={3}
                required
                minLength={10}
                value={verSummary}
                onChange={(e) => setVerSummary(e.target.value)}
                placeholder="Reference your certificate of incorporation or official domain ownership."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#101C2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B2C42] cursor-pointer"
            >
              Submit Verification Application
            </button>
          </form>

          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#101C2C]">
                Subscription plan
              </h2>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
                {(['USD', 'NGN'] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCurrency(c)}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                      currency === c ? 'bg-white text-[#101C2C] shadow-sm' : 'text-[#475569]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-[#475569]">
              Plan entitlements (daily/weekly reports, AI analyst, CSV import) are enforced by the
              Express API. Switching here updates the sandbox subscription record.
            </p>

            <div className="space-y-3">
              {[
                {
                  id: 'free' as const,
                  name: 'Free',
                  price: currency === 'USD' ? '$0 / mo' : '₦0 / mo',
                  desc: 'Profile, updates, polls, monthly & yearly intelligence reports.',
                },
                {
                  id: 'pro' as const,
                  name: 'Pro',
                  price: currency === 'USD' ? '$79 / mo' : '₦45,000 / mo',
                  desc: 'Daily & weekly reports, CSV imports, grounded AI business analyst.',
                },
                {
                  id: 'enterprise' as const,
                  name: 'Enterprise',
                  price: currency === 'USD' ? '$299 / mo' : '₦185,000 / mo',
                  desc: 'Multi-business governance, custom reports, priority support.',
                },
              ].map((tier) => {
                const isCurr = activeBiz.subscriptionPlan === tier.id;
                return (
                  <div
                    key={tier.id}
                    className={`rounded-lg border p-4 flex items-center justify-between gap-3 ${
                      isCurr ? 'border-[#16A37A] bg-[#16A37A]/5' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#101C2C]">
                        {tier.name} · <span className="font-mono">{tier.price}</span>
                      </div>
                      <div className="text-xs text-[#475569] mt-0.5">{tier.desc}</div>
                    </div>
                    <button
                      disabled={isCurr || busy}
                      onClick={() => handleChangePlan(tier.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer ${
                        isCurr
                          ? 'bg-[#16A37A] text-white'
                          : 'border border-slate-300 text-[#101C2C] hover:bg-slate-50'
                      }`}
                    >
                      {isCurr ? 'Active' : 'Select'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
