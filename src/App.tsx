import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Briefcase,
  Compass,
  History,
  Home,
  LogOut,
  Menu,
  MessageSquareText,
  Mic,
  Shield,
  Vote,
  X,
} from 'lucide-react';
import { auth, logOut } from './lib/firebase.ts';
import { apiRequest } from './lib/api.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { FeedView } from './components/FeedView.tsx';
import { DiscoverView } from './components/DiscoverView.tsx';
import { PollsView } from './components/PollsView.tsx';
import { VoiceFeedbackView } from './components/VoiceFeedbackView.tsx';
import { OpinionsView } from './components/OpinionsView.tsx';
import { AssistantView } from './components/AssistantView.tsx';
import { NotificationsPrivacyView } from './components/NotificationsPrivacyView.tsx';
import { BusinessHubView } from './components/BusinessHubView.tsx';
import { IntelligenceView } from './components/IntelligenceView.tsx';
import { AdminView } from './components/AdminView.tsx';
import type { ActiveTab, BusinessItem, MeResponse } from './types.ts';

export default function App() {
  const [view, setView] = useState<'landing' | 'workspace'>('landing');
  const [activeTab, setActiveTab] = useState<ActiveTab>('feed');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [authModal, setAuthModal] = useState<'signin' | 'onboarding' | null>(null);

  const [allBusinesses, setAllBusinesses] = useState<BusinessItem[]>([]);
  const [selectedDiscoverBizId, setSelectedDiscoverBizId] = useState<number | null>(null);
  const [intelBizId, setIntelBizId] = useState<number | null>(null);

  const loadDirectory = useCallback(async () => {
    try {
      const data = await apiRequest<{ businesses: BusinessItem[] }>('/api/businesses');
      setAllBusinesses(data.businesses);
    } catch {
      setAllBusinesses([]);
    }
  }, []);

  const loadAccount = useCallback(async () => {
    if (!auth.currentUser) {
      setMe(null);
      return;
    }
    try {
      const data = await apiRequest<MeResponse>('/api/me');
      setMe(data);
      if (!data.user.onboardingCompleted && !data.user.isSuspended) {
        setAuthModal('onboarding');
      }
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      if (user) {
        void loadAccount();
      } else {
        setMe(null);
      }
    });
    return () => unsub();
  }, [loadAccount]);

  useEffect(() => {
    if (view === 'workspace') {
      void loadDirectory();
    }
  }, [view, loadDirectory]);

  const enterWorkspace = (tab: ActiveTab = 'feed') => {
    setActiveTab(tab);
    setView('workspace');
    setMobileMenuOpen(false);
  };

  const handleOpenBusiness = (bizId: number) => {
    setSelectedDiscoverBizId(bizId);
    setActiveTab('discover');
    setView('workspace');
  };

  const handleOpenIntelligence = (bizId: number) => {
    setIntelBizId(bizId);
    setActiveTab('intelligence');
    setView('workspace');
  };

  const handleSignOut = async () => {
    await logOut();
    setMe(null);
    setFbUser(null);
    setView('landing');
  };

  if (view === 'landing') {
    return (
      <>
        <LandingPage
          isSignedIn={Boolean(fbUser)}
          onSignIn={() => setAuthModal('signin')}
          onEnterWorkspace={(t) => enterWorkspace(t ?? 'feed')}
        />
        {authModal && (
          <AuthModal
            mode={authModal}
            user={me?.user}
            onClose={() => setAuthModal(null)}
            onComplete={() => {
              setAuthModal(null);
              void loadAccount();
              setView('workspace');
            }}
          />
        )}
      </>
    );
  }

  const consumerNav: Array<{ key: ActiveTab; label: string; icon: typeof Home; count?: number }> = [
    { key: 'feed', label: 'Home feed', icon: Home },
    { key: 'discover', label: 'Discover', icon: Compass },
    { key: 'polls', label: 'Polls', icon: Vote },
    { key: 'voice', label: 'Voice feedback', icon: Mic },
    {
      key: 'opinions',
      label: 'My opinions',
      icon: History,
      count: me?.pendingReassessments || undefined,
    },
    { key: 'assistant', label: 'AI assistant', icon: MessageSquareText },
    {
      key: 'notifications',
      label: 'Notifications',
      icon: Bell,
      count: me?.unreadNotifications || undefined,
    },
  ];

  const businessNav: Array<{ key: ActiveTab; label: string; icon: typeof Home }> = [
    { key: 'intelligence', label: 'Intelligence', icon: BarChart3 },
    { key: 'business_hub', label: 'Business Studio', icon: Briefcase },
    { key: 'admin', label: 'Admin', icon: Shield },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#101C2C] text-white">
      <div className="flex h-16 items-center justify-between px-5 border-b border-white/10">
        <button
          onClick={() => setView('landing')}
          className="font-display text-lg font-extrabold tracking-tight text-white cursor-pointer"
        >
          PLUSE1 <span className="text-[#16A37A]">(+1)</span>
        </button>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden rounded-md p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-medium text-slate-400">Network</div>
          {consumerNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  if (item.key === 'discover') setSelectedDiscoverBizId(null);
                  enterWorkspace(item.key);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  active ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count ? (
                  <span className="font-mono text-[11px] tabular-nums text-[#16A37A] font-semibold">
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-medium text-slate-400">Workspace</div>
          {businessNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => enterWorkspace(item.key)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  active ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-white/10 p-4">
        {fbUser ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">
                {me?.user.fullName || fbUser.displayName || fbUser.email}
              </div>
              <div className="truncate text-[11px] text-slate-400 capitalize">
                {me?.user.role || 'consumer'} account
              </div>
            </div>
            <button
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setAuthModal('signin')}
            className="w-full rounded-lg bg-[#16A37A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#118463] transition-colors cursor-pointer"
          >
            Sign In with Google
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[80vw] h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-1.5 text-[#101C2C] hover:bg-slate-100 cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-base font-extrabold text-[#101C2C]">
            PLUSE1 <span className="text-[#16A37A]">(+1)</span>
          </span>
          <button
            onClick={() => (fbUser ? enterWorkspace('notifications') : setAuthModal('signin'))}
            className="text-xs font-semibold text-[#101C2C] cursor-pointer"
          >
            {fbUser ? 'Alerts' : 'Sign In'}
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
          {activeTab === 'feed' && (
            <FeedView
              isSignedIn={Boolean(fbUser)}
              onRequireAuth={() => setAuthModal('signin')}
              onOpenBusiness={handleOpenBusiness}
            />
          )}
          {activeTab === 'discover' && (
            <DiscoverView
              isSignedIn={Boolean(fbUser)}
              onRequireAuth={() => setAuthModal('signin')}
              selectedBusinessId={selectedDiscoverBizId}
              onSelectBusiness={setSelectedDiscoverBizId}
              onOpenIntelligence={handleOpenIntelligence}
            />
          )}
          {activeTab === 'polls' && (
            <PollsView
              isSignedIn={Boolean(fbUser)}
              onRequireAuth={() => setAuthModal('signin')}
            />
          )}
          {activeTab === 'voice' && (
            <VoiceFeedbackView
              isSignedIn={Boolean(fbUser)}
              onRequireAuth={() => setAuthModal('signin')}
              businesses={allBusinesses}
            />
          )}
          {activeTab === 'opinions' && (
            <OpinionsView
              isSignedIn={Boolean(fbUser)}
              onRequireAuth={() => setAuthModal('signin')}
              onRefreshAccount={() => void loadAccount()}
            />
          )}
          {activeTab === 'assistant' && <AssistantView businesses={allBusinesses} />}
          {activeTab === 'notifications' && (
            <NotificationsPrivacyView
              isSignedIn={Boolean(fbUser)}
              onRequireAuth={() => setAuthModal('signin')}
              profile={me?.profile ?? null}
              onRefreshAccount={() => void loadAccount()}
            />
          )}
          {activeTab === 'intelligence' && (
            <IntelligenceView
              businesses={allBusinesses}
              initialBusinessId={intelBizId}
              onGoToBilling={() => enterWorkspace('business_hub')}
            />
          )}
          {activeTab === 'business_hub' && (
            <BusinessHubView
              isSignedIn={Boolean(fbUser)}
              onRequireAuth={() => setAuthModal('signin')}
              ownedBusinesses={me?.businesses ?? []}
              onRefreshAccount={() => {
                void loadAccount();
                void loadDirectory();
              }}
              onOpenIntelligence={handleOpenIntelligence}
            />
          )}
          {activeTab === 'admin' && <AdminView userRole={me?.user.role ?? null} />}
        </main>
      </div>

      {authModal && (
        <AuthModal
          mode={authModal}
          user={me?.user}
          onClose={() => setAuthModal(null)}
          onComplete={() => {
            setAuthModal(null);
            void loadAccount();
            void loadDirectory();
          }}
        />
      )}
    </div>
  );
}
