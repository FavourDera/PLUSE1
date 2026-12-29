import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { BusinessItem } from '../types.ts';

interface AssistantViewProps {
  businesses: BusinessItem[];
}

interface Exchange {
  id: number;
  mode: 'consumer' | 'business';
  question: string;
  answer: string;
  sources: {
    nativeOpinionsCount: number;
    updatesCount: number;
    externalReviewsCount: number;
  };
}

const CONSUMER_PROMPTS = [
  'What does this company do?',
  'What changed in its latest update?',
  'Help me write constructive feedback about pricing.',
];

const BUSINESS_PROMPTS = [
  'What are customers complaining about most?',
  'What do previously dissatisfied customers think now?',
  'Summarize feedback about our latest release.',
];

export function AssistantView({ businesses }: AssistantViewProps) {
  const [mode, setMode] = useState<'consumer' | 'business'>('consumer');
  const [businessId, setBusinessId] = useState<string>(
    businesses[0] ? String(businesses[0].id) : '',
  );
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Exchange[]>([]);

  useEffect(() => {
    if (!businessId && businesses[0]) {
      setBusinessId(String(businesses[0].id));
    }
  }, [businesses, businessId]);

  const activeBiz = businesses.find((b) => String(b.id) === businessId);

  const ask = async (textOverride?: string) => {
    const q = (textOverride ?? question).trim();
    if (!q || !businessId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        answer: string;
        sources: {
          nativeOpinionsCount: number;
          updatesCount: number;
          externalReviewsCount: number;
        };
      }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          businessId: Number(businessId),
          question: q,
        }),
      });
      setHistory((prev) => [
        { id: Date.now(), mode, question: q, answer: res.answer, sources: res.sources },
        ...prev,
      ]);
      if (!textOverride) setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = mode === 'consumer' ? CONSUMER_PROMPTS : BUSINESS_PROMPTS;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
            Grounded AI assistant
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Responses retrieve verified PLUSE1 database records and separate observed evidence from
            interpretations.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            onClick={() => setMode('consumer')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              mode === 'consumer' ? 'bg-white text-[#101C2C] shadow-sm' : 'text-[#475569]'
            }`}
          >
            Consumer guide
          </button>
          <button
            onClick={() => setMode('business')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              mode === 'business' ? 'bg-white text-[#101C2C] shadow-sm' : 'text-[#475569]'
            }`}
          >
            Business analyst
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <label className="text-xs font-medium text-[#101C2C] whitespace-nowrap">
              Selected business
            </label>
            <select
              value={businessId}
              onChange={(e) => setBusinessId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-[#101C2C]"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.subscriptionPlan})
                </option>
              ))}
            </select>
          </div>
          {mode === 'business' && activeBiz?.subscriptionPlan === 'free' && (
            <div className="text-xs text-amber-700 font-medium">
              Business analyst requires Pro or Enterprise plan
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((p) => (
            <button
              key={p}
              onClick={() => ask(p)}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#475569] hover:border-slate-300 hover:text-[#101C2C] cursor-pointer"
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void ask();
            }}
            placeholder={
              mode === 'consumer'
                ? 'Ask about updates or how to frame your feedback...'
                : 'Ask about recurring complaints, sentiment trends, or reassessments...'
            }
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
          />
          <button
            onClick={() => ask()}
            disabled={loading || !question.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#101C2C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1B2C42] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            <span>{loading ? 'Analyzing...' : 'Ask'}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="space-y-4">
          {history.map((ex) => (
            <div key={ex.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="text-xs text-[#475569]">
                {ex.mode === 'business' ? 'Business analyst' : 'Consumer guide'} · Grounded on{' '}
                {ex.sources.updatesCount} updates
                {ex.mode === 'business'
                  ? `, ${ex.sources.nativeOpinionsCount} native opinions, ${ex.sources.externalReviewsCount} external reviews`
                  : ''}
              </div>
              <div className="font-display text-sm font-semibold text-[#101C2C]">
                {ex.question}
              </div>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#475569]">
                {ex.answer}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
