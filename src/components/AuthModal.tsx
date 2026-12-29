import { useState } from 'react';
import { X } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import { apiRequest } from '../lib/api.ts';
import type { UserAccount } from '../types.ts';

interface AuthModalProps {
  mode: 'signin' | 'onboarding';
  user?: UserAccount | null;
  onClose: () => void;
  onComplete: () => void;
}

export function AuthModal({ mode, user, onClose, onComplete }: AuthModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [role, setRole] = useState<'consumer' | 'business'>('consumer');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [allowIdentifiable, setAllowIdentifiable] = useState(false);

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
      onComplete();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/api/me/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({
          role,
          fullName: fullName.trim() || undefined,
          location: location.trim(),
          bio: bio.trim(),
          allowIdentifiableFeedback: allowIdentifiable,
        }),
      });
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save onboarding details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101C2C]/60 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#101C2C]">
              {mode === 'signin' ? 'Sign in to PLUSE1' : 'Complete your account setup'}
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              {mode === 'signin'
                ? 'Continue with Google to follow businesses, vote in polls, record voice feedback, and track your opinions.'
                : 'Choose how you want to participate on PLUSE1. You can adjust privacy preferences anytime.'}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {mode === 'signin' ? (
          <div className="mt-6 space-y-4">
            <button
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="flex w-full items-center justify-center gap-3 rounded-lg bg-[#101C2C] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1B2C42] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Signing in...' : 'Continue with Google'}
            </button>
            <p className="text-center text-xs text-[#475569]">
              Browsing public discussions, polls, and sample intelligence works without signing in.
            </p>
          </div>
        ) : (
          <form onSubmit={handleOnboardingSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole('consumer')}
                className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                  role === 'consumer'
                    ? 'border-[#16A37A] bg-[#16A37A]/5'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-[#101C2C]">Consumer</div>
                <div className="mt-0.5 text-xs text-[#475569]">Share & track opinions</div>
              </button>
              <button
                type="button"
                onClick={() => setRole('business')}
                className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                  role === 'business'
                    ? 'border-[#16A37A] bg-[#16A37A]/5'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-[#101C2C]">Business</div>
                <div className="mt-0.5 text-xs text-[#475569]">Publish & measure shifts</div>
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">Display name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder="Your full name"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">
                Location (optional)
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Lagos, Nairobi, London"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#101C2C] mb-1">
                Short bio (optional)
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Topics or products you care about"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={allowIdentifiable}
                onChange={(e) => setAllowIdentifiable(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 accent-[#16A37A]"
              />
              <span>
                Allow businesses to see my display name on non-anonymous feedback (off by default —
                businesses receive aggregated insights).
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#16A37A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#118463] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Saving...' : 'Enter Workspace'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
