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
  buildHourlyLoadsGroupedMap,
  buildHourlyLoadsMap,
  COAL_MATERIAL_SUBCATEGORIES,
  formatExcavatorMaterial,
  getMaterialSubCategories,
  type HourlyLoad,
  isHourEditable,
  parseExcavatorMaterial,
  sumHourlyTotal,
  WASTE_MATERIAL_SUBCATEGORIES,
} from './loads-utils';

/** Regression: day/night rows must not overwrite each other in the grid map. */
describe('hourly loads helpers', () => {
  it('keeps day and night rows for the same machine as separate map entries', () => {
    const map = buildHourlyLoadsMap([
      {
        id: 'd1',
        machine_id: 'm1',
        shift_type: 'day',
        hour_01: 10,
        hour_12: 0,
        total_loads: 10,
      } as HourlyLoad,
      {
        id: 'n1',
        machine_id: 'm1',
        shift_type: 'night',
        hour_01: 20,
        hour_12: 0,
        total_loads: 20,
      } as HourlyLoad,
    ]);

    expect(map.get('m1:day')?.id).toBe('d1');
    expect(map.get('m1:night')?.id).toBe('n1');
    expect(map.size).toBe(2);
  });

  it('sums the twelve hour columns to mirror the DB generated total', () => {
    const load = {
      hour_01: 1,
      hour_02: 2,
      hour_03: 3,
      hour_04: 4,
      hour_05: 5,
      hour_06: 6,
      hour_07: 7,
      hour_08: 8,
      hour_09: 9,
      hour_10: 10,
      hour_11: 11,
      hour_12: 12,
    };
    expect(sumHourlyTotal(load)).toBe(78);
  });

  it('ignores non-hour fields when summing the total', () => {
    const load = {
      hour_01: 5,
      hour_12: 7,
      total_loads: 0,
      machine_id: 'm1',
      shift_type: 'day',
      id: 'x',
      excavator_id: 'excavator-1',
    };
    expect(sumHourlyTotal(load)).toBe(12);
  });

  it('supports excavator_id in HourlyLoad mapping', () => {
    const map = buildHourlyLoadsMap([
      {
        id: 'd1',
        machine_id: 'm1',
        shift_type: 'day',
        hour_01: 1,
        total_loads: 1,
        excavator_id: 'excavator-101',
      } as HourlyLoad,
    ]);

    expect(map.get('m1:day')?.excavator_id).toBe('excavator-101');
  });

  it('groups multiple split segments for the same machine and shift', () => {
    const grouped = buildHourlyLoadsGroupedMap([
      {
        id: 'seg-1',
        machine_id: 'm1',
        shift_type: 'day',
        start_hour: 1,
        end_hour: 9,
        is_locked: true,
        excavator_id: 'ex-1',
        material_type: 'Waste',
        hour_01: 5,
        total_loads: 5,
      } as HourlyLoad,
      {
        id: 'seg-2',
        machine_id: 'm1',
        shift_type: 'day',
        start_hour: 10,
        end_hour: 12,
        is_locked: false,
        excavator_id: 'ex-2',
        material_type: 'Coal',
        hour_10: 8,
        total_loads: 8,
      } as HourlyLoad,
    ]);

    const segments = grouped.get('m1:day');
    expect(segments).toHaveLength(2);
    expect(segments?.[0]?.id).toBe('seg-1');
    expect(segments?.[1]?.id).toBe('seg-2');
  });

  it('correctly validates editable hours and locks previous hours from double work', () => {
    const lockedPreviousSegment: HourlyLoad = {
      id: 'seg-1',
      machine_id: 'm1',
      shift_type: 'day',
      start_hour: 1,
      end_hour: 9,
      is_locked: true,
      hour_01: 5,
      hour_02: 4,
      total_loads: 9,
    } as HourlyLoad;

    // Locked segment cannot be edited on any hour
    expect(isHourEditable(lockedPreviousSegment, 1)).toBe(false);
    expect(isHourEditable(lockedPreviousSegment, 9)).toBe(false);
    expect(isHourEditable(lockedPreviousSegment, 10)).toBe(false);

    const activeSplitSegment: HourlyLoad = {
      id: 'seg-2',
      machine_id: 'm1',
      shift_type: 'day',
      start_hour: 10,
      end_hour: 12,
      is_locked: false,
      hour_10: 0,
      total_loads: 0,
    } as HourlyLoad;

    // Newly added split segment CANNOT fill loads for hours worked previously (hours 1..9)
    for (let h = 1; h <= 9; h++) {
      expect(isHourEditable(activeSplitSegment, h)).toBe(false);
    }

    // Newly added split segment CAN fill loads starting from Hour 10 onwards
    expect(isHourEditable(activeSplitSegment, 10)).toBe(true);
    expect(isHourEditable(activeSplitSegment, 11)).toBe(true);
    expect(isHourEditable(activeSplitSegment, 12)).toBe(true);
  });

  it('provides expected sub-categories for Coal and Waste and parses/formats them losslessly', () => {
    expect(getMaterialSubCategories('Coal')).toEqual(COAL_MATERIAL_SUBCATEGORIES);
    expect(COAL_MATERIAL_SUBCATEGORIES).toEqual([
      '2#Lower',
      '2#Upper',
      '4#Lower',
      '4#Upper',
      'Other',
    ]);

    expect(getMaterialSubCategories('Waste')).toEqual(WASTE_MATERIAL_SUBCATEGORIES);
    expect(WASTE_MATERIAL_SUBCATEGORIES).toEqual(['Dyke', 'Overburden', 'Interburden', 'Other']);

    expect(formatExcavatorMaterial('Coal', '2#Lower')).toBe('Coal - 2#Lower');
    expect(formatExcavatorMaterial('Waste', 'Overburden')).toBe('Waste - Overburden');
    expect(formatExcavatorMaterial('Coal', 'Other')).toBe('Coal - Other');
    expect(formatExcavatorMaterial('Waste', 'Other')).toBe('Waste - Other');
    expect(formatExcavatorMaterial('Coal', null)).toBe('Coal');

    expect(parseExcavatorMaterial('Coal - 2#Lower')).toEqual({
      category: 'Coal',
      subCategory: '2#Lower',
    });
    expect(parseExcavatorMaterial('Waste - Interburden')).toEqual({
      category: 'Waste',
      subCategory: 'Interburden',
    });
    expect(parseExcavatorMaterial('Coal - Other')).toEqual({
      category: 'Coal',
      subCategory: 'Other',
    });
    expect(parseExcavatorMaterial('Waste - Other')).toEqual({
      category: 'Waste',
      subCategory: 'Other',
    });
    expect(parseExcavatorMaterial('4#Upper')).toEqual({
      category: 'Coal',
      subCategory: '4#Upper',
    });
    expect(parseExcavatorMaterial('Dyke')).toEqual({
      category: 'Waste',
      subCategory: 'Dyke',
    });
  });
});
