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
  buildEngineeringAndExportPayloads,
  buildShiftAndMachineReports,
} from './reports-server-helpers';

describe('reports-server-helpers', () => {
  it('reconciles excavator assignment loads and explicit dozer rollover without double-counting tipping dozers', () => {
    const result = buildShiftAndMachineReports({
      operations: [
        {
          id: 'op-exc-1',
          machine_id: 'exc-48',
          shift_date: '2026-12-09',
          shift_type: 'day',
          start_smu: 16009,
          end_smu: 16011,
          hours_worked: 2,
          operator_name: 'Samson',
          machine: {
            name: 'EXC-48',
            machine_type: 'Excavator',
            bin_factor: null,
            sites: [{ name: 'Brakfontein Pit' }],
          },
          delay_entries: [
            {
              duration_hours: 1,
              deleted_at: null,
              description: 'Lightning storm',
              delay_category: { name: 'Weather' },
            },
            {
              duration_hours: 2,
              manual_duration_hours: 1.5,
              is_manual_override: true,
              deleted_at: null,
              description: 'Service',
              delay_category: { name: 'Maintenance' },
            },
            {
              duration_hours: 0.5,
              deleted_at: null,
              description: 'Diesel refuel',
              delay_category: { name: 'Refueling' },
            },
            {
              duration_hours: 0.25,
              deleted_at: null,
              description: 'Eskom grid dip',
              delay_category: { name: 'Other' },
            },
          ],
        },
        {
          id: 'op-adt-79',
          machine_id: 'adt-79',
          shift_date: '2026-12-09',
          shift_type: 'day',
          start_smu: 29574,
          end_smu: 29582,
          hours_worked: 8,
          machine: {
            name: 'ADT-79',
            machine_type: 'ADT',
            bin_factor: 14,
            serial_number: 'SN-79',
            sites: { name: 'Brakfontein Pit' },
          },
          delay_entries: [],
        },
        {
          id: 'op-bd-35',
          machine_id: 'bd-35',
          shift_date: '2026-12-09',
          shift_type: 'day',
          start_smu: 19226,
          end_smu: 19233,
          hours_worked: 7,
          machine: {
            name: 'BD-35',
            machine_type: 'Dozer',
            bin_factor: null,
            sites: { name: 'Brakfontein Pit' },
          },
          delay_entries: [],
        },
        {
          id: 'op-bd-34',
          machine_id: 'bd-34',
          shift_date: '2026-12-09',
          shift_type: 'day',
          start_smu: 35070,
          end_smu: 35077,
          hours_worked: 7,
          machine: {
            name: 'BD-34',
            machine_type: 'Dozer',
            bin_factor: null,
            sites: { name: 'Extension Pit' },
          },
          delay_entries: [],
        },
      ],
      loads: [],
      delays: [{ delay_date: '2026-12-09', shift_type: 'day', delay_minutes: 15 }],
      excavatorAssignments: [
        {
          total_loads: 29,
          total_bcm: 406,
          material_type: 'IB',
          dumper_machine_id: 'adt-79',
          dumper: { name: 'ADT-79', machine_type: 'ADT', bin_factor: 14 },
          excavator_activity: {
            id: 'ea-1',
            machine_id: 'exc-48',
            activity_date: '2026-12-09',
            shift_type: 'day',
            material_type: 'IB',
            machine: { name: 'EXC-48', machine_type: 'Excavator' },
            operator: { full_name: 'Samson' },
            site: { name: 'Brakfontein Pit' },
            block_mined: { code: 'SS02-05/06' },
          },
        },
        {
          total_loads: 21,
          total_bcm: 588,
          material_type: '2# LOWER',
          dumper_machine_id: 'rdt-34',
          dumper: { name: 'RDT-34', machine_type: 'RDT', bin_factor: 28 },
          excavator_activity: {
            id: 'ea-2',
            machine_id: 'exc-21',
            activity_date: '2026-12-09',
            shift_type: 'day',
            material_type: '2# LOWER',
            machine: { name: 'EXC-21', machine_type: 'Excavator' },
            operator: { full_name: 'Daniel' },
            site: { name: 'Extension Pit' },
            block_mined: { code: 'EX11-04/05' },
          },
        },
      ],
      dozerRolls: [
        {
          machine_id: 'bd-34',
          roll_date: '2026-12-09',
          shift_type: 'day',
          blade_passes: 7,
          hours_operated: 7,
          machine: { name: 'BD-34', machine_type: 'Dozer', sites: { name: 'Extension Pit' } },
          operator: { full_name: 'Mandla' },
        },
        {
          machine_id: 'bd-29',
          roll_date: '2026-12-09',
          shift_type: 'day',
          blade_passes: 5,
          hours_operated: 5,
          machine: { name: 'BD-29', machine_type: 'Dozer', sites: { name: 'Extension Pit' } },
          operator: { full_name: 'David' },
        },
      ],
      breakdowns: [
        {
          id: 'bd-1',
          fleet_id: 'SN-79',
          machine_name: 'ADT-79',
          machine_type: 'ADT',
          reason: 'Speed sensor fault',
          repair_notes: 'Replaced sensor',
          date_in: '2026-12-09',
          time_in: '09:00',
          date_out: '2026-12-09',
          duration_minutes: 60,
          status: 'completed',
        },
      ],
      dailyLogs: [
        {
          id: 'dl-1',
          department_id: 'dept-prod',
          log_date: '2026-12-09',
          shift: 'day',
          notes: 'Campaign shift',
        },
      ],
      isControlRoom: true,
      deptId: 'dept-cr',
      machineHoursByLog: new Map([['dl-1', 10]]),
      fuelLogsByLog: new Map([['dl-1', 450]]),
      productionByLog: new Map([['dl-1', { coal_tonnes: 6983.2, waste_tonnes: 7150.5 }]]),
    });

    const totalLoads = result.shiftRows.reduce((sum, r) => sum + r.loads, 0);
    const totalRolloverBcm = result.shiftRows.reduce((sum, r) => sum + r.dozerRolloverBcm, 0);
    const totalHaulBcm = result.shiftRows.reduce((sum, r) => sum + r.haulBcm, 0);

    expect(totalLoads).toBe(50);
    expect(totalHaulBcm).toBe(994);
    // Only BD-34 (7h) + BD-29 (5h) = 12h * 250 = 3,000 BCM; tipping dozer BD-35 (7h) excluded
    expect(totalRolloverBcm).toBe(3000);

    const tippingDozerLog = result.machineOperationLogs.find((m) => m.machineName === 'BD-35');
    expect(tippingDozerLog?.siteGroupRole).toBe('site_machine');
    expect(tippingDozerLog?.bcmMoved).toBe(0);

    const rolloverDozerLog = result.machineOperationLogs.find((m) => m.machineName === 'BD-34');
    expect(rolloverDozerLog?.siteGroupRole).toBe('rollover');
    expect(rolloverDozerLog?.bcmMoved).toBe(1750);

    const payloads = buildEngineeringAndExportPayloads({
      breakdowns: [
        {
          id: 'bd-1',
          fleet_id: 'SN-79',
          machine_name: 'ADT-79',
          machine_type: 'ADT',
          reason: 'Speed sensor fault',
          repair_notes: null,
          date_in: '2026-12-09',
          time_in: '19:30',
          date_out: null,
          status: 'active',
        },
      ],
      engNotes: [
        {
          id: 'en-1',
          note_date: '2026-12-09',
          shift_type: 'night',
          issue_type: 'Hydraulic',
          severity: 'medium',
          description: 'Checked pressure',
          action_taken: 'Topped up',
          status: 'resolved',
          machine: [{ name: 'EXC-48' }],
        },
      ],
      completeness: {
        totalCount: 2,
        submittedCount: 1,
        missingCount: 1,
        completionPct: 50,
        isComplete: false,
        statuses: [
          {
            machineId: 'm-1',
            machineName: 'EXC-48',
            machineType: 'Excavator',
            hasEntry: true,
            exempt: false,
            formPath: '/production/excavator-activity',
            formLabel: 'Excavator Activity',
          },
          {
            machineId: 'm-2',
            machineName: 'ADT-79',
            machineType: 'ADT',
            hasEntry: false,
            exempt: false,
            formPath: '/production/machine-operations',
            formLabel: 'Machine Operations',
          },
        ],
      } as unknown as Parameters<typeof buildEngineeringAndExportPayloads>[0]['completeness'],
      shiftRows: result.shiftRows,
      departmentDisplayName: 'Availability & Utilization',
      todayStr: '2026-12-09',
      fromDateStr: '2026-12-01',
      toDateStr: '2026-12-09',
    });

    expect(payloads.engineeringLogs).toHaveLength(2);
    expect(payloads.totalFleetCount).toBe(2);
    expect(payloads.coveredFleetCount).toBe(1);
    expect(payloads.missingCoverage).toHaveLength(1);
    expect(payloads.csvContent).toContain('"Brakfontein Pit"');
    expect(payloads.pdfReportData.kpis[1]?.value).toBe('50');
  });

  it('prefers hourly_loads when present and falls back to dozer operation hours when dozerRolls is empty', () => {
    const result = buildShiftAndMachineReports({
      operations: [
        {
          id: 'op-dz-legacy',
          machine_id: 'dz-1',
          shift_date: '2026-11-10',
          shift_type: 'night',
          start_smu: 100,
          end_smu: 106,
          hours_worked: null,
          machine: { name: 'DZ-1', machine_type: 'Dozer', bin_factor: null },
          delay_entries: [],
        },
      ],
      loads: [
        {
          machine_id: 'dt-1',
          excavator_id: 'exc-1',
          material_type: 'OB',
          load_date: '2026-11-10',
          shift_type: 'night',
          total_loads: 20,
          machine: { name: 'DT-1', machine_type: 'ADT', bin_factor: 14 },
          excavator: { name: 'EXC-1', sites: [{ name: 'Brakfontein Pit' }] },
        },
      ],
      delays: [],
      excavatorAssignments: [
        {
          total_loads: 20,
          total_bcm: 280,
          excavator_activity: {
            activity_date: '2026-11-10',
            shift_type: 'night',
            site: { name: 'Brakfontein Pit' },
          },
        },
      ],
      dozerRolls: [],
      breakdowns: [],
      dailyLogs: [],
      isControlRoom: false,
      deptId: 'dept-prod',
      machineHoursByLog: new Map(),
      fuelLogsByLog: new Map(),
      productionByLog: new Map(),
    });

    expect(result.shiftRows[0]?.loads).toBe(20);
    expect(result.shiftRows[0]?.dozerRolloverBcm).toBe(1500);
  });

  it('applies each breakdown ticket once to the shift containing time_in', () => {
    const machine = {
      name: 'ADT-79',
      machine_type: 'ADT',
      bin_factor: null,
      serial_number: 'SN-79',
      sites: { name: 'Brakfontein Pit' },
    };
    const result = buildShiftAndMachineReports({
      operations: [
        {
          id: 'op-day',
          machine_id: 'm-1',
          shift_date: '2026-12-02',
          shift_type: 'day',
          start_smu: 1000,
          end_smu: 1006,
          hours_worked: 6,
          machine,
          delay_entries: [],
        },
        {
          id: 'op-night',
          machine_id: 'm-1',
          shift_date: '2026-12-02',
          shift_type: 'night',
          start_smu: 1006,
          end_smu: 1012,
          hours_worked: 6,
          machine,
          delay_entries: [],
        },
      ],
      loads: [],
      delays: [],
      excavatorAssignments: [],
      dozerRolls: [],
      breakdowns: [
        {
          id: 'bd-day',
          fleet_id: 'ADT-79',
          machine_name: 'ADT-79',
          machine_type: 'ADT',
          reason: 'Hydraulic leak',
          repair_notes: null,
          date_in: '2026-12-02',
          time_in: '09:00',
          date_out: null,
          duration_minutes: 720,
          status: 'active',
        },
        {
          id: 'bd-night',
          fleet_id: 'ADT-79',
          machine_name: 'ADT-79',
          machine_type: 'ADT',
          reason: 'Sensor fault',
          repair_notes: null,
          date_in: '2026-12-02',
          time_in: '20:00',
          date_out: null,
          duration_minutes: 480,
          status: 'active',
        },
      ],
      dailyLogs: [],
      isControlRoom: false,
      deptId: 'dept-prod',
      machineHoursByLog: new Map(),
      fuelLogsByLog: new Map(),
      productionByLog: new Map(),
    });

    const day = result.machineOperationLogs.find((log) => log.shift === 'day');
    const night = result.machineOperationLogs.find((log) => log.shift === 'night');
    expect(day?.engineeringDelayMinutes).toBe(720);
    expect(night?.engineeringDelayMinutes).toBe(480);
    expect((day?.engineeringDelayMinutes ?? 0) + (night?.engineeringDelayMinutes ?? 0)).toBe(1200);
  });

  it('prefers recorded engineering delays over the ticket fallback', () => {
    const machine = {
      name: 'ADT-79',
      machine_type: 'ADT',
      bin_factor: null,
      serial_number: 'SN-79',
      sites: { name: 'Brakfontein Pit' },
    };
    const result = buildShiftAndMachineReports({
      operations: [
        {
          id: 'op-day',
          machine_id: 'm-1',
          shift_date: '2026-12-02',
          shift_type: 'day',
          start_smu: 1000,
          end_smu: 1006,
          hours_worked: 6,
          machine,
          delay_entries: [
            { duration_hours: 1, deleted_at: null, delay_category: { name: 'Maintenance' } },
          ],
        },
      ],
      loads: [],
      delays: [],
      excavatorAssignments: [],
      dozerRolls: [],
      breakdowns: [
        {
          id: 'bd-day',
          fleet_id: 'ADT-79',
          machine_name: 'ADT-79',
          machine_type: 'ADT',
          reason: 'Hydraulic leak',
          repair_notes: null,
          date_in: '2026-12-02',
          time_in: '09:00',
          date_out: null,
          duration_minutes: 720,
          status: 'active',
        },
      ],
      dailyLogs: [],
      isControlRoom: false,
      deptId: 'dept-prod',
      machineHoursByLog: new Map(),
      fuelLogsByLog: new Map(),
      productionByLog: new Map(),
    });

    expect(result.machineOperationLogs[0]?.engineeringDelayMinutes).toBe(60);
  });

  it('classifies categories with the same canonical taxonomy as the A&U ledger', () => {
    const machine = { name: 'EXC-1', machine_type: 'Excavator', bin_factor: null };
    const result = buildShiftAndMachineReports({
      operations: [
        {
          id: 'op-1',
          machine_id: 'm-1',
          shift_date: '2026-12-02',
          shift_type: 'day',
          start_smu: 1000,
          end_smu: 1006,
          hours_worked: 6,
          machine,
          delay_entries: [
            // A&U maps generic Production to the `other` ledger bucket (nonProduction).
            { duration_hours: 1.5, deleted_at: null, delay_category: { name: 'Production' } },
            { duration_hours: 0.5, deleted_at: null, delay_category: { name: 'Safety Talks' } },
          ],
        },
      ],
      loads: [],
      delays: [],
      excavatorAssignments: [],
      dozerRolls: [],
      breakdowns: [],
      dailyLogs: [],
      isControlRoom: false,
      deptId: 'dept-prod',
      machineHoursByLog: new Map(),
      fuelLogsByLog: new Map(),
      productionByLog: new Map(),
    });

    const log = result.machineOperationLogs[0];
    expect(log?.nonSiteDelayMinutes).toBe(90);
    expect(log?.productionDelayMinutes).toBe(30);
    expect(log?.engineeringDelayMinutes).toBe(0);
  });
});
