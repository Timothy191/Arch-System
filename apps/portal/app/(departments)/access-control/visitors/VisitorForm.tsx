'use client';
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

import { Button } from '@repo/ui/components/ui/button';
import { Input } from '@repo/ui/components/ui/input';
import { GlassCard } from '@repo/ui/GlassCard';
import { Clock, Loader2, Plus, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { toast } from 'sonner';
import { registerVisitor } from '../actions';
import { VISITOR_AUTO_EXIT_HOURS } from './visitor-auto-exit';

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      disabled={pending}
      className="w-full bg-accent-cyan text-bg-secondary shadow-diffusion-cyan transition-all hover:bg-accent-cyan/90"
    >
      {pending ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Registering...
        </>
      ) : (
        <>
          <Plus className="mr-2 h-4 w-4" />
          Register &amp; Issue Badge
        </>
      )}
    </Button>
  );
}

export function VisitorForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function clientAction(formData: FormData) {
    setError(null);
    try {
      const result = await registerVisitor(formData);
      if (result.success) {
        const badgeSuffix = result.qrCode ? ` Badge: ${result.qrCode}` : '';
        toast.success('Visitor registered successfully', {
          description: `${formData.get('first_name')} ${formData.get('surname')} has been checked in.${badgeSuffix}`,
        });
        formRef.current?.reset();
        router.refresh();
      } else {
        setError('Failed to register visitor. Please try again.');
        toast.error('Registration failed');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred';
      setError(message);
      toast.error('An error occurred', {
        description: message,
      });
    }
  }

  return (
    <GlassCard>
      <div className="mb-6 flex items-center space-x-2">
        <div className="rounded-lg bg-[var(--accent-blue)]/10 p-2">
          <Users className="h-5 w-5 text-[var(--accent-blue)]" />
        </div>
        <h3 className="font-semibold text-[var(--text-heading)]">New Registration</h3>
      </div>

      <form ref={formRef} action={clientAction} className="space-y-4">
        <div className="space-y-2">
          <label
            htmlFor="first_name"
            className="block font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
          >
            First Name
          </label>
          <Input
            id="first_name"
            name="first_name"
            placeholder="John"
            required
            className="border-[var(--border-default)] bg-[var(--bg-tertiary)]"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="surname"
            className="block font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
          >
            Surname
          </label>
          <Input
            id="surname"
            name="surname"
            placeholder="Doe"
            required
            className="border-[var(--border-default)] bg-[var(--bg-tertiary)]"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="company"
            className="block font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
          >
            Company / Agency
          </label>
          <Input
            id="company"
            name="company"
            placeholder="Acme Corp"
            className="border-[var(--border-default)] bg-[var(--bg-tertiary)]"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="visiting"
            className="block font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
          >
            Person / Department Visiting
          </label>
          <Input
            id="visiting"
            name="visiting"
            placeholder="Control Room / Site Host"
            className="border-[var(--border-default)] bg-[var(--bg-tertiary)]"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="id_number"
            className="block font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
          >
            ID / Passport Number
          </label>
          <Input
            id="id_number"
            name="id_number"
            placeholder="8901015009087"
            className="border-[var(--border-default)] bg-[var(--bg-tertiary)]"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="reason"
            className="block font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
          >
            Reason for Visit
          </label>
          <Input
            id="reason"
            name="reason"
            placeholder="Maintenance, Audit, etc."
            className="border-[var(--border-default)] bg-[var(--bg-tertiary)]"
          />
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-[var(--accent-amber)]/25 bg-[var(--accent-amber)]/10 p-2.5 text-[var(--text-secondary)] text-xs">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]" />
          <span>
            Temporary visitor badges expire after 8 hours, and visitors are automatically checked
            out after {VISITOR_AUTO_EXIT_HOURS} hours on-site.
          </span>
        </div>

        {error && <p className="mt-2 font-medium text-[var(--accent-red)] text-xs">{error}</p>}

        <div className="pt-4">
          <SubmitButton />
        </div>
      </form>
    </GlassCard>
  );
}
