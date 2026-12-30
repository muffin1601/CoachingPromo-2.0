"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronDown, ImagePlus, Loader2, MailCheck } from 'lucide-react';
import { instituteApi, setSession, ApiError } from '@/lib/network-client';
import { TYPE_OPTIONS } from '@/lib/network';
import useFormReady from '@/react-source/utils/useFormReady';
import FormStatus from '@/react-source/components/FormStatus';

const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];

function Field({ label, hint, children, error }) {
  return <label className={`nw-field${error ? ' has-error' : ''}`}><span>{label}{hint && <small> {hint}</small>}</span>{children}{error && <em role="alert">{error}</em>}</label>;
}

export default function RegisterForm() {
  // The form holds a password: it must never be sent by the browser itself.
  const ready = useFormReady();
  const sending = useRef(false); // a quick double click can beat the disabled button
  const [step, setStep] = useState('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [taken, setTaken] = useState({});
  const [logoPreview, setLogoPreview] = useState(null);
  const [session, setLocalSession] = useState(null);
  const [code, setCode] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [status, setStatus] = useState('pending');
  const refInfo = useRef({ referralCode: '', source: '' });

  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref') || '';
    refInfo.current = /^CP[0-9A-F]{6,10}$/i.test(ref) ? { referralCode: ref.toUpperCase(), source: 'referral' } : { referralCode: '', source: ref.slice(0, 80) };
  }, []);

  const checkDuplicate = async (field, value) => {
    if (!value) return;
    try {
      const result = await instituteApi('/auth/check', { method: 'POST', auth: false, body: { [field]: value } });
      setTaken(current => ({ ...current, [field]: field === 'email' ? result.emailTaken : result.phoneTaken }));
    } catch { /* non-blocking */ }
  };

  const submit = async event => {
    event.preventDefault();
    if (sending.current) return;
    setError('');
    const form = new FormData(event.currentTarget);
    if (form.get('password') !== form.get('confirmPassword')) { setError('Passwords do not match'); return; }
    form.delete('confirmPassword');
    if (!form.get('logo')?.size) form.delete('logo');
    if (!form.get('whatsapp')) form.delete('whatsapp');
    form.set('social', JSON.stringify({ facebook: form.get('facebook') || '', instagram: form.get('instagram') || '', youtube: form.get('youtube') || '' }));
    for (const key of ['facebook', 'instagram', 'youtube']) form.delete(key);
    form.set('acceptTerms', form.get('acceptTerms') ? 'true' : 'false');
    form.set('referralCode', refInfo.current.referralCode);
    form.set('source', refInfo.current.source);
    sending.current = true;
    setBusy(true);
    try {
      const result = await instituteApi('/auth/register', { method: 'POST', auth: false, body: form });
      setSession({ token: result.token, institute: result.institute });
      setLocalSession(result);
      setDevOtp(result.devOtp || '');
      setStep('verify');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.gtag?.('event', 'institute_registered');
    } catch (submitError) {
      setError(submitError.message);
      if (submitError instanceof ApiError && submitError.code === 'email_taken') setTaken(current => ({ ...current, email: true }));
      if (submitError instanceof ApiError && submitError.code === 'phone_taken') setTaken(current => ({ ...current, phone: true }));
    } finally { sending.current = false; setBusy(false); }
  };

  const verify = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const result = await instituteApi('/auth/verify-email', { method: 'POST', body: { code } });
      setStatus(result.status);
      setStep('done');
    } catch (verifyError) { setError(verifyError.message); } finally { setBusy(false); }
  };
  const resend = async () => {
    setError('');
    try { const result = await instituteApi('/auth/resend-otp', { method: 'POST' }); setDevOtp(result.devOtp || ''); setError('A new code has been sent.'); } catch (resendError) { setError(resendError.message); }
  };

  if (step === 'verify') return <div className="nw-card nw-register nw-register--center">
    <MailCheck className="nw-register__icon" aria-hidden="true" />
    <h2>Check your email</h2>
    <p>We sent a 6-digit code to <strong>{session?.institute?.email}</strong>. Enter it to verify your account.</p>
    <form onSubmit={verify} className="nw-otp">
      <label className="ds-sr-only" htmlFor="otp">Verification code</label>
      <input id="otp" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" required pattern="\d{6}" autoFocus />
      <button className="ds-btn ds-btn--primary" disabled={busy || code.length !== 6}>{busy ? <Loader2 className="nw-spin" aria-hidden="true" /> : null} Verify</button>
    </form>
    {devOtp && <p className="nw-dev-note">Development mode code: <code>{devOtp}</code></p>}
    {error && <p className="nw-error" role="alert">{error}</p>}
    <p className="nw-muted">Didn’t get it? Check spam, or <button type="button" className="nw-link" onClick={resend}>send a new code</button>. You can also <Link href="/institute-dashboard">verify later from your dashboard</Link>.</p>
  </div>;

  if (step === 'done') return <div className="nw-card nw-register nw-register--center">
    <CheckCircle2 className="nw-register__icon nw-register__icon--ok" aria-hidden="true" />
    <h2>{status === 'approved' ? 'Your institute page is live!' : 'Registration received'}</h2>
    <p>{status === 'approved' ? 'Share your page with students and parents to start getting enquiries.' : 'Our team will review your details, usually within one working day. Meanwhile you can complete your profile, add offers and choose products.'}</p>
    <Link href="/institute-dashboard" className="ds-btn ds-btn--primary ds-btn--lg">Go to your dashboard</Link>
  </div>;

  return <form className="nw-card nw-register" method="post" onSubmit={submit} encType="multipart/form-data" noValidate={false}>
    <h2>Register your institute</h2>
    <p className="nw-muted">Takes about 2 minutes. Fields marked optional can be added later.</p>
    <div className="nw-form-grid">
      <Field label="Institute name"><input name="name" required maxLength={140} autoComplete="organization" /></Field>
      <Field label="Type"><select name="type" defaultValue="coaching-institute">{TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Owner / director name"><input name="ownerName" required maxLength={100} autoComplete="name" /></Field>
      <Field label="Mobile number" error={taken.phone ? 'Already registered — please sign in.' : ''}><input name="phone" required inputMode="tel" maxLength={15} pattern="(\+?91[\s\-]?)?0?[6-9]\d{9}" title="10-digit Indian mobile number" autoComplete="tel" onBlur={event => checkDuplicate('phone', event.target.value)} /></Field>
      <Field label="WhatsApp number" hint="(if different)"><input name="whatsapp" inputMode="tel" maxLength={15} pattern="(\+?91[\s\-]?)?0?[6-9]\d{9}" /></Field>
      <Field label="Email" error={taken.email ? 'Already registered — please sign in.' : ''}><input name="email" type="email" required maxLength={160} autoComplete="email" onBlur={event => checkDuplicate('email', event.target.value)} /></Field>
      <Field label="Password" hint="(min 8 characters)"><input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" /></Field>
      <Field label="Confirm password"><input name="confirmPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" /></Field>
      <Field label="City"><input name="city" required maxLength={80} autoComplete="address-level2" /></Field>
      <Field label="State"><select name="state" required defaultValue=""><option value="" disabled>Select state</option>{STATES.map(state => <option key={state}>{state}</option>)}</select></Field>
      <Field label="Full address"><input name="address" required maxLength={400} autoComplete="street-address" /></Field>
      <Field label="PIN code" hint="(optional)"><input name="pincode" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="postal-code" /></Field>
    </div>

    <details className="nw-more">
      <summary><ChevronDown aria-hidden="true" /> Add logo, description and links <small>(optional)</small></summary>
      <div className="nw-form-grid">
        <div className="nw-field nw-logo-upload">
          <span>Institute logo</span>
          <label className="nw-logo-drop">{logoPreview ? <img src={logoPreview} alt="Logo preview" /> : <ImagePlus aria-hidden="true" />}<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" onChange={event => { const file = event.target.files?.[0]; setLogoPreview(file ? URL.createObjectURL(file) : null); }} /><small>PNG, JPG or WebP, up to 5 MB</small></label>
        </div>
        <Field label="Exams / courses" hint="(comma separated)"><input name="exams" maxLength={300} placeholder="JEE, NEET, Foundation" /></Field>
        <Field label="About your institute"><textarea name="description" rows={4} maxLength={3000} /></Field>
        <Field label="Website"><input name="website" type="url" inputMode="url" maxLength={300} placeholder="https://" /></Field>
        <Field label="Facebook page"><input name="facebook" type="url" maxLength={300} placeholder="https://facebook.com/…" /></Field>
        <Field label="Instagram"><input name="instagram" type="url" maxLength={300} placeholder="https://instagram.com/…" /></Field>
        <Field label="YouTube"><input name="youtube" type="url" maxLength={300} placeholder="https://youtube.com/…" /></Field>
      </div>
    </details>

    <input type="text" name="website_url" tabIndex={-1} autoComplete="off" className="nw-hp" aria-hidden="true" />
    <label className="nw-check"><input type="checkbox" name="acceptTerms" required /> <span>I confirm these details are correct and agree to be listed on CoachingPromo. My basic listing stays free; paid services are optional and never charged automatically.</span></label>
    {error && <p className="nw-error" role="alert">{error}</p>}
    <button type="submit" className="ds-btn ds-btn--primary ds-btn--lg ds-btn--block" autoComplete="off" disabled={!ready || busy}>{busy ? <><Loader2 className="nw-spin" aria-hidden="true" /> Registering…</> : 'Register for free'}</button>
    <FormStatus ready={ready} />
    <p className="nw-muted nw-center">Already registered? <Link href="/institutes/login">Sign in</Link></p>
  </form>;
}
