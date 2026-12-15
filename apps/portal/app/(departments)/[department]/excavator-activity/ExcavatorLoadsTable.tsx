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

import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import type { ExcavatorOperatorOption } from './ExcavatorShiftTelemetryControls';
import {
  LOAD_TABLE_CAPTION_CLASS,
  LOAD_TABLE_CELL_CLASS,
  LOAD_TABLE_CLASS,
  LOAD_TABLE_FOOT_CELL_CLASS,
  LOAD_TABLE_HEAD_CELL_CLASS,
  LOAD_TABLE_NUM_CELL_CLASS,
  LOAD_TABLE_OPERATOR_SELECT_CLASS,
  LOAD_TABLE_SMR_INPUT_CLASS,
  LOAD_TABLE_WRAPPER_CLASS,
} from './excavator-activity-styles';
import type { ExcavatorLoadTable } from './excavator-shift-helpers';

interface AvailableDumperOption {
  readonly id: string;
  readonly name: string;
}

interface ExcavatorLoadsTableProps {
  readonly excavatorName: string;
  readonly table: ExcavatorLoadTable;
  readonly availableDumpers?: readonly AvailableDumperOption[];
  readonly previousCircuitTrucks?: readonly AvailableDumperOption[];
  readonly operators?: readonly ExcavatorOperatorOption[];
  readonly dumperTelemetry?: Readonly<
    Record<string, { readonly stopSmrInput: string; readonly operatorId: string }>
  >;
  readonly onUpdateDumperTelemetry?: (
    machineId: string,
    patch: { readonly stopSmrInput?: string; readonly operatorId?: string }
  ) => void;
  readonly onClonePreviousCircuit?: () => void;
  readonly onAssignMachine?: (machineId: string) => void;
  readonly onUpdateTruckLoads?: (machineId: string, nextLoads: number) => void;
  readonly onRemoveTruck?: (machineId: string) => void;
}

const NUMBER_FORMAT = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 1 });

const STEPPER_BTN_CLASS =
  'inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-accent-gold/55 bg-white text-[var(--text-heading)] transition hover:bg-accent-gold/15';

const ACTION_PILL_CLASS =
  'inline-flex cursor-pointer items-center gap-1 rounded-full border border-accent-gold/60 bg-white px-2.5 py-1 font-semibold text-[11px] text-[var(--text-heading)] shadow-2xs transition hover:border-accent-gold hover:bg-accent-gold/10';

function formatMaterial(value: number | null): string {
  return value === null ? '—' : `${NUMBER_FORMAT.format(value)} BCM`;
}

/** Compact Machine ID | Loads | Total Material table with inline circuit cloning & load tallying. */
export function ExcavatorLoadsTable({
  excavatorName,
  table,
  availableDumpers = [],
  previousCircuitTrucks = [],
  operators = [],
  dumperTelemetry = {},
  onUpdateDumperTelemetry,
  onClonePreviousCircuit,
  onAssignMachine,
  onUpdateTruckLoads,
  onRemoveTruck,
}: ExcavatorLoadsTableProps) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [truckSearch, setTruckSearch] = useState('');
  const assignedIds = new Set(table.rows.map((r) => r.machineId));
  const unassignedDumpers = availableDumpers.filter((d) => !assignedIds.has(d.id));
  const normalizedSearch = truckSearch.trim().toLowerCase();
  const filteredUnassignedDumpers = normalizedSearch
    ? unassignedDumpers.filter((d) => d.name.toLowerCase().includes(normalizedSearch))
    : unassignedDumpers;
  const prevTruckNames = previousCircuitTrucks.map((t) => t.name).join(', ');
  const isInteractive = Boolean(onUpdateTruckLoads);

  return (
    <div
      data-testid={`excavator-loads-table-${excavatorName}`}
      className={LOAD_TABLE_WRAPPER_CLASS}
    >
      <table className={LOAD_TABLE_CLASS}>
        <caption className={LOAD_TABLE_CAPTION_CLASS}>
          Machines and loads assigned to {excavatorName} this shift
        </caption>
        <thead>
          <tr>
            <th scope="col" className={LOAD_TABLE_HEAD_CELL_CLASS}>
              Machine ID
            </th>
            <th scope="col" className={`${LOAD_TABLE_HEAD_CELL_CLASS} text-right`}>
              Stop SMR
            </th>
            <th scope="col" className={LOAD_TABLE_HEAD_CELL_CLASS}>
              Operator
            </th>
            <th scope="col" className={`${LOAD_TABLE_HEAD_CELL_CLASS} text-right`}>
              Loads
            </th>
            <th scope="col" className={`${LOAD_TABLE_HEAD_CELL_CLASS} text-right`}>
              Bin Factor
            </th>
            <th scope="col" className={`${LOAD_TABLE_HEAD_CELL_CLASS} text-right`}>
              Total Material Moved
            </th>
          </tr>
        </thead>
        <tbody>
          {table.rows.length === 0 ? (
            <tr>
              <td colSpan={6} className={`${LOAD_TABLE_CELL_CLASS} py-2.5 text-center`}>
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {previousCircuitTrucks.length > 0 && onClonePreviousCircuit && (
                      <button
                        type="button"
                        onClick={onClonePreviousCircuit}
                        title={`Clone previous circuit: ${prevTruckNames}`}
                        data-testid={`clone-prev-circuit-${excavatorName}`}
                        className={ACTION_PILL_CLASS}
                      >
                        <RotateCcw className="h-3 w-3 text-accent-amber" aria-hidden="true" />
                        <span>Clone Prev Circuit ({previousCircuitTrucks.length} trucks)</span>
                      </button>
                    )}
                    {onAssignMachine && unassignedDumpers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsPickerOpen((prev) => !prev)}
                        data-testid={`assign-machine-btn-${excavatorName}`}
                        className={ACTION_PILL_CLASS}
                      >
                        <Plus className="h-3 w-3 text-[var(--accent-blue)]" aria-hidden="true" />
                        <span>Assign Machine</span>
                      </button>
                    )}
                  </div>
                  {previousCircuitTrucks.length > 0 ? (
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      Prev circuit: {prevTruckNames}
                    </span>
                  ) : (
                    !onAssignMachine && (
                      <span className="text-[var(--text-secondary)] italic">
                        No machines assigned this shift
                      </span>
                    )
                  )}
                </div>
              </td>
            </tr>
          ) : (
            table.rows.map((row) => {
              const telemetry = dumperTelemetry[row.machineId] ?? {
                stopSmrInput: '',
                operatorId: '',
              };
              const operatorName =
                operators.find((op) => op.id === telemetry.operatorId)?.full_name ?? '—';

              return (
                <tr key={row.machineId}>
                  <th scope="row" className={`${LOAD_TABLE_CELL_CLASS} font-semibold`}>
                    <div className="flex items-center gap-1.5">
                      <span>{row.machineName}</span>
                      {onRemoveTruck && (
                        <button
                          type="button"
                          onClick={() => onRemoveTruck(row.machineId)}
                          aria-label={`Remove ${row.machineName} from ${excavatorName}`}
                          title={`Remove ${row.machineName}`}
                          className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-red-50 hover:text-red-700"
                        >
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </th>
                  <td className={`${LOAD_TABLE_CELL_CLASS} ${LOAD_TABLE_NUM_CELL_CLASS}`}>
                    {isInteractive && onUpdateDumperTelemetry ? (
                      <input
                        type="number"
                        min={0}
                        step="0.1"
                        placeholder="SMR"
                        value={telemetry.stopSmrInput}
                        onChange={(e) =>
                          onUpdateDumperTelemetry(row.machineId, { stopSmrInput: e.target.value })
                        }
                        aria-label={`Stop SMR for ${row.machineName} on ${excavatorName}`}
                        className={LOAD_TABLE_SMR_INPUT_CLASS}
                      />
                    ) : (
                      telemetry.stopSmrInput || '—'
                    )}
                  </td>
                  <td className={LOAD_TABLE_CELL_CLASS}>
                    {isInteractive && onUpdateDumperTelemetry ? (
                      <select
                        value={telemetry.operatorId}
                        onChange={(e) =>
                          onUpdateDumperTelemetry(row.machineId, { operatorId: e.target.value })
                        }
                        aria-label={`Operator for ${row.machineName} on ${excavatorName}`}
                        className={LOAD_TABLE_OPERATOR_SELECT_CLASS}
                      >
                        <option value="">—</option>
                        {operators.map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.full_name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      operatorName
                    )}
                  </td>
                  <td className={`${LOAD_TABLE_CELL_CLASS} ${LOAD_TABLE_NUM_CELL_CLASS}`}>
                    {isInteractive && onUpdateTruckLoads ? (
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTruckLoads(row.machineId, Math.max(0, row.loads - 1))
                          }
                          aria-label={`Decrease loads for ${row.machineName} on ${excavatorName}`}
                          className={STEPPER_BTN_CLASS}
                        >
                          <Minus className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={row.loads}
                          onChange={(e) => {
                            const parsed = Number(e.target.value);
                            onUpdateTruckLoads(
                              row.machineId,
                              Number.isFinite(parsed) && parsed >= 0
                                ? Math.min(500, Math.round(parsed))
                                : 0
                            );
                          }}
                          aria-label={`Loads for ${row.machineName} on ${excavatorName}`}
                          className="h-5 w-11 rounded border border-accent-gold/50 bg-white px-1 text-center font-mono font-semibold text-[11px] text-[var(--text-heading)] focus:border-accent-gold focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTruckLoads(row.machineId, Math.min(500, row.loads + 1))
                          }
                          aria-label={`Increase loads for ${row.machineName} on ${excavatorName}`}
                          className={STEPPER_BTN_CLASS}
                        >
                          <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      row.loads
                    )}
                  </td>
                  <td className={`${LOAD_TABLE_CELL_CLASS} ${LOAD_TABLE_NUM_CELL_CLASS}`}>
                    {row.binFactor !== null ? NUMBER_FORMAT.format(row.binFactor) : '—'}
                  </td>
                  <td className={`${LOAD_TABLE_CELL_CLASS} ${LOAD_TABLE_NUM_CELL_CLASS}`}>
                    {formatMaterial(row.totalMaterial)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
        <tfoot>
          <tr data-testid={`excavator-loads-total-${excavatorName}`}>
            <th scope="row" colSpan={3} className={LOAD_TABLE_FOOT_CELL_CLASS}>
              <div className="flex items-center gap-2">
                <span>Total</span>
                {table.rows.length > 0 && onAssignMachine && unassignedDumpers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsPickerOpen((prev) => !prev)}
                    data-testid={`assign-machine-footer-btn-${excavatorName}`}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full border border-accent-gold/50 bg-white px-2 py-0.5 font-semibold text-[10px] text-[var(--accent-blue)] transition hover:bg-accent-gold/10"
                  >
                    <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                )}
              </div>
            </th>
            <td className={`${LOAD_TABLE_FOOT_CELL_CLASS} ${LOAD_TABLE_NUM_CELL_CLASS}`}>
              {table.totalLoads}
            </td>
            <td className={`${LOAD_TABLE_FOOT_CELL_CLASS} ${LOAD_TABLE_NUM_CELL_CLASS}`}>—</td>
            <td className={`${LOAD_TABLE_FOOT_CELL_CLASS} ${LOAD_TABLE_NUM_CELL_CLASS}`}>
              {formatMaterial(table.totalMaterial)}
            </td>
          </tr>
        </tfoot>
      </table>

      {isPickerOpen && onAssignMachine && unassignedDumpers.length > 0 && (
        <div
          data-testid={`assign-machine-picker-${excavatorName}`}
          className="space-y-1.5 border-accent-gold/30 border-t bg-[var(--bg-secondary)]/50 px-2 py-1.5"
        >
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-semibold text-[10px] text-[var(--text-secondary)]">
              Add truck:
            </span>
            <input
              type="search"
              value={truckSearch}
              onChange={(e) => setTruckSearch(e.target.value)}
              placeholder="Search truck (e.g. DT-34, RDT-17)..."
              aria-label={`Search trucks for ${excavatorName}`}
              className="w-full rounded border border-accent-gold/40 bg-white px-2 py-0.5 text-[11px] text-[var(--text-heading)] outline-none focus:border-accent-gold"
            />
          </div>
          <div className="flex max-h-36 flex-wrap items-center gap-1 overflow-y-auto">
            {filteredUnassignedDumpers.map((dumper) => (
              <button
                key={dumper.id}
                type="button"
                onClick={() => {
                  onAssignMachine(dumper.id);
                  setTruckSearch('');
                  setIsPickerOpen(false);
                }}
                className="cursor-pointer rounded-full border border-accent-gold/50 bg-white px-2 py-0.5 font-semibold text-[10px] text-[var(--text-heading)] transition hover:border-accent-gold hover:bg-accent-gold/15"
              >
                + {dumper.name}
              </button>
            ))}
            {filteredUnassignedDumpers.length === 0 && (
              <span className="text-[10px] text-[var(--text-muted)]">No matching trucks</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
