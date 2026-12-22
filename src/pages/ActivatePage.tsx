import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authService } from '../services/authService';
import { evaluatePasswordStrength } from '../utils/rules';
import { useCRMStore } from '../store/useCRMStore';

export const ActivatePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { pushToast } = useCRMStore();

  const [mode, setMode] = useState<'invite' | 'phone'>(token ? 'invite' : 'phone');
  const [inviteInfo, setInviteInfo] = useState<{ valid: boolean; name?: string; reason?: string } | null>(null);
  const [phone, setPhone] = useState('+91 98485 12345');
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState('');
  const [neutralMsg, setNeutralMsg] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const strength = evaluatePasswordStrength(password);

  useEffect(() => {
    if (!token) return;
    authService.validateInviteToken(token).then((res) => {
      setInviteInfo({ valid: res.valid, name: res.user?.fullName, reason: res.reason });
    });
  }, [token]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await authService.requestPhoneActivationOtp(phone);
      setNeutralMsg(res.neutralMessage);
      setOtpStep(true);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (mode === 'invite' && token) {
        await authService.completeInviteActivation(token, password);
      } else {
        await authService.verifyPhoneOtpAndActivate(phone, otp, password);
      }
      setDone(true);
      pushToast('Account activated!', 'success');
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-md p-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div>
          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            PROTOTYPE ONBOARDING
          </div>
          <h1 className="mt-1 text-xl font-semibold">Activate my account</h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Set a strong password (min 10 characters). Rate limited to 5 tries/hour.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-subtle)] p-1 text-xs">
          <button type="button" onClick={() => setMode('phone')} className={`rounded-md py-1.5 font-medium ${mode === 'phone' ? 'bg-[var(--bg-surface)] shadow-xs' : 'text-[var(--text-muted)]'}`}>Phone OTP</button>
          <button type="button" onClick={() => setMode('invite')} className={`rounded-md py-1.5 font-medium ${mode === 'invite' ? 'bg-[var(--bg-surface)] shadow-xs' : 'text-[var(--text-muted)]'}`}>Invite link</button>
        </div>

        {done ? (
          <div className="space-y-3 text-center py-4">
            <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">Account activated successfully!</div>
            <Link to="/" className="inline-block rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">Go to workspace</Link>
          </div>
        ) : mode === 'invite' ? (
          inviteInfo && !inviteInfo.valid ? (
            <p className="text-xs text-red-600 dark:text-red-400">{inviteInfo.reason}</p>
          ) : (
            <form onSubmit={handleActivate} className="space-y-3">
              {inviteInfo?.name && <p className="text-xs">Welcome, <strong>{inviteInfo.name}</strong>. Create your password:</p>}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (min 10 chars)" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />
              <div className="text-[11px] text-[var(--text-muted)]">Strength: <strong>{strength.label}</strong></div>
              {error && <p className="text-xs text-red-600">{error}</p>}
              <button type="submit" disabled={!token} className="w-full rounded-lg bg-[var(--brand)] py-2.5 text-xs font-semibold text-white disabled:opacity-50">
                Create password &amp; activate
              </button>
            </form>
          )
        ) : !otpStep ? (
          <form onSubmit={handleRequestOtp} className="space-y-3">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98485 12345" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num" />
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button type="submit" className="w-full rounded-lg bg-[var(--brand)] py-2.5 text-xs font-semibold text-white">Send verification code</button>
            <p className="text-[11px] text-[var(--text-muted)]">Pending demo account: Devika Chawla (+91 98485 12345)</p>
          </form>
        ) : (
          <form onSubmit={handleActivate} className="space-y-3">
            <p className="rounded-lg bg-[var(--bg-subtle)] p-2.5 text-xs text-[var(--text-secondary)]">{neutralMsg}</p>
            <input value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="6-digit code (123456)" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create password (min 10 chars)" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />
            <div className="text-[11px] text-[var(--text-muted)]">Strength: <strong>{strength.label}</strong></div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button type="submit" className="w-full rounded-lg bg-[var(--brand)] py-2.5 text-xs font-semibold text-white">Verify &amp; activate</button>
          </form>
        )}
      </div>
    </div>
  );
};
