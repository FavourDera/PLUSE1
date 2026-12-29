import { ArrowRight, BarChart3, History, Mic, RefreshCw, ShieldCheck } from 'lucide-react';

interface LandingPageProps {
  onEnterWorkspace: (initialTab?: 'feed' | 'discover' | 'intelligence' | 'opinions') => void;
  onSignIn: () => void;
  isSignedIn: boolean;
}

export function LandingPage({ onEnterWorkspace, onSignIn, isSignedIn }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#101C2C]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="whitespace-nowrap shrink-0 font-display text-lg font-extrabold tracking-tight text-[#101C2C]"
          >
            PLUSE1 <span className="text-[#16A37A]">(+1)</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
            <a
              href="#how-it-works"
              className="whitespace-nowrap shrink-0 hover:text-[#101C2C] transition-colors"
            >
              How it works
            </a>
            <a
              href="#loop"
              className="whitespace-nowrap shrink-0 hover:text-[#101C2C] transition-colors"
            >
              Opinion tracking
            </a>
            <a
              href="#capabilities"
              className="whitespace-nowrap shrink-0 hover:text-[#101C2C] transition-colors"
            >
              Capabilities
            </a>
            <a
              href="#trust"
              className="whitespace-nowrap shrink-0 hover:text-[#101C2C] transition-colors"
            >
              Trust & privacy
            </a>
          </nav>

          <button
            onClick={isSignedIn ? () => onEnterWorkspace('feed') : onSignIn}
            className="whitespace-nowrap shrink-0 rounded-lg bg-[#101C2C] px-4 py-2 text-sm font-medium text-white hover:bg-[#1B2C42] transition-colors cursor-pointer"
          >
            {isSignedIn ? 'Open Workspace' : 'Sign In'}
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="mx-auto max-w-6xl px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#475569] mb-4">
              Customer intelligence and opinion network · Global, starting across African markets
            </p>
            <h1
              className="font-display font-bold tracking-tight text-[#101C2C] leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)', textWrap: 'balance' }}
            >
              Track how customer opinions change after you improve.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#475569]">
              Traditional reviews freeze a complaint in time. PLUSE1 connects businesses and
              consumers in a continuous loop—recording every position as immutable history,
              prompting reassessment after updates, and reporting real acceptance rates with full
              sample transparency.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={() => onEnterWorkspace('feed')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#16A37A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#118463] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore the Network
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => onEnterWorkspace('intelligence')}
                className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-[#101C2C] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Sample Intelligence
              </button>
            </div>
          </div>

          {/* Focal Anchor: Illustrative Longitudinal Trajectory Card (clearly labeled sample flow) */}
          <div className="lg:col-span-5 flex flex-col justify-center rounded-xl border border-slate-200 bg-[#F8FAFC] p-7">
            <div className="flex items-center justify-between text-xs text-[#475569] pb-4 border-b border-slate-200">
              <span className="font-semibold text-[#101C2C]">Example opinion record</span>
              <span className="font-mono tabular-nums">Topic: Pricing</span>
            </div>

            <div className="mt-5 space-y-5">
              <div>
                <div className="text-xs text-[#475569] mb-1">Day 1 · Initial submission · Negative</div>
                <p className="text-sm leading-relaxed text-[#101C2C]">
                  “The monthly subscription feels too expensive for early-stage stores processing low
                  volume.”
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-[#101C2C]">
                  Day 78 · Business update published
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Starter Lite launched with a 35% lower monthly base fee. PLUSE1 automatically
                  notified merchants who previously flagged pricing concerns.
                </p>
              </div>

              <div>
                <div className="text-xs text-[#16A37A] font-medium mb-1">
                  Day 82 · Linked reassessment · Positive
                </div>
                <p className="text-sm leading-relaxed text-[#101C2C]">
                  “My opinion has improved. Starter Lite fits my margins much better now.”
                </p>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-[#475569]">
              <span>Previous record preserved</span>
              <span className="font-mono tabular-nums">n=1 illustrated thread</span>
            </div>
          </div>
        </div>
      </section>

      {/* The Core Loop Section */}
      <section id="loop" className="border-y border-slate-200 bg-[#F1F5F9] py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101C2C]">
              One continuous loop instead of fragmented star ratings.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              Every product change, customer concern, and reassessment stays connected in PostgreSQL
              history so teams know what actually improved acceptance.
            </p>
          </div>

          <div className="mt-12 grid gap-8 md:grid-cols-4">
            {[
              {
                num: '01.',
                title: 'Businesses publish',
                text: 'Share product releases, policy updates, pricing shifts, and structured polls with followers.',
              },
              {
                num: '02.',
                title: 'Customers respond',
                text: 'Give concise text feedback, vote once per poll, or record a voice opinion directly from the browser.',
              },
              {
                num: '03.',
                title: 'History stays intact',
                text: 'Opinions are appended with timestamps and topics—never overwritten when positions shift.',
              },
              {
                num: '04.',
                title: 'Measure reassessment',
                text: 'After a change ships, PLUSE1 asks prior critics if their view improved, stayed the same, or worsened.',
              },
            ].map((step) => (
              <div key={step.num} className="border-t border-slate-300 pt-5">
                <div className="font-mono text-sm font-medium text-[#16A37A]">{step.num}</div>
                <h3 className="mt-2 font-display text-base font-semibold text-[#101C2C]">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Grid */}
      <section id="capabilities" className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101C2C]">
          Built for evidence-backed listening.
        </h2>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-7">
            <History className="h-5 w-5 text-[#101C2C]" />
            <h3 className="mt-4 font-display text-lg font-semibold text-[#101C2C]">
              Longitudinal Opinion Engine
            </h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#475569]">
              Distinguish genuine opinion shifts from changes in survey participation. Every metric
              surfaces explicit sample size, reporting window, and reassessment completion rate.
              Silence is never counted as agreement.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-7">
            <Mic className="h-5 w-5 text-[#101C2C]" />
            <h3 className="mt-4 font-display text-lg font-semibold text-[#101C2C]">
              Voice-First Feedback
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              Record, preview, and submit spoken feedback instantly without waiting on transcription.
              Transcribe and classify on demand server-side.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-7">
            <RefreshCw className="h-5 w-5 text-[#101C2C]" />
            <h3 className="mt-4 font-display text-lg font-semibold text-[#101C2C]">
              Automated Reassessments
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              When you publish a pricing or feature update tied to a topic, PLUSE1 queues respectful
              follow-up prompts to customers who previously weighed in.
            </p>
          </div>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-7">
            <BarChart3 className="h-5 w-5 text-[#101C2C]" />
            <h3 className="mt-4 font-display text-lg font-semibold text-[#101C2C]">
              Separated Sources & Grounded AI Analysis
            </h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#475569]">
              Native PLUSE1 submissions stay strictly separated from CSV-imported external app
              reviews. Free plans include monthly and yearly reports; Pro unlocks daily and weekly
              trends, CSV imports, and an AI business analyst grounded strictly in stored database
              records.
            </p>
          </div>
        </div>
      </section>

      {/* Trust & Privacy Section */}
      <section id="trust" className="bg-[#101C2C] text-white py-20">
        <div className="mx-auto max-w-6xl px-6 grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8">
            <ShieldCheck className="h-6 w-6 text-[#16A37A]" />
            <h2 className="mt-4 font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Privacy-first by architecture, aligned with NDPA and global standards.
            </h2>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300">
              Businesses see aggregated intelligence unless consumers knowingly opt into identifiable
              feedback. Verification badges require administrator review rather than a bare email
              address. Consumers can pause reassessments or delete personal profile data at any
              time.
            </p>
          </div>
          <div className="lg:col-span-4 flex lg:justify-end">
            <button
              onClick={isSignedIn ? () => onEnterWorkspace('discover') : onSignIn}
              className="rounded-lg bg-[#16A37A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#118463] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSignedIn ? 'Browse Businesses' : 'Get Started Free'}
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer id="how-it-works" className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto max-w-6xl px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#475569]">
          <div className="font-display font-bold text-[#101C2C]">
            PLUSE1 (+1) · Making customer opinions visible, measurable, and influential.
          </div>
          <div>© {new Date().getFullYear()} PLUSE1 · Sample pilot records are clearly labeled.</div>
        </div>
      </footer>
    </div>
  );
}
