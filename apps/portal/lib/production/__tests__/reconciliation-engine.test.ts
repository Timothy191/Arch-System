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

import { reconcileProductionShift } from '../reconciliation-engine';

const REGISTRY = [
  { id: 'm-bd35', name: 'BD-35', active: true },
  { id: 'm-ex48', name: 'EX-48', active: true },
  { id: 'm-dr06', name: 'DR-06', active: true },
];

describe('reconcileProductionShift', () => {
  it('flags decreasing SMU readings as FAILED while preserving them', () => {
    const res = reconcileProductionShift({
      expectedDate: '2026-12-07',
      expectedShift: 'night',
      sourceReportId: 'rep-1',
      departmentId: 'dept-1',
      registry: REGISTRY,
      machineHours: [
        {
          sourceIdentifier: 'BD35',
          operatorName: 'OPERATOR_A',
          startSmu: 19194,
          endSmu: 19106,
          reportedHours: 10,
        },
      ],
      excavators: [],
      drilling: [],
      breakdowns: [],
    });
    expect(res.overallStatus).toBe('FAILED');
    expect(
      res.findings.some((f) => f.check === 'decreasing-smu' && f.classification === 'FAILED')
    ).toBe(true);
  });

  it('flags incomplete drilling as WARNING and missing breakdown sharing as FAILED', () => {
    const res = reconcileProductionShift({
      expectedDate: '2026-12-07',
      expectedShift: 'night',
      sourceReportId: 'rep-1',
      departmentId: 'dept-1',
      registry: REGISTRY,
      machineHours: [],
      excavators: [
        {
          excavatorCode: 'EX-48',
          unit: 'bcm',
          reportedLoads: 189,
          reportedTotal: 2646,
          tallies: [{ truckCode: 'DT-103', loadCount: 189, perLoadValue: 14 }],
        },
      ],
      drilling: [
        { machineCode: 'DR-06', blockDrilled: 'EX12-04-05', holes: null, metersDrilled: null },
      ],
      breakdowns: [{ machineCode: 'DT-91', sharedWithDepartments: [] }],
    });
    expect(
      res.findings.some((f) => f.check === 'incomplete-drilling' && f.classification === 'WARNING')
    ).toBe(true);
    expect(
      res.findings.some((f) => f.check === 'breakdown-sharing' && f.classification === 'FAILED')
    ).toBe(true);
  });
});
