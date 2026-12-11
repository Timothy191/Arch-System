'use client';
/* cspell:ignore imei */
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

import { Divider } from '@repo/ui/Divider';
import { GlassCard } from '@repo/ui/GlassCard';
import { cn } from '@repo/ui/lib/utils';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  QrCode,
  Search,
  Wrench,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  type AuditCondition,
  type AuditEquipmentSnapshot,
  type EquipmentAuditLogEntry,
  recordEquipmentAudit,
} from './actions';
import { ScannerAuditModal } from './ScannerAuditModal';
import { ScannerInventoryTables } from './ScannerInventoryTables';

export type AuditEquipmentMode = 'scanner-audit' | 'tools-audit';

interface AuditEquipmentWorkspaceClientProps {
  readonly mode: AuditEquipmentMode;
  readonly initialSnapshot: AuditEquipmentSnapshot;
}

const CONDITION_BADGE_CLASS: Record<AuditCondition, string> = {
  pass: 'border-accent-green/30 bg-accent-green/10 text-accent-green',
  attention: 'border-accent-gold/35 bg-accent-gold/10 text-accent-gold',
  damaged: 'border-accent-gold/40 bg-accent-gold/15 text-accent-gold',
  fail: 'border-accent-red/30 bg-accent-red/10 text-accent-red',
};

const INPUT_CLASS =
  'w-full rounded-lg border border-black/10 bg-white/90 px-3 py-2 text-sm text-[var(--text-heading)] focus:border-[var(--accent-blue)] focus:outline-none';

export function AuditEquipmentWorkspaceClient({
  mode,
  initialSnapshot,
}: AuditEquipmentWorkspaceClientProps) {
  const isScannerMode = mode === 'scanner-audit';

  const [isScannerModalOpen, setIsScannerModalOpen] = useState(false);
  const [auditHistory, setAuditHistory] = useState<readonly EquipmentAuditLogEntry[]>(
    initialSnapshot.auditHistory
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [conditionFilter, setConditionFilter] = useState<'all' | AuditCondition>('all');

  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [location, setLocation] = useState(isScannerMode ? 'Main Security Gate' : 'Workshop Bay 1');
  const [condition, setCondition] = useState<AuditCondition>('pass');
  const [calibrationValid, setCalibrationValid] = useState(true);
  const [notes, setNotes] = useState('');
  const [isPending, startTransition] = useTransition();

  const summary = useMemo(
    () => ({
      totalAssets:
        initialSnapshot.scannerInventory.length > 0
          ? initialSnapshot.scannerInventory.length
          : initialSnapshot.assets.length,
      passedAudits: auditHistory.filter((entry) => entry.condition === 'pass').length,
      attentionAudits: auditHistory.filter(
        (entry) => entry.condition === 'attention' || entry.condition === 'damaged'
      ).length,
      failedAudits: auditHistory.filter((entry) => entry.condition === 'fail').length,
    }),
    [auditHistory, initialSnapshot.assets.length]
  );

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return initialSnapshot.assets;
    return initialSnapshot.assets.filter(
      (asset) =>
        asset.assetCode.toLowerCase().includes(q) ||
        asset.assetType.toLowerCase().includes(q) ||
        (asset.location ?? '').toLowerCase().includes(q)
    );
  }, [initialSnapshot.assets, searchQuery]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditHistory.filter((entry) => {
      if (conditionFilter !== 'all' && entry.condition !== conditionFilter) return false;
      if (!q) return true;
      return (
        entry.assetCode.toLowerCase().includes(q) ||
        entry.assetName.toLowerCase().includes(q) ||
        entry.location.toLowerCase().includes(q) ||
        entry.auditedBy.toLowerCase().includes(q)
      );
    });
  }, [auditHistory, conditionFilter, searchQuery]);

  const handleSubmitAudit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    startTransition(async () => {
      const result = await recordEquipmentAudit({
        category: 'tools',
        assetCode,
        assetName,
        condition,
        location,
        calibrationValid,
        notes,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setAuditHistory((prev) => [result.record, ...prev]);
      setAssetCode('');
      setAssetName('');
      setNotes('');
      toast.success(
        `${isScannerMode ? 'Scanner' : 'Tools'} audit recorded for ${result.record.assetCode}`
      );
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'Asset Code',
      'Asset Name',
      'Condition',
      'Location',
      'Calibration Valid',
      'Audited By',
      'Audited At',
      'Notes',
    ];
    const rows = filteredHistory.map((entry) => [
      entry.assetCode,
      entry.assetName,
      entry.condition,
      entry.location,
      entry.calibrationValid ? 'Yes' : 'No',
      entry.auditedBy,
      entry.auditedAt,
      entry.notes.replace(/"/g, '""'),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${v}"`).join(','))].join(
      '\n'
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${mode}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <GlassCard hover accent="charcoal">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-gold/15 text-accent-gold">
              {isScannerMode ? <QrCode className="h-5 w-5" /> : <Wrench className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="font-bold text-2xl text-[var(--text-heading)] tracking-tight">
                {isScannerMode ? 'Scanner Audit' : 'Tools Audit'}
              </h1>
              <p className="mt-1 text-[var(--text-secondary)] text-sm">
                {isScannerMode
                  ? 'Verify handheld C66 RFID/QR scanners, gate telemetry health, and shift readiness.'
                  : 'Inspect site tools, calibration expiry dates, and workshop compliance sign-offs.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isScannerMode && (
              <button
                type="button"
                data-testid="open-scanner-audit-btn"
                aria-haspopup="dialog"
                onClick={() => setIsScannerModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-blue)] px-3.5 py-1.5 font-semibold text-white text-xs shadow-xs transition-opacity hover:opacity-90"
              >
                <QrCode className="h-3.5 w-3.5" />
                Audit Scanner
              </button>
            )}
            <Link
              href="/audit-equipment/scanner-audit"
              className={cn(
                'rounded-lg border px-3 py-1.5 font-medium text-xs transition-colors',
                isScannerMode
                  ? 'border-accent-gold/50 bg-accent-gold/15 text-[var(--text-heading)]'
                  : 'border-black/10 bg-white/70 text-[var(--text-secondary)] hover:bg-white'
              )}
            >
              Scanner Audit
            </Link>
            <Link
              href="/audit-equipment/tools-audit"
              className={cn(
                'rounded-lg border px-3 py-1.5 font-medium text-xs transition-colors',
                !isScannerMode
                  ? 'border-accent-gold/50 bg-accent-gold/15 text-[var(--text-heading)]'
                  : 'border-black/10 bg-white/70 text-[var(--text-secondary)] hover:bg-white'
              )}
            >
              Tools Audit
            </Link>
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <GlassCard>
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--text-secondary)] text-xs">
              {isScannerMode ? 'Tracked Scanners' : 'Tracked Tools'}
            </span>
            <ClipboardCheck className="h-4 w-4 text-accent-gold" />
          </div>
          <p className="mt-2 font-bold text-2xl text-[var(--text-heading)] tabular-nums">
            {summary.totalAssets}
          </p>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--text-secondary)] text-xs">Passed</span>
            <CheckCircle2 className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-bold text-2xl text-accent-green tabular-nums">
            {summary.passedAudits}
          </p>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--text-secondary)] text-xs">Attention</span>
            <AlertTriangle className="h-4 w-4 text-accent-gold" />
          </div>
          <p className="mt-2 font-bold text-2xl text-accent-gold tabular-nums">
            {summary.attentionAudits}
          </p>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--text-secondary)] text-xs">Failed</span>
            <XCircle className="h-4 w-4 text-accent-red" />
          </div>
          <p className="mt-2 font-bold text-2xl text-accent-red tabular-nums">
            {summary.failedAudits}
          </p>
        </GlassCard>
      </div>

      {!isScannerMode && (
        <>
          <Divider variant="fading" label="RECORD TOOLS AUDIT" />

          <GlassCard>
            <form onSubmit={handleSubmitAudit} className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="audit-asset-code"
                  className="mb-1 block font-medium text-[var(--text-secondary)] text-xs"
                >
                  {isScannerMode ? 'Scanner / Device ID' : 'Tool / Equipment Code'}
                </label>
                <input
                  id="audit-asset-code"
                  type="text"
                  required
                  value={assetCode}
                  onChange={(e) => setAssetCode(e.target.value)}
                  placeholder={isScannerMode ? 'e.g. C66-GATE-01' : 'e.g. EQ-WRENCH-04'}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="audit-asset-name"
                  className="mb-1 block font-medium text-[var(--text-secondary)] text-xs"
                >
                  {isScannerMode ? 'Scanner Model / Label' : 'Tool Name / Category'}
                </label>
                <input
                  id="audit-asset-name"
                  type="text"
                  required
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder={isScannerMode ? 'Chainway C66 UHF/QR' : 'Hydraulic Torque Wrench'}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="audit-location"
                  className="mb-1 block font-medium text-[var(--text-secondary)] text-xs"
                >
                  Location / Gate
                </label>
                <input
                  id="audit-location"
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="audit-condition"
                  className="mb-1 block font-medium text-[var(--text-secondary)] text-xs"
                >
                  Audit Condition
                </label>
                <select
                  id="audit-condition"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as AuditCondition)}
                  className={INPUT_CLASS}
                >
                  <option value="pass">Pass — Serviceable</option>
                  <option value="attention">Attention — Needs Calibration / Check</option>
                  <option value="fail">Fail — Out of Service</option>
                </select>
              </div>

              <div className="flex items-end pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-[var(--text-heading)] text-sm">
                  <input
                    type="checkbox"
                    checked={calibrationValid}
                    onChange={(e) => setCalibrationValid(e.target.checked)}
                    className="h-4 w-4 rounded border-black/20"
                  />
                  {isScannerMode
                    ? 'Firmware & RFID/QR read verified'
                    : 'Calibration & safety tag valid'}
                </label>
              </div>

              <div>
                <label
                  htmlFor="audit-notes"
                  className="mb-1 block font-medium text-[var(--text-secondary)] text-xs"
                >
                  Inspection Notes
                </label>
                <input
                  id="audit-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional findings or serial notes"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex justify-end md:col-span-3">
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-[var(--accent-blue)] px-4 py-2 font-medium text-sm text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? 'Saving Audit...' : 'Submit Tools Audit'}
                </button>
              </div>
            </form>
          </GlassCard>
        </>
      )}

      <GlassCard>
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="font-semibold text-[var(--text-heading)] text-base">
            {isScannerMode ? 'Live Scanner Registry' : 'Live Tools & Equipment Registry'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by code, type, or location..."
                className="rounded-lg border border-black/10 bg-white/90 py-1.5 pr-3 pl-8 text-[var(--text-heading)] text-xs focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter audit history by condition"
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value as 'all' | AuditCondition)}
              className="rounded-lg border border-black/10 bg-white/90 px-2.5 py-1.5 text-[var(--text-heading)] text-xs"
            >
              <option value="all">All Conditions</option>
              <option value="pass">Pass</option>
              <option value="attention">Attention</option>
              <option value="fail">Fail</option>
            </select>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 bg-white/90 px-3 py-1.5 font-medium text-[var(--text-heading)] text-xs hover:bg-white"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {filteredAssets.length === 0 ? (
          <p className="py-6 text-center text-[var(--text-secondary)] text-sm">
            No {isScannerMode ? 'scanner devices' : 'tools or equipment'} matched your filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-black/10 border-b text-[var(--text-secondary)]">
                  <th className="py-2 pr-4 font-semibold">Code</th>
                  <th className="py-2 pr-4 font-semibold">Type</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 pr-4 font-semibold">Location</th>
                  <th className="py-2 font-semibold">Calibration / Telemetry</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssets.map((asset) => (
                  <tr key={asset.id} className="border-black/5 border-b">
                    <td className="py-2 pr-4 font-mono font-semibold text-[var(--text-heading)]">
                      {asset.assetCode}
                    </td>
                    <td className="py-2 pr-4 text-[var(--text-secondary)]">{asset.assetType}</td>
                    <td className="py-2 pr-4 text-[var(--text-heading)]">{asset.status}</td>
                    <td className="py-2 pr-4 text-[var(--text-secondary)]">
                      {asset.location ?? 'Unassigned'}
                    </td>
                    <td className="py-2 text-[var(--text-secondary)]">
                      {typeof asset.grantedCount === 'number'
                        ? `${asset.grantedCount} granted / ${asset.deniedCount ?? 0} denied`
                        : (asset.calibrationExpiry ?? 'No expiry set')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      {isScannerMode && initialSnapshot.scannerInventory.length > 0 && (
        <ScannerInventoryTables
          entries={initialSnapshot.scannerInventory}
          searchQuery={searchQuery}
        />
      )}

      <GlassCard>
        <h2 className="mb-3 font-semibold text-[var(--text-heading)] text-base">
          Persisted Audit History ({filteredHistory.length})
        </h2>
        {filteredHistory.length === 0 ? (
          <p className="py-6 text-center text-[var(--text-secondary)] text-sm">
            No audit records logged yet for {isScannerMode ? 'Scanner Audit' : 'Tools Audit'}.
          </p>
        ) : (
          <div className="space-y-2">
            {filteredHistory.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-black/8 bg-white/75 px-3.5 py-2.5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--text-heading)] text-xs">
                      {entry.assetCode}
                    </span>
                    <span className="text-[var(--text-secondary)] text-xs">{entry.assetName}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {entry.location}
                    {entry.imei1 ? ` · IMEI1: ${entry.imei1}` : ''}
                    {entry.imei2 ? ` · IMEI2: ${entry.imei2}` : ''}
                    {entry.dateAudited ? ` · Date: ${entry.dateAudited}` : ''}
                    {entry.images?.length ? ` · ${entry.images.length} image(s)` : ''}
                    {` · Audited by ${entry.auditedBy}`}
                    {entry.notes ? ` · ${entry.notes}` : ''}
                  </p>
                </div>
                <span
                  className={cn(
                    'inline-flex w-fit items-center rounded-full border px-2 py-0.5 font-semibold text-[11px] uppercase',
                    CONDITION_BADGE_CLASS[entry.condition]
                  )}
                >
                  {entry.condition}
                </span>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {isScannerMode && (
        <ScannerAuditModal
          isOpen={isScannerModalOpen}
          siteOptions={initialSnapshot.siteOptions}
          onClose={() => setIsScannerModalOpen(false)}
          onSaved={(record) => setAuditHistory((prev) => [record, ...prev])}
        />
      )}
    </div>
  );
}
