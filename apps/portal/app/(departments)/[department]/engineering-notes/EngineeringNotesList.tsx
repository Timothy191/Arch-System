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

import { AutoAnimateList } from '@repo/ui/AnimatedList';
import { GlassCard } from '@repo/ui/GlassCard';
import { cn } from '@repo/ui/lib/utils';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { memo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { updateEngineeringNoteStatus } from './actions';

export interface EngineeringNote {
  id: string;
  shift_type: 'day' | 'night';
  issue_type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  machine_id: string | null;
  description: string;
  action_taken: string | null;
  requires_follow_up: boolean;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  created_at: string;
  source?: 'engineering_note' | 'breakdown' | 'engineering_activity' | 'tire_inspection';
  machine?: {
    name: string;
    sites?: { name: string }[] | { name: string } | null;
  } | null;
}

interface EngineeringNotesListProps {
  notes: EngineeringNote[];
}

const ISSUE_TYPE_CLASSES: Record<string, string> = {
  mechanical: 'bg-[var(--text-heading)] text-white',
  electrical: 'bg-[var(--text-secondary)] text-white',
  structural: 'bg-[var(--text-muted)] text-white',
  hydraulic: 'bg-[var(--accent-blue)] text-white',
  breakdown: 'bg-accent-red text-white',
  activity: 'bg-[var(--accent-blue)] text-white',
  tire_inspection: 'bg-accent-green text-white',
  other: 'bg-[var(--bg-tertiary)] text-[var(--text-heading)]',
};

const SOURCE_LABELS: Record<
  NonNullable<EngineeringNote['source']>,
  { label: string; className: string }
> = {
  engineering_note: {
    label: 'Engineering Note',
    className:
      'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-default)]',
  },
  breakdown: {
    label: 'Engineering Breakdown',
    className: 'bg-accent-red/10 text-accent-red border-accent-red/20',
  },
  engineering_activity: {
    label: 'Engineering Activity',
    className:
      'bg-[var(--accent-blue)]/10 text-[var(--accent-blue)] border-[var(--accent-blue)]/20',
  },
  tire_inspection: {
    label: 'Tire Inspection',
    className: 'bg-accent-green/10 text-accent-green border-accent-green/20',
  },
};

const SEVERITY_CLASSES: Record<string, string> = {
  low: 'border-accent-green/30 bg-accent-green/10 text-accent-green',
  medium: 'border-[var(--border-emphasis)] bg-[var(--bg-tertiary)] text-[var(--text-secondary)]',
  high: 'border-accent-amber/30 bg-accent-amber/10 text-accent-amber',
  critical: 'border-accent-red/30 bg-accent-red/10 text-accent-red',
};

const STATUS_CLASSES: Record<string, string> = {
  open: 'border-[var(--accent-blue)]/30 bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]',
  in_progress: 'border-accent-amber/30 bg-accent-amber/10 text-accent-amber',
  resolved: 'border-accent-green/30 bg-accent-green/10 text-accent-green',
  closed: 'border-[var(--border-default)] bg-[var(--bg-tertiary)] text-[var(--text-muted)]',
};

function formatTime(dateStr: string) {
  return new Date(dateStr).toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Johannesburg',
  });
}

function formatIssueTypeLabel(issueType: string) {
  const formatted = issueType.replace(/_/g, ' ');
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function EngineeringNotesList({ notes }: EngineeringNotesListProps) {
  if (notes.length === 0) {
    return (
      <GlassCard>
        <p className="py-8 text-center text-[var(--text-muted)] text-sm">
          No engineering issues, breakdowns, or activities logged today.
        </p>
      </GlassCard>
    );
  }

  // Group by shift
  const dayNotes = notes.filter((n) => n.shift_type === 'day');
  const nightNotes = notes.filter((n) => n.shift_type === 'night');

  return (
    <div className="space-y-4">
      {dayNotes.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-2 font-medium text-accent-blue text-sm">
            <span className="h-2 w-2 rounded-full bg-accent-blue"></span>
            Day Shift
          </h4>
          <AutoAnimateList className="space-y-2">
            {dayNotes.map((note) => (
              <NoteCard key={note.id} note={note} />
            ))}
          </AutoAnimateList>
        </div>
      )}

      {nightNotes.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-2 font-medium text-accent-blue text-sm">
            <span className="h-2 w-2 rounded-full bg-accent-blue"></span>
            Night Shift
          </h4>
          <AutoAnimateList className="space-y-2">
            {nightNotes.map((note) => (
              <NoteCard key={note.id} note={note} />
            ))}
          </AutoAnimateList>
        </div>
      )}
    </div>
  );
}

function NoteCard({ note }: { note: EngineeringNote }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<EngineeringNote['status']>(note.status);

  const issueClass =
    ISSUE_TYPE_CLASSES[note.issue_type] ?? 'bg-[var(--bg-tertiary)] text-[var(--text-heading)]';
  const severityClass =
    SEVERITY_CLASSES[note.severity] ??
    'border-[var(--border-default)] bg-[var(--bg-tertiary)] text-[var(--text-muted)]';
  const statusClass =
    STATUS_CLASSES[status] ??
    'border-[var(--border-default)] bg-[var(--bg-tertiary)] text-[var(--text-muted)]';
  const sourceBadge = note.source ? SOURCE_LABELS[note.source] : null;
  const isEditableNote = !note.source || note.source === 'engineering_note';
  const canResolveOrClose = status === 'open' || status === 'in_progress';

  const handleStatusChange = (nextStatus: EngineeringNote['status']) => {
    const previousStatus = status;
    setStatus(nextStatus);
    startTransition(async () => {
      try {
        await updateEngineeringNoteStatus({
          noteId: note.id,
          status: nextStatus,
        });
        toast.success(
          nextStatus === 'resolved'
            ? 'Engineering note marked as resolved'
            : nextStatus === 'closed'
              ? 'Engineering note closed'
              : 'Engineering note reopened'
        );
        router.refresh();
      } catch (err) {
        setStatus(previousStatus);
        toast.error(
          err instanceof Error ? err.message : 'Failed to update engineering note status'
        );
      }
    });
  };

  return (
    <GlassCard className={`py-3 ${note.severity === 'critical' ? 'border-accent-red/30' : ''}`}>
      <div className="space-y-3">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Source Badge */}
          {sourceBadge && (
            <span
              className={`rounded border px-2 py-1 font-medium text-xs ${sourceBadge.className}`}
            >
              {sourceBadge.label}
            </span>
          )}

          {/* Issue Type */}
          <span className={cn('rounded px-2 py-1 font-medium text-xs', issueClass)}>
            {formatIssueTypeLabel(note.issue_type)}
          </span>

          {/* Severity */}
          <span className={cn('rounded border px-2 py-1 font-medium text-xs', severityClass)}>
            {note.severity.toUpperCase()}
          </span>

          {/* Status */}
          <span className={cn('rounded border px-2 py-1 font-medium text-xs', statusClass)}>
            {status.replace('_', ' ').toUpperCase()}
          </span>

          {/* Machine & Site */}
          {note.machine &&
            (() => {
              const siteName = Array.isArray(note.machine.sites)
                ? note.machine.sites[0]?.name
                : (note.machine.sites as { name: string } | null | undefined)?.name;
              return (
                <span className="flex items-center gap-1.5 text-[var(--text-muted)] text-xs">
                  {note.machine.name}
                  {siteName && (
                    <>
                      <span className="text-[var(--border-emphasis)]">·</span>
                      <span className="text-[var(--accent-blue)]">{siteName}</span>
                    </>
                  )}
                </span>
              );
            })()}

          {/* Time */}
          <span className="ml-auto text-[var(--text-muted)] text-xs">
            {formatTime(note.created_at)}
          </span>
        </div>

        {/* Description */}
        <p className="text-[var(--text-heading)] text-sm">{note.description}</p>

        {/* Action Taken */}
        {note.action_taken && (
          <div className="text-sm">
            <span className="text-[var(--accent-blue)]">Action:</span>{' '}
            <span className="text-[var(--text-secondary)]">{note.action_taken}</span>
          </div>
        )}

        {/* Footer: Follow-up Flag + Resolution Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {note.requires_follow_up && canResolveOrClose ? (
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-accent-blue"></span>
              <span className="text-accent-blue text-xs">Follow-up required</span>
            </div>
          ) : (
            <span />
          )}

          {isEditableNote && (
            <div className="flex items-center gap-2">
              {canResolveOrClose ? (
                <>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleStatusChange('resolved')}
                    className="inline-flex items-center gap-1 rounded-md border border-accent-green/30 bg-accent-green/10 px-2.5 py-1 font-medium text-accent-green text-xs transition-colors hover:bg-accent-green/20 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Resolve
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleStatusChange('closed')}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-secondary)] px-2.5 py-1 font-medium text-[var(--text-secondary)] text-xs transition-colors hover:bg-[var(--bg-tertiary)] disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Close
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleStatusChange('open')}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-secondary)] px-2.5 py-1 font-medium text-[var(--text-secondary)] text-xs transition-colors hover:bg-[var(--bg-tertiary)] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reopen
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </GlassCard>
  );
}

// AGENT-TRACE: Memoize EngineeringNotesList — notes prop is stable across renders;
// prevents re-rendering the entire list + individual GlassCard items.
const MemoizedEngineeringNotesList = memo(EngineeringNotesList);

export { MemoizedEngineeringNotesList as EngineeringNotesList };
