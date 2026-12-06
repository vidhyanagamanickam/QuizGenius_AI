import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { apiRequest } from '../api';
import type { AuthUser } from '../types';

interface AuthModalProps {
  initialMode: 'student-login' | 'student-register' | 'admin-login';
  onClose: () => void;
  onSuccess: (token: string, user: AuthUser) => void;
}

export function AuthModal({ initialMode, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'student-login' | 'student-register' | 'admin-login'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    hasEnvPasscode: boolean;
    hasClaimedAdmin: boolean;
  } | null>(null);

  useEffect(() => {
    setError('');
    if (mode === 'admin-login') {
      apiRequest<{ configured: boolean; hasEnvPasscode: boolean; hasClaimedAdmin: boolean }>('/api/auth/admin-status')
        .then(setAdminStatus)
        .catch(() => {});
    }
  }, [mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'student-register') {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
          method: 'POST',
          body: { name, email, password },
        });
        onSuccess(res.token, res.user);
      } else if (mode === 'student-login') {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        onSuccess(res.token, res.user);
      } else {
        // Admin login or first-run setup
        if (adminStatus && !adminStatus.configured) {
          const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin-setup', {
            method: 'POST',
            body: { name, email, password },
          });
          onSuccess(res.token, res.user);
        } else {
          const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin-login', {
            method: 'POST',
            body: { email, password },
          });
          onSuccess(res.token, res.user);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestStudent = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/guest-student', {
        method: 'POST',
        body: { name: name.trim() || undefined },
      });
      onSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start guest session.');
    } finally {
      setLoading(false);
    }
  };

  const isFirstRunAdmin = mode === 'admin-login' && adminStatus !== null && !adminStatus.configured;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#39334D]/40 p-4 backdrop-blur-sm dark:bg-black/65">
      <div className="w-full max-w-md rounded-3xl border border-[#39334D]/15 bg-[#FFF9EF] p-7 text-[#39334D] shadow-xl dark:border-white/15 dark:bg-[#211E30] dark:text-[#F4F0FA]">
        <div className="flex items-center justify-between">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#39334D]/70 hover:text-[#39334D] dark:text-[#F4F0FA]/70 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </button>
          <span className="font-display text-sm font-bold">LuminaLearn</span>
        </div>

        {/* Role / Mode Switcher */}
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-2xl bg-[#39334D]/8 p-1 dark:bg-white/10">
          <button
            type="button"
            onClick={() => setMode('student-login')}
            className={`rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'student-login'
                ? 'bg-white text-[#39334D] shadow-sm dark:bg-[#312B4A] dark:text-white'
                : 'text-[#39334D]/70 hover:text-[#39334D] dark:text-[#F4F0FA]/70'
            }`}
          >
            Student Login
          </button>
          <button
            type="button"
            onClick={() => setMode('student-register')}
            className={`rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'student-register'
                ? 'bg-white text-[#39334D] shadow-sm dark:bg-[#312B4A] dark:text-white'
                : 'text-[#39334D]/70 hover:text-[#39334D] dark:text-[#F4F0FA]/70'
            }`}
          >
            Register
          </button>
          <button
            type="button"
            onClick={() => setMode('admin-login')}
            className={`rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'admin-login'
                ? 'bg-white text-[#39334D] shadow-sm dark:bg-[#312B4A] dark:text-white'
                : 'text-[#39334D]/70 hover:text-[#39334D] dark:text-[#F4F0FA]/70'
            }`}
          >
            Admin
          </button>
        </div>

        <div className="mt-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E9DDFB] text-[#39334D] dark:bg-[#2E2547] dark:text-[#E9DDFB]">
              {mode === 'admin-login' ? (
                <ShieldCheck className="h-5 w-5" />
              ) : mode === 'student-register' ? (
                <UserPlus className="h-5 w-5" />
              ) : (
                <BookOpen className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-bold">
                {isFirstRunAdmin
                  ? 'First-Run Admin Setup'
                  : mode === 'admin-login'
                  ? 'Administrator Sign In'
                  : mode === 'student-register'
                  ? 'Create Student Account'
                  : 'Welcome Back, Scholar'}
              </h2>
              <p className="text-xs text-[#39334D]/70 dark:text-[#F4F0FA]/70">
                {isFirstRunAdmin
                  ? 'Claim the initial administrator account to manage questions & analytics.'
                  : mode === 'admin-login'
                  ? 'Access question bank, Gemini AI generator, and student analytics.'
                  : 'Sign in to track XP, streaks, and adaptive quiz recommendations.'}
              </p>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-300 bg-[#FFDDE8] px-4 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-700/60 dark:bg-rose-950/60 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {(mode === 'student-register' || isFirstRunAdmin) && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isFirstRunAdmin ? 'Dr. Elena Carter' : 'Priya Patel'}
                  className="w-full rounded-xl border border-[#39334D]/15 bg-white px-4 py-2.5 text-sm outline-none focus:border-[#6B57A8] dark:border-white/15 dark:bg-[#161421] dark:text-white"
                />
              </div>
            )}

            {!(mode === 'admin-login' && adminStatus?.hasEnvPasscode) && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={mode === 'admin-login' ? 'admin@luminalearn.edu' : 'student@luminalearn.edu'}
                  className="w-full rounded-xl border border-[#39334D]/15 bg-white px-4 py-2.5 text-sm outline-none focus:border-[#6B57A8] dark:border-white/15 dark:bg-[#161421] dark:text-white"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                {mode === 'admin-login' && adminStatus?.hasEnvPasscode ? 'Admin Passcode' : 'Password'}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'admin-login' && adminStatus?.hasEnvPasscode ? 1 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-[#39334D]/15 bg-white px-4 py-2.5 text-sm outline-none focus:border-[#6B57A8] dark:border-white/15 dark:bg-[#161421] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-[#39334D] py-3 text-sm font-semibold text-[#FFF9EF] transition-colors hover:bg-[#2A253A] disabled:opacity-60 dark:bg-[#E9DDFB] dark:text-[#231E33] dark:hover:bg-[#dccbfa] cursor-pointer"
            >
              {loading
                ? 'Please wait...'
                : isFirstRunAdmin
                ? 'Claim Admin Account'
                : mode === 'admin-login'
                ? 'Enter Admin Console'
                : mode === 'student-register'
                ? 'Create Account & Start Learning'
                : 'Sign In to Dashboard'}
            </button>
          </form>

          {mode !== 'admin-login' && (
            <div className="mt-5 border-t border-[#39334D]/10 pt-4 dark:border-white/10">
              <button
                type="button"
                disabled={loading}
                onClick={handleGuestStudent}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#39334D]/15 bg-[#DDF5E5] py-2.5 text-xs font-semibold text-[#234F36] transition-colors hover:bg-[#ccefd8] dark:border-white/10 dark:bg-[#1D362A] dark:text-[#B9E9CA] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Try Instant Student Explorer Session</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
