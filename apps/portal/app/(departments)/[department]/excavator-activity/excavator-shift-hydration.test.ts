/**
 * @jest-environment node
 */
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

import {
  appendShiftCommentTag,
  buildCategoryLoadTable,
  buildExcavatorShiftTemplatesMap,
  buildInitialCategorySubLedger,
  computeCategoryLoadCounts,
  computeLiveSmrTelemetry,
} from './excavator-shift-hydration';

describe('excavator-shift-hydration', () => {
  describe('buildExcavatorShiftTemplatesMap', () => {
    it('hydrates t-1 location, material, circuit, Start SMR, handover note, and t-2 operator suggestion', () => {
      const templates = buildExcavatorShiftTemplatesMap({
        excavators: [{ id: 'ex-10', site_id: 'site-default', starting_smr: 1000 }],
        recentActivities: [
          {
            id: 'act-t1',
            machine_id: 'ex-10',
            activity_date: '2026-12-09',
            shift_type: 'night',
            site_id: 'site-brak',
            block_mined_id: 'blk-4b',
            material_type: 'Waste: Hard Overburden',
            operator_id: 'op-night',
            notes: 'Wet floor on bench 4B',
          },
          {
            id: 'act-t2',
            machine_id: 'ex-10',
            activity_date: '2026-12-09',
            shift_type: 'day',
            site_id: 'site-brak',
            block_mined_id: 'blk-4a',
            material_type: 'Waste',
            operator_id: 'op-day-regular',
            notes: 'Day shift note',
          },
        ],
        recentAssignments: [
          {
            excavator_activity_id: 'act-t1',
            dumper_machine_id: 'dt-01',
            material_type: 'Waste',
            total_loads: 12,
          },
          {
            excavator_activity_id: 'act-t1',
            dumper_machine_id: 'dt-02',
            material_type: 'Waste',
            total_loads: 8,
          },
        ],
        machineOperations: [
          {
            machine_id: 'ex-10',
            shift_date: '2026-12-09',
            shift_type: 'night',
            start_smu: 14500,
            end_smu: 14510.5,
            hours_worked: 10.5,
            operator_id: 'op-night',
          },
        ],
        today: '2026-12-10',
        mineralRegistry: { waste: ['Hard Overburden'], coal: ['ROM Coal'] },
      });

      const dayTpl = templates['ex-10|day'];
      expect(dayTpl).toBeDefined();
      expect(dayTpl?.hasPreviousTemplate).toBe(true);
      expect(dayTpl?.siteId).toBe('site-brak');
      expect(dayTpl?.blockId).toBe('blk-4b');
      expect(dayTpl?.category).toBe('Waste');
      expect(dayTpl?.subCategory).toBe('Hard Overburden');
      expect(dayTpl?.assignedTruckIds).toEqual(['dt-01', 'dt-02']);
      expect(dayTpl?.startSmr).toBe(14510.5);
      expect(dayTpl?.startSmrSource).toBe('previous_shift');
      expect(dayTpl?.previousShiftHandoverNote).toBe('Wet floor on bench 4B');
      expect(dayTpl?.suggestedOperatorId).toBe('op-day-regular');
      expect(dayTpl?.recentOperatorIds).toEqual(['op-day-regular', 'op-night']);
    });

    it('falls back gracefully when t-1 and t-2 history are missing (first-ever machine log)', () => {
      const templates = buildExcavatorShiftTemplatesMap({
        excavators: [{ id: 'ex-new', site_id: 'site-1', starting_smr: 250 }],
        recentActivities: [],
        recentAssignments: [],
        machineOperations: [],
        today: '2026-12-10',
      });

      const tpl = templates['ex-new|day'];
      expect(tpl?.hasPreviousTemplate).toBe(false);
      expect(tpl?.siteId).toBe('site-1');
      expect(tpl?.blockId).toBeNull();
      expect(tpl?.category).toBe('Waste');
      expect(tpl?.assignedTruckIds).toEqual([]);
      expect(tpl?.startSmr).toBe(250);
      expect(tpl?.startSmrSource).toBe('machine_db');
      expect(tpl?.previousShiftHandoverNote).toBeNull();
      expect(tpl?.suggestedOperatorId).toBeNull();
      expect(tpl?.recentOperatorIds).toEqual([]);
    });
  });

  describe('multi-category sub-ledger', () => {
    it('preserves Waste and Coal loads independently within a single shift', () => {
      const ledger = buildInitialCategorySubLedger({
        excavatorId: 'ex-10',
        shift: 'day',
        activityId: 'act-1',
        loads: [
          {
            machine_id: 'dt-01',
            excavator_id: 'ex-10',
            material_type: 'Waste',
            shift_type: 'day',
            total_loads: 5,
          },
          {
            machine_id: 'dt-02',
            excavator_id: 'ex-10',
            material_type: 'Coal',
            shift_type: 'day',
            total_loads: 3,
          },
        ],
        assignments: [],
      });

      const counts = computeCategoryLoadCounts(ledger);
      expect(counts.Waste).toBe(5);
      expect(counts.Coal).toBe(3);
      expect(counts.Plant).toBe(0);
      expect(counts.Other).toBe(0);

      const wasteTable = buildCategoryLoadTable(ledger.Waste, [
        { id: 'dt-01', name: 'DT-01', bin_factor: 25 },
      ]);
      expect(wasteTable.totalLoads).toBe(5);
      expect(wasteTable.totalMaterial).toBe(125);

      const adtDumpers = [
        {
          id: 'dt-01',
          name: 'DT-01',
          bin_factor: 20.3,
          bin_factor_waste: 14.0,
          bin_factor_coal: 20.3,
        },
      ];
      expect(buildCategoryLoadTable(ledger.Waste, adtDumpers, 'Waste').totalMaterial).toBe(70);
      expect(buildCategoryLoadTable(ledger.Waste, adtDumpers, 'Coal').totalMaterial).toBe(101.5);
    });
  });

  describe('computeLiveSmrTelemetry', () => {
    it('computes live engine delta and unaccounted hours for valid SMR range', () => {
      const res = computeLiveSmrTelemetry('14500', '14509.5', 1.5);
      expect(res.isValid).toBe(true);
      expect(res.engineDeltaHours).toBe(9.5);
      expect(res.unaccountedHours).toBe(1);
      expect(res.maxStopSmr).toBe(14510.5);
      expect(res.error).toBeNull();
    });

    it('flags Stop < Start and Stop > Max Stop SMR', () => {
      const lower = computeLiveSmrTelemetry('14500', '14499', 0);
      expect(lower.isValid).toBe(false);
      expect(lower.error).toMatch(/lower than Start SMR/i);

      const overCap = computeLiveSmrTelemetry('14500', '14513', 0);
      expect(overCap.isValid).toBe(false);
      expect(overCap.error).toMatch(/cannot exceed 14512/i);
    });
  });

  describe('appendShiftCommentTag', () => {
    it('appends structured tags without overwriting or duplicating', () => {
      const once = appendShiftCommentTag('Bench 4B wet', 'Hard Digging');
      expect(once).toBe('Bench 4B wet; Hard Digging');
      const dup = appendShiftCommentTag(once, 'hard digging');
      expect(dup).toBe('Bench 4B wet; Hard Digging');
    });
  });
});
