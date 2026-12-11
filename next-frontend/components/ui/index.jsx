"use client";
// Shared UI primitives used by storefront, account, institute and admin screens.
// Styles: styles/ui.css (design tokens come from styles/design-system.css).
import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Info, Loader2, TriangleAlert } from 'lucide-react';

/** Labelled form field. `hint` sits under the label; `error` replaces it and is announced. */
export function Field({ label, hint, error, required, optional, children, className = '' }) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const control = typeof children === 'function' ? children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined }) : children;
  return <div className={`ui-field ${error ? 'is-invalid' : ''} ${className}`}>
    <label htmlFor={id} className="ui-field__label">
      {label}{required && <span className="ui-field__req" aria-hidden="true"> *</span>}{optional && <span className="ui-field__opt"> (optional)</span>}
    </label>
    {control}
    {error ? <p id={`${id}-error`} className="ui-field__error" role="alert"><AlertCircle aria-hidden="true" />{error}</p> : hint ? <p id={`${id}-hint`} className="ui-field__hint">{hint}</p> : null}
  </div>;
}

/** Password input with an accessible show/hide toggle. Pass the props Field gives you. */
export function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  return <div className="ui-password">
    <input {...props} type={visible ? 'text' : 'password'} className="ui-input" />
    <button type="button" className="ui-password__toggle" onClick={() => setVisible(value => !value)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}>
      {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
    </button>
  </div>;
}

const ALERT_ICONS = { error: AlertCircle, success: CheckCircle2, warning: TriangleAlert, info: Info };
/** Inline message. `tone`: info | success | warning | error. */
export function Alert({ tone = 'info', title, children, className = '' }) {
  const Icon = ALERT_ICONS[tone] || Info;
  return <div className={`ui-alert ui-alert--${tone} ${className}`} role={tone === 'error' ? 'alert' : 'status'}>
    <Icon aria-hidden="true" />
    <div>{title && <strong>{title}</strong>}{children && <div>{children}</div>}</div>
  </div>;
}

/** Submit button with a busy state that keeps its width. */
export function SubmitButton({ busy, busyLabel, children, className = 'ds-btn ds-btn--primary ds-btn--block', ...rest }) {
  return <button type="submit" className={className} disabled={busy || rest.disabled} aria-busy={busy || undefined} {...rest}>
    {busy && <Loader2 className="ui-spin" aria-hidden="true" />}{busy && busyLabel ? busyLabel : children}
  </button>;
}

/** Empty / zero-data state with an optional action. */
export function EmptyState({ icon: Icon, title, children, action, compact = false }) {
  return <div className={`ui-empty${compact ? ' ui-empty--compact' : ''}`}>
    {Icon && <span className="ui-empty__icon"><Icon aria-hidden="true" /></span>}
    <p className="ui-empty__title">{title}</p>
    {children && <p className="ui-empty__text">{children}</p>}
    {action && <div className="ui-empty__action">{action}</div>}
  </div>;
}

/** Centered card layout for sign-in, registration and password screens. */
export function AuthShell({ eyebrow, title, subtitle, children, footer, aside }) {
  return <div className="ui-auth">
    <div className={`ui-auth__grid${aside ? ' ui-auth__grid--split' : ''}`}>
      {aside && <aside className="ui-auth__aside">{aside}</aside>}
      <section className="ui-auth__card" aria-labelledby="auth-title">
        {eyebrow && <p className="ds-eyebrow">{eyebrow}</p>}
        <h1 id="auth-title" className="ui-auth__title">{title}</h1>
        {subtitle && <p className="ui-auth__subtitle">{subtitle}</p>}
        {children}
        {footer && <div className="ui-auth__footer">{footer}</div>}
      </section>
    </div>
  </div>;
}

/**
 * Modal confirmation built on <dialog> (focus trap, Escape and backdrop close are native).
 * Usage: const [confirm, confirmDialog] = useConfirm(); render {confirmDialog};
 *   if (await confirm({ title, message, confirmLabel, tone: 'danger' | 'primary' })) ...
 * With `input: { label, defaultValue, type, required, match, placeholder }` it collects one value
 * and resolves to the trimmed string, or null when cancelled (same contract as window.prompt).
 * `match` requires the exact text to be typed before the confirm button is enabled.
 */
export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', tone = 'danger', input, onResult }) {
  const ref = useRef(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) { setValue(input?.defaultValue ?? ''); dialog.showModal(); }
    if (!open && dialog.open) dialog.close();
  }, [open, input]);
  const cancel = () => onResult(input ? null : false);
  const blocked = input && ((input.required !== false && !String(value).trim()) || (input.match && value.trim() !== input.match));
  const submit = event => { event.preventDefault(); if (blocked) return; onResult(input ? String(value).trim() : true); };
  return <dialog ref={ref} className="ui-dialog" aria-labelledby="ui-dialog-title" onCancel={event => { event.preventDefault(); cancel(); }} onClick={event => { if (event.target === event.currentTarget) cancel(); }}>
    <form method="dialog" onSubmit={submit}>
      <div className="ui-dialog__body">
        <span className={`ui-dialog__icon ui-dialog__icon--${tone}`}><TriangleAlert aria-hidden="true" /></span>
        <div>
          <h2 id="ui-dialog-title">{title}</h2>
          {message && <p>{message}</p>}
          {input && open && <div className="ui-field ui-dialog__field">
            <label className="ui-field__label" htmlFor="ui-dialog-input">{input.label}</label>
            <input id="ui-dialog-input" className="ui-input" type={input.type || 'text'} value={value} placeholder={input.placeholder} min={input.min} max={input.max} step={input.step} autoComplete="off" autoFocus onChange={event => setValue(event.target.value)} />
            {input.match && <p className="ui-field__hint">Type <strong>{input.match}</strong> to continue.</p>}
          </div>}
        </div>
      </div>
      <div className="ui-dialog__actions">
        <button type="button" className="ui-btn ui-btn--secondary" onClick={cancel} autoFocus={!input}>{cancelLabel}</button>
        <button type="submit" className={`ui-btn ${tone === 'danger' ? 'ui-btn--danger' : 'ui-btn--primary'}`} disabled={blocked}>{confirmLabel}</button>
      </div>
    </form>
  </dialog>;
}

export function useConfirm() {
  const [state, setState] = useState(null);
  const confirm = options => new Promise(resolve => setState({ ...options, resolve }));
  const dialog = <ConfirmDialog open={Boolean(state)} {...(state || {})} onResult={result => { state?.resolve(result); setState(null); }} />;
  return [confirm, dialog];
}
