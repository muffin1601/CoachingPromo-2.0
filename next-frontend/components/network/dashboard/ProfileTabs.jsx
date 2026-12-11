"use client";
import { useEffect, useState } from 'react';
import { Check, Copy, Download, ImagePlus, Loader2, MessageCircle, Plus, Tag, Trash2, Users } from 'lucide-react';
import { EmptyState, useConfirm } from '@/components/ui';
import { instituteApi, formatDate } from '@/lib/network-client';
import { TYPE_OPTIONS } from '@/lib/network';

export function Notice({ state }) {
  if (!state?.text) return null;
  return <p className={state.type === 'error' ? 'nw-error' : 'nw-ok'} role={state.type === 'error' ? 'alert' : 'status'}>{state.text}</p>;
}
export const useNotice = () => {
  const [notice, setNotice] = useState({});
  const wrap = async (fn, okText) => {
    setNotice({});
    try { await fn(); if (okText) setNotice({ type: 'ok', text: okText }); return true; } catch (error) { setNotice({ type: 'error', text: error.message }); return false; }
  };
  return [notice, wrap];
};

function ImageField({ kind, label, value, reload, readOnly }) {
  const [busy, setBusy] = useState(false);
  const [notice, wrap] = useNotice();
  const upload = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const form = new FormData(); form.append('file', file);
    setBusy(true);
    await wrap(async () => { await instituteApi(`/me/media/${kind}`, { method: 'POST', body: form }); await reload(); }, `${label} updated`);
    setBusy(false); event.target.value = '';
  };
  const remove = () => wrap(async () => { await instituteApi(`/me/media/${kind}`, { method: 'DELETE' }); await reload(); });
  return <div className={`nw-image-field nw-image-field--${kind}`}>
    <span className="nw-field-label">{label}</span>
    <div className="nw-image-field__preview">{value ? <img src={value} alt={`${label} preview`} /> : <ImagePlus aria-hidden="true" />}</div>
    {!readOnly && <div className="nw-row">
      <label className="ds-btn ds-btn--outline ds-btn--sm">{busy ? <Loader2 className="nw-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />} {value ? 'Replace' : 'Upload'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={upload} /></label>
      {value && <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={remove}><Trash2 aria-hidden="true" /> Remove</button>}
    </div>}
    <small className="nw-muted">{kind === 'logo' ? 'Square image works best.' : 'Wide image, at least 1600 × 500.'} PNG/JPG/WebP up to 5 MB.</small>
    <Notice state={notice} />
  </div>;
}

export function ProfileTab({ data, reload, readOnly }) {
  const inst = data.institute;
  const [notice, wrap] = useNotice();
  const [busy, setBusy] = useState(false);
  const save = async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const body = {
      name: form.name, type: form.type, ownerName: form.ownerName, phone: form.phone, whatsapp: form.whatsapp, city: form.city, state: form.state,
      address: form.address, pincode: form.pincode, description: form.description, website: form.website, exams: form.exams,
      established: form.established ? Number(form.established) : undefined,
      social: { facebook: form.facebook, instagram: form.instagram, youtube: form.youtube, linkedin: form.linkedin, x: form.x },
    };
    setBusy(true);
    await wrap(async () => { await instituteApi('/me/profile', { method: 'PUT', body }); await reload(); }, 'Profile saved');
    setBusy(false);
  };
  return <section aria-labelledby="pf-title">
    <header className="nw-dash__head"><h1 id="pf-title">Profile & public page</h1><p className="nw-muted">This information appears on your public page{inst.status === 'approved' ? <> at <a href={data.publicUrl} target="_blank" rel="noopener noreferrer">{data.publicUrl.replace(/^https?:\/\//, '')}</a></> : ' once approved'}.</p></header>
    <div className="nw-card nw-images">
      <ImageField kind="logo" label="Logo" value={inst.logo} reload={reload} readOnly={readOnly} />
      <ImageField kind="cover" label="Cover banner" value={inst.cover} reload={reload} readOnly={readOnly} />
    </div>
    <form className="nw-card" onSubmit={save}>
      <fieldset disabled={readOnly || busy} className="nw-form-grid">
        <label className="nw-field"><span>Institute name</span><input name="name" defaultValue={inst.name} required maxLength={140} /></label>
        <label className="nw-field"><span>Type</span><select name="type" defaultValue={inst.type}>{TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="nw-field"><span>Owner / director</span><input name="ownerName" defaultValue={inst.ownerName} required maxLength={100} /></label>
        <label className="nw-field"><span>Established (year)</span><input name="established" type="number" min="1800" max={new Date().getFullYear()} defaultValue={inst.established || ''} /></label>
        <label className="nw-field"><span>Mobile</span><input name="phone" defaultValue={inst.phone} required inputMode="tel" /></label>
        <label className="nw-field"><span>WhatsApp</span><input name="whatsapp" defaultValue={inst.whatsapp} inputMode="tel" /></label>
        <label className="nw-field"><span>City</span><input name="city" defaultValue={inst.city} required /></label>
        <label className="nw-field"><span>State</span><input name="state" defaultValue={inst.state} required /></label>
        <label className="nw-field nw-span-2"><span>Full address</span><input name="address" defaultValue={inst.address} required maxLength={400} /></label>
        <label className="nw-field"><span>PIN code</span><input name="pincode" defaultValue={inst.pincode} inputMode="numeric" pattern="\d{6}" /></label>
        <label className="nw-field"><span>Exams / courses</span><input name="exams" defaultValue={(inst.exams || []).join(', ')} placeholder="JEE, NEET" /></label>
        <label className="nw-field nw-span-2"><span>About your institute</span><textarea name="description" rows={6} defaultValue={inst.description} maxLength={3000} /></label>
        <label className="nw-field"><span>Website</span><input name="website" type="url" defaultValue={inst.website} placeholder="https://" /></label>
        <label className="nw-field"><span>Facebook</span><input name="facebook" type="url" defaultValue={inst.social?.facebook} /></label>
        <label className="nw-field"><span>Instagram</span><input name="instagram" type="url" defaultValue={inst.social?.instagram} /></label>
        <label className="nw-field"><span>YouTube</span><input name="youtube" type="url" defaultValue={inst.social?.youtube} /></label>
        <label className="nw-field"><span>LinkedIn</span><input name="linkedin" type="url" defaultValue={inst.social?.linkedin} /></label>
        <label className="nw-field"><span>X (Twitter)</span><input name="x" type="url" defaultValue={inst.social?.x} /></label>
      </fieldset>
      <p className="nw-small nw-muted">Login email: {inst.email}. Your page address stays the same if you rename the institute.</p>
      <Notice state={notice} />
      {!readOnly && <button className="ds-btn ds-btn--primary" disabled={busy}>{busy && <Loader2 className="nw-spin" aria-hidden="true" />} Save profile</button>}
    </form>
  </section>;
}

export function ShareTab({ data }) {
  const [share, setShare] = useState(null);
  const [copied, setCopied] = useState('');
  useEffect(() => { instituteApi('/me/share').then(setShare).catch(() => setShare(false)); }, []);
  const copy = async (key, text, source) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 2000); } catch { /* blocked */ }
    if (source) instituteApi('/me/share/track', { method: 'POST', body: { source } }).catch(() => {});
  };
  if (share === null) return <p className="nw-muted">Loading…</p>;
  if (share === false) return <p className="nw-error">Could not load share tools.</p>;
  const name = data.institute.name;
  const waText = `We are now listed on CoachingPromo! See our courses, offers and contact details: ${share.links.whatsapp}`;
  return <section aria-labelledby="sh-title">
    <header className="nw-dash__head"><h1 id="sh-title">Share & QR code</h1><p className="nw-muted">Every link below is tracked, so you can see in Visitor statistics which channel brings visitors.</p></header>
    {!share.live && <div className="nw-banner"><p>Your page goes live after approval. You can prepare your materials now.</p></div>}
    <div className="nw-two">
      <div className="nw-card">
        <h2>Your page link</h2>
        <div className="nw-copy"><input readOnly value={share.links.copy} aria-label="Page link" onFocus={event => event.target.select()} /><button type="button" className="ds-btn ds-btn--dark ds-btn--sm" onClick={() => copy('link', share.links.copy, 'copy')}>{copied === 'link' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {copied === 'link' ? 'Copied' : 'Copy'}</button></div>
        <div className="nw-row nw-wrap">
          <a className="ds-btn ds-btn--primary ds-btn--sm" href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" onClick={() => instituteApi('/me/share/track', { method: 'POST', body: { source: 'whatsapp' } }).catch(() => {})}><MessageCircle aria-hidden="true" /> Share on WhatsApp</a>
          <a className="ds-btn ds-btn--outline ds-btn--sm" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(share.links.facebook)}`} target="_blank" rel="noopener noreferrer">Facebook</a>
          <a className="ds-btn ds-btn--outline ds-btn--sm" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(share.links.linkedin)}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <a className="ds-btn ds-btn--outline ds-btn--sm" href={`mailto:?subject=${encodeURIComponent(`${name} on CoachingPromo`)}&body=${encodeURIComponent(share.links.email)}`}>Email</a>
        </div>
        <h3>Ideas</h3>
        <ul className="nw-tips"><li>Post the link in your student and parent WhatsApp groups.</li><li>Add it to your Instagram bio and Google Business profile.</li><li>Print the QR code on admission forms, posters and visiting cards.</li></ul>
      </div>
      <div className="nw-card nw-qr-card">
        <h2>QR code</h2>
        {share.live ? <img src={share.qr.svg} alt={`QR code linking to ${name}'s page`} width="220" height="220" className="nw-qr" /> : <p className="nw-muted">Available after approval.</p>}
        {share.live && <div className="nw-row nw-wrap"><a className="ds-btn ds-btn--outline ds-btn--sm" href={`${share.qr.png}?download=1`} download><Download aria-hidden="true" /> PNG (print)</a><a className="ds-btn ds-btn--outline ds-btn--sm" href={`${share.qr.svg}?download=1`} download><Download aria-hidden="true" /> SVG</a></div>}
      </div>
    </div>
    <div className="nw-card">
      <h2>Education Partner badge</h2>
      <p className="nw-muted">Add this badge to your website. It links to your CoachingPromo page.</p>
      <div className="nw-badge-preview"><img src="/assets/institute-network/partner-badge.svg" alt="CoachingPromo Education Partner badge" width="180" height="60" /></div>
      <div className="nw-copy"><textarea readOnly rows={3} value={share.badgeHtml} aria-label="Badge HTML code" onFocus={event => event.target.select()} /><button type="button" className="ds-btn ds-btn--dark ds-btn--sm" onClick={() => copy('badge', share.badgeHtml, 'badge')}>{copied === 'badge' ? 'Copied' : 'Copy code'}</button></div>
    </div>
    <div className="nw-card">
      <h2><Users aria-hidden="true" /> Invite other institutes</h2>
      <p className="nw-muted">Know another institute that should be listed? Share your invite link. Institutes you’ve invited: <strong>{share.referral.count}</strong></p>
      <div className="nw-copy"><input readOnly value={share.referral.url} aria-label="Invite link" /><button type="button" className="ds-btn ds-btn--dark ds-btn--sm" onClick={() => copy('ref', share.referral.url)}>{copied === 'ref' ? 'Copied' : 'Copy'}</button></div>
    </div>
  </section>;
}

export function OffersTab({ data, reload, readOnly }) {
  const offers = data.institute.offers || [];
  const [notice, wrap] = useNotice();
  const [editing, setEditing] = useState(null);
  const limit = data.access.limits.offers;
  const submit = async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const body = { title: form.title, description: form.description, validUntil: form.validUntil || undefined, active: form.active === 'on' };
    const ok = await wrap(async () => {
      await instituteApi(editing === 'new' ? '/me/offers' : `/me/offers/${editing}`, { method: editing === 'new' ? 'POST' : 'PUT', body });
      await reload();
    }, 'Offer saved');
    if (ok) setEditing(null);
  };
  const [confirm, confirmDialog] = useConfirm();
  const remove = async id => { if (await confirm({ title: 'Delete this offer?', message: 'It will be removed from your public page straight away.', confirmLabel: 'Delete offer' })) wrap(async () => { await instituteApi(`/me/offers/${id}`, { method: 'DELETE' }); await reload(); }); };
  const current = offers.find(offer => offer._id === editing);
  return <section aria-labelledby="of-title">
    <header className="nw-dash__head nw-row-between"><div><h1 id="of-title">Offers</h1><p className="nw-muted">Admission offers, scholarships or fee discounts shown on your page. {offers.length}/{limit} used.</p></div>
      {!readOnly && offers.length < limit && !editing && <button className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => setEditing('new')}><Plus aria-hidden="true" /> Add offer</button>}</header>
    {confirmDialog}<Notice state={notice} />
    {editing && <form className="nw-card" onSubmit={submit} key={editing}>
      <div className="nw-form-grid">
        <label className="nw-field nw-span-2"><span>Title</span><input name="title" required maxLength={120} defaultValue={current?.title} placeholder="e.g. 20% early-bird discount for JEE 2027 batch" /></label>
        <label className="nw-field nw-span-2"><span>Details</span><textarea name="description" rows={3} maxLength={600} defaultValue={current?.description} /></label>
        <label className="nw-field"><span>Valid until (optional)</span><input name="validUntil" type="date" defaultValue={current?.validUntil?.slice(0, 10)} /></label>
        <label className="nw-check"><input type="checkbox" name="active" defaultChecked={current ? current.active : true} /> <span>Show on my page</span></label>
      </div>
      <div className="nw-row"><button className="ds-btn ds-btn--primary ds-btn--sm">Save</button><button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => setEditing(null)}>Cancel</button></div>
    </form>}
    {!offers.length && !editing ? <div className="nw-card"><EmptyState icon={Tag} title="No offers yet" action={!readOnly && offers.length < limit ? <button className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => setEditing('new')}><Plus aria-hidden="true" /> Add your first offer</button> : null}>Early-bird discounts, scholarships or fee offers make your page more attractive to students.</EmptyState></div>
      : <ul className="nw-list">{offers.map(offer => <li key={offer._id} className="nw-card nw-row-between"><div><strong>{offer.title}</strong> {!offer.active && <span className="nw-badge">Hidden</span>}<p className="nw-muted">{offer.description}</p>{offer.validUntil && <small>Valid until {formatDate(offer.validUntil)}</small>}</div>
        {!readOnly && <div className="nw-row"><button className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => setEditing(offer._id)}>Edit</button><button className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => remove(offer._id)} aria-label={`Delete ${offer.title}`}><Trash2 aria-hidden="true" /></button></div>}</li>)}</ul>}
  </section>;
}
