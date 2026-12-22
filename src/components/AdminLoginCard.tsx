import React, { useEffect, useState } from 'react';
import { Shield, Lock, Mail, Eye, EyeOff } from 'lucide-react';
import { setAdminSession, signInWithGoogle } from '../lib/firebase';

interface AdminLoginCardProps {
  onSuccess?: (email: string) => void;
  externalError?: string;
  compact?: boolean;
}

export const AdminLoginCard: React.FC<AdminLoginCardProps> = ({
  onSuccess,
  externalError = '',
  compact = false,
}) => {
  const [maxAdmins, setMaxAdmins] = useState(3);
  const [configuredCount, setConfiguredCount] = useState(1);
  const [hasPassword, setHasPassword] = useState(true);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth/status')
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (d.maxAdmins) setMaxAdmins(Number(d.maxAdmins));
        if (d.configuredAdminsCount) setConfiguredCount(Number(d.configuredAdminsCount));
        setHasPassword(Boolean(d.hasPassword));
        setEnvPasscodeConfigured(Boolean(d.envPasscodeConfigured));
      })
      .catch(() => {
        if (active) setError('Could not check admin sign-in status.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isSetupMode = !loadingStatus && !hasPassword && !envPasscodeConfigured;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (isSetupMode) {
      if (password.length < 8) {
        setError('Choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }
    setSubmitting(true);
    try {
      const endpoint = isSetupMode ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sign-in failed.');
      }
      setAdminSession(data.token, data.email);
      setPassword('');
      setConfirmPassword('');
      onSuccess?.(data.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setSubmitting(true);
    try {
      const cred = await signInWithGoogle();
      onSuccess?.(cred.user.email || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || externalError;

  return (
    <div className={compact ? 'p-6' : 'p-8 rounded-2xl bg-white border border-[#E5E7EB] shadow-sm'}>
      <div className="text-center">
        <Shield className="w-10 h-10 text-[#D62828] mx-auto" />
        <h2 className="text-2xl font-bold text-[#141414] mt-3">
          {isSetupMode ? 'Lead Admin First-Time Setup' : 'Admin Fellow Sign In'}
        </h2>
        <p className="text-sm text-[#52525B] mt-1.5">
          {isSetupMode
            ? 'Create the Lead Admin password to unlock Punarchakra management.'
            : `Restricted strictly to the ${maxAdmins} authorized Punarchakra admin fellows (${configuredCount}/${maxAdmins} slots configured).`}
        </p>
      </div>

      {displayError && (
        <div className="mt-4 p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">{displayError}</div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-3.5 text-left">
        <div>
          <label className="block text-xs font-medium text-[#52525B] mb-1">Authorized Gmail</label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#52525B] mb-1">
            {isSetupMode ? 'Create Password (8+ characters)' : 'Password'}
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type={showPass ? 'text' : 'password'}
              required
              autoComplete={isSetupMode ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              aria-label={showPass ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#141414] cursor-pointer"
            >
              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {isSetupMode && (
          <div>
            <label className="block text-xs font-medium text-[#52525B] mb-1">Confirm Password</label>
            <input
              type={showPass ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || loadingStatus}
          className="w-full py-3 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white font-semibold text-sm cursor-pointer transition-colors"
        >
          {submitting
            ? 'Please wait…'
            : isSetupMode
            ? 'Save Password & Sign In'
            : 'Sign in with Gmail & Password'}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-[#E5E7EB]" />
        <span className="text-[11px] text-[#71717A] uppercase tracking-wider">or</span>
        <div className="h-px flex-1 bg-[#E5E7EB]" />
      </div>

      <button
        type="button"
        disabled={submitting}
        onClick={handleGoogle}
        className="w-full py-2.5 rounded-xl bg-white hover:bg-[#F7F7F8] border border-[#E5E7EB] hover:border-[#D62828] text-[#141414] font-semibold text-sm cursor-pointer transition-colors"
      >
        Continue with Google
      </button>

      <p className="mt-4 text-[11px] text-[#71717A] text-center">
        Only authorized emails added by the Lead Admin (max {maxAdmins} fellows) can access project creation and deletion.
      </p>
    </div>
  );
};
