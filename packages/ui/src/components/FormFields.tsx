// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

function deriveInputId(label: string, id?: string, name?: string): string {
  if (id) return id;
  if (name) return `field-${name}`;
  return `field-${label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;
}

import { cn } from '../lib/utils';

const inputStyles =
  'w-full bg-white/60 backdrop-blur-md border border-white/60 rounded-lg px-3 py-2.5 text-[var(--text-heading)] placeholder:text-[var(--text-muted)] text-sm shadow-[inset_0_1px_2px_rgba(0,0,0,0.03),inset_0_-0.5px_0_rgba(255,255,255,0.7)] focus:outline-none focus:border-[var(--accent-blue)] focus:ring-2 focus:ring-[var(--accent-blue)]/20 focus:bg-white/80 transition-all duration-200';

interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  optional?: boolean;
}

export function FormInput({
  label,
  error,
  optional,
  className,
  id: idProp,
  name,
  ...props
}: FormInputProps) {
  const inputId = deriveInputId(label, idProp, name);
  const errorId = error ? `${inputId}-error` : undefined;
  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-[var(--text-secondary)] text-sm">
        {label}
        {optional && <span className="text-[var(--text-muted)]"> (Optional)</span>}
        {!optional && props.required && <span className="text-[var(--accent-red)]"> *</span>}
      </label>
      <input
        id={inputId}
        aria-describedby={errorId}
        className={cn(inputStyles, className)}
        name={name}
        {...props}
      />
      {error && (
        <p id={errorId} className="text-[var(--accent-red)] text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface FormSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  optional?: boolean;
  options: { value: string; label: string }[];
  placeholder?: string;
}

export function FormSelect({
  label,
  error,
  optional,
  options,
  placeholder = 'Select...',
  className,
  id: idProp,
  name,
  ...props
}: FormSelectProps) {
  const inputId = deriveInputId(label, idProp, name);
  const errorId = error ? `${inputId}-error` : undefined;
  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-[var(--text-secondary)] text-sm">
        {label}
        {optional && <span className="text-[var(--text-muted)]"> (Optional)</span>}
      </label>
      <select
        id={inputId}
        aria-describedby={errorId}
        className={cn(inputStyles, className)}
        name={name}
        {...props}
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} className="text-[var(--accent-red)] text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface FormTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  optional?: boolean;
}

export function FormTextarea({
  label,
  error,
  optional,
  className,
  id: idProp,
  name,
  ...props
}: FormTextareaProps) {
  const inputId = deriveInputId(label, idProp, name);
  const errorId = error ? `${inputId}-error` : undefined;
  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-[var(--text-secondary)] text-sm">
        {label}
        {optional && <span className="text-[var(--text-muted)]"> (Optional)</span>}
      </label>
      <textarea
        id={inputId}
        aria-describedby={errorId}
        className={cn(inputStyles, 'resize-none', className)}
        name={name}
        {...props}
      />
      {error && (
        <p id={errorId} className="text-[var(--accent-red)] text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface SubmitButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
}

// UI Component: SubmitButton
// ------------------------------------------------------------
// *Postel's Law* – accepts any interaction (`loading` flag) and emits a clear
//  ARIA‑busy state for assistive tech.
// *Peak‑End Rule* – the toast shown on success includes an **Undo** action,
//  giving the user a memorable concluding moment.
// *Aesthetic‑Usability* – uses the accent‑blue palette with a smooth hover
//  transition for a polished feel.
export function SubmitButton({ loading, children, className, ...props }: SubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={loading || props.disabled}
      aria-busy={loading}
      className={cn(
        'bg-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/90 disabled:bg-[var(--bg-tertiary)] disabled:text-[var(--text-muted)]',
        'rounded-lg px-6 py-2.5 font-medium text-[var(--bg-secondary)] transition-colors',
        className
      )}
      {...props}
    >
      {loading ? 'Saving...' : children}
    </button>
  );
}
