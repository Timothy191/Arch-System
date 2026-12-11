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
  classifyShiftDelayBucket,
  computeMachineOverviewMetrics,
  createStandardOverviewDelays,
  createZeroOverviewDelays,
  OVERVIEW_DELAY_BY_CATEGORY,
  OVERVIEW_DELAY_COLUMNS,
  reconcileOverviewShiftHoursOnDelayChange,
  validateSmrOdometerEntry,
} from './shift-sheet-buckets';

describe('classifyShiftDelayBucket', () => {
  it.each([
    ['Blasting', 'production'],
    ['Lunches', 'production'],
    ['Safety Talks', 'production'],
    ['Refueling', 'production'],
    ['Standby', 'production'],
    ['No Operator', 'production'],
    ['Production', 'nonSite'],
    ['Other Production Delay', 'nonSite'],
    ['Other', 'nonSite'],
    ['Weather', 'natural'],
    ['Natural', 'natural'],
    ['GES / Maintenance', 'engineering'],
    ['Maintenance & GET', 'engineering'],
    ['Maintenance', 'engineering'],
    ['Engineering', 'engineering'],
    ['Tyres & Tracks', 'engineering'],
    ['Greasing & Startup', 'engineering'],
    ['Breakdown', 'engineering'],
    ['Equipment Breakdown', 'engineering'],
  ])('classifies %s as %s', (category, expected) => {
    expect(classifyShiftDelayBucket(category)).toBe(expected);
  });

  it('normalises case and surrounding whitespace', () => {
    expect(classifyShiftDelayBucket('  breakdown  ')).toBe('engineering');
    expect(classifyShiftDelayBucket('SAFETY TALKS')).toBe('production');
  });

  it('returns null for unknown or missing categories so callers can fall back', () => {
    expect(classifyShiftDelayBucket('Eskom Grid')).toBeNull();
    expect(classifyShiftDelayBucket(null)).toBeNull();
    expect(classifyShiftDelayBucket(undefined)).toBeNull();
  });

  it('agrees with the overview group for every mapped category', () => {
    const groupByKey = new Map(OVERVIEW_DELAY_COLUMNS.map((col) => [col.key, col.delayGroup]));
    for (const [category, overviewKey] of Object.entries(OVERVIEW_DELAY_BY_CATEGORY)) {
      const bucket = classifyShiftDelayBucket(category);
      const group = groupByKey.get(overviewKey);
      if (group === 'engineering') {
        expect(bucket).toBe('engineering');
      } else if (group === 'production') {
        expect(bucket).toBe('production');
      } else {
        expect(bucket).toBe(overviewKey === 'natural' ? 'natural' : 'nonSite');
      }
    }
  });
});

describe('computeMachineOverviewMetrics', () => {
  it('reports full availability with no delays and utilization from worked hours', () => {
    const metrics = computeMachineOverviewMetrics(100, 108, createZeroOverviewDelays(), 12);

    expect(metrics.availableHours).toBe(12);
    expect(metrics.availabilityPercent).toBe(100);
    expect(metrics.utilizationPercent).toBe(66.7);
    expect(metrics.remainingShiftHours).toBe(4);
  });

  it('subtracts engineering delay from availability but not production delay', () => {
    const delays = { ...createZeroOverviewDelays(), breakdown: 7, blasting: 1, natural: 1 };
    const metrics = computeMachineOverviewMetrics(100, 109, delays, 12);

    expect(metrics.availableHours).toBe(5);
    expect(metrics.availabilityPercent).toBe(41.7);
    expect(metrics.totalDelayHours).toBe(9);
    expect(metrics.utilizationPercent).toBe(100);
    expect(metrics.remainingShiftHours).toBe(0);
  });

  it('never reports utilization when availability is exhausted', () => {
    const delays = { ...createZeroOverviewDelays(), breakdown: 12 };
    const metrics = computeMachineOverviewMetrics(100, 108, delays, 12);

    expect(metrics.availabilityPercent).toBe(0);
    expect(metrics.utilizationPercent).toBe(0);
  });
});

describe('reconcileOverviewShiftHoursOnDelayChange budget trimming', () => {
  it('trims standard allowances so total delays fit the remaining shift budget', () => {
    const result = reconcileOverviewShiftHoursOnDelayChange({
      startSmr: 0,
      stopSmr: 10,
      delays: createStandardOverviewDelays(),
      changedKey: 'blasting',
      nextDelayValue: 5,
    });
    const total = Object.values(result.delays).reduce((sum, value) => sum + Number(value ?? 0), 0);

    expect(Number(total.toFixed(2))).toBe(2);
    expect(result.delays.blasting).toBe(2);
    expect(result.delays.lunches).toBe(0);
    expect(result.delays.gesMaintenance).toBe(0);
    expect(result.delays.tyresTracks).toBe(0);
    expect(result.delays.greasingStartups).toBe(0);
  });

  it('keeps the changed breakdown column and clears untouched standard allowances', () => {
    const result = reconcileOverviewShiftHoursOnDelayChange({
      startSmr: 0,
      stopSmr: 10,
      delays: createStandardOverviewDelays(),
      changedKey: 'breakdown',
      nextDelayValue: 5,
    });

    expect(result.delays.breakdown).toBe(2);
    expect(result.delays.gesMaintenance).toBe(0);
    expect(result.delays.lunches).toBe(0);
    expect(result.delays.safetyTalks).toBe(0);
  });
});

describe('validateSmrOdometerEntry', () => {
  it('accepts a monotonic entry within the shift cap', () => {
    const result = validateSmrOdometerEntry({
      startSmr: 100,
      stopSmr: 108,
      minAllowedStartSmr: 99,
    });

    expect(result).toMatchObject({
      valid: true,
      error: null,
      violatedField: null,
      hasInversion: false,
      hasStopBelowStart: false,
      hasExcessiveShiftHours: false,
    });
  });

  it('rejects a start below the machine floor', () => {
    const result = validateSmrOdometerEntry({
      startSmr: 95,
      stopSmr: 100,
      minAllowedStartSmr: 100,
    });

    expect(result.valid).toBe(false);
    expect(result.violatedField).toBe('startSmr');
    expect(result.hasInversion).toBe(true);
    expect(result.startSmrError).toMatch(/cannot run backward/);
  });

  it('rejects a stop below start', () => {
    const result = validateSmrOdometerEntry({ startSmr: 100, stopSmr: 99 });

    expect(result.violatedField).toBe('stopSmr');
    expect(result.hasInversion).toBe(true);
    expect(result.hasStopBelowStart).toBe(true);
  });

  it('rejects a stop below the machine floor', () => {
    const result = validateSmrOdometerEntry({
      startSmr: null,
      stopSmr: 99,
      minAllowedStartSmr: 100,
    });

    expect(result.violatedField).toBe('stopSmr');
    expect(result.hasStopBelowStart).toBe(true);
    expect(result.stopSmrError).toContain("machine's current SMR");
  });

  it('rejects stop values that exceed the shift cap', () => {
    const result = validateSmrOdometerEntry({
      startSmr: 100,
      stopSmr: 113,
      maxAllowedShiftHours: 12,
    });

    expect(result.violatedField).toBe('stopSmr');
    expect(result.hasExcessiveShiftHours).toBe(true);
    expect(result.hasInversion).toBe(false);
    expect(result.stopSmrError).toContain('Shift Cap Exceeded');
  });

  it('reports negative values from either field', () => {
    expect(validateSmrOdometerEntry({ startSmr: -1, stopSmr: 5 }).startSmrError).toBe(
      'Start SMR cannot be negative.'
    );
    expect(validateSmrOdometerEntry({ startSmr: 0, stopSmr: -5 }).stopSmrError).toBe(
      'Stop SMR cannot be negative.'
    );
  });
});
