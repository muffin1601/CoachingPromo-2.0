"use client";
import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { instituteApi, setSession } from '@/lib/network-client';
import useFormReady from '@/react-source/utils/useFormReady';
import FormStatus from '@/react-source/components/FormStatus';

const safeNext = () => {
  const next = new URLSearchParams(window.location.search).get('next') || '';
  // Only same-site paths we expect: the dashboard, or back to the enquiry journey.
  return /^\/(institute-dashboard|checkout|cart|catalogue)(?=$|[/?#])/.test(next) ? next : '/institute-dashboard';
};

export default function LoginForm() {
  // The form holds a password: it must never be sent by the browser itself.
  const ready = useFormReady();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [devOtp, setDevOtp] = useState('');

  const run = async (fn) => {
    setBusy(true); setMessage({ type: '', text: '' });
    try { await fn(); } catch (error) { setMessage({ type: 'error', text: error.message }); } finally { setBusy(false); }
  };
  const login = event => { event.preventDefault(); const form = new FormData(event.currentTarget); run(async () => {
    const result = await instituteApi('/auth/login', { method: 'POST', auth: false, body: { email: form.get('email'), password: form.get('password') } });
    setSession(result); window.location.href = safeNext();
  }); };
  const forgot = event => { event.preventDefault(); run(async () => {
    const result = await instituteApi('/auth/forgot', { method: 'POST', auth: false, body: { email } });
    setDevOtp(result.devOtp || ''); setMode('reset');
    setMessage({ type: 'ok', text: 'If this email is registered, a 6-digit code is on its way.' });
  }); };
  const reset = event => { event.preventDefault(); const form = new FormData(event.currentTarget); run(async () => {
    if (form.get('password') !== form.get('confirm')) throw new Error('Passwords do not match');
    const result = await instituteApi('/auth/reset', { method: 'POST', auth: false, body: { email, code: form.get('code'), password: form.get('password') } });
    setSession(result); window.location.href = '/institute-dashboard';
  }); };

  return <div className="nw-card nw-auth__card">
    <p className="ds-eyebrow">Institute Partner</p>
    {mode === 'login' && <form method="post" onSubmit={login}>
      <h1>Sign in to your dashboard</h1>
      <label className="nw-field"><span>Email</span><input name="email" type="email" required autoComplete="email" defaultValue={email} onChange={event => setEmail(event.target.value)} /></label>
      <label className="nw-field"><span>Password</span><input name="password" type="password" required autoComplete="current-password" /></label>
      {message.text && <p className={message.type === 'error' ? 'nw-error' : 'nw-ok'} role="alert">{message.text}</p>}
      <button className="ds-btn ds-btn--primary ds-btn--block" autoComplete="off" disabled={!ready || busy}>{busy && <Loader2 className="nw-spin" aria-hidden="true" />} Sign in</button>
      <FormStatus ready={ready} />
      <p className="nw-muted nw-center"><button type="button" className="nw-link" onClick={event => { setEmail(event.currentTarget.form.elements.email.value); setMode('forgot'); }}>Forgot password?</button></p>
    </form>}
    {mode === 'forgot' && <form onSubmit={forgot}>
      <h1>Reset your password</h1>
      <p className="nw-muted">We’ll email you a 6-digit code.</p>
      <label className="nw-field"><span>Email</span><input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
      {message.text && <p className="nw-error" role="alert">{message.text}</p>}
      <button className="ds-btn ds-btn--primary ds-btn--block" disabled={busy}>Send code</button>
      <p className="nw-muted nw-center"><button type="button" className="nw-link" onClick={() => setMode('login')}>Back to sign in</button></p>
    </form>}
    {mode === 'reset' && <form onSubmit={reset}>
      <h1>Choose a new password</h1>
      {message.text && <p className={message.type === 'error' ? 'nw-error' : 'nw-ok'} role="status">{message.text}</p>}
      {devOtp && <p className="nw-dev-note">Development mode code: <code>{devOtp}</code></p>}
      <label className="nw-field"><span>6-digit code</span><input name="code" required inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" /></label>
      <label className="nw-field"><span>New password</span><input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
      <label className="nw-field"><span>Confirm password</span><input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
      <button className="ds-btn ds-btn--primary ds-btn--block" disabled={busy}>Update password</button>
    </form>}
    <p className="nw-muted nw-center">New here? <Link href="/institutes/register">Register your institute free</Link></p>
    <p className="nw-muted nw-center nw-small">Shopping account? <Link href="/login">Customer sign in</Link></p>
  </div>;
}
