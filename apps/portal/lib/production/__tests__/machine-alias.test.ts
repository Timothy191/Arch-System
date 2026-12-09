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

import { canonicalizeMachineCode, resolveMachineAlias } from '../machine-alias';

const SAMPLE_REGISTRY = [
  { id: '1', name: 'DT-34', active: true },
  { id: '2', name: 'DT-12', active: true },
  { id: '3', name: 'L-17', active: true },
  { id: '4', name: 'L-25', active: true },
  { id: '5', name: 'EX-48', active: true },
  { id: '6', name: 'CR-06', active: true },
  { id: '7', name: 'WB-010', active: true },
  { id: '8', name: 'WB-004', active: true },
  { id: '9', name: 'DR-06', active: true },
  { id: '10', name: 'G-25', active: true },
];

describe('canonicalizeMachineCode', () => {
  it.each([
    ['ADT34', 'DT-34'],
    ['ADT12', 'DT-12'],
    ['FEL17', 'L-17'],
    ['FEL25', 'L-25'],
    ['EXC48', 'EX-48'],
    ['CR006', 'CR-06'],
    ['WB10', 'WB-010'],
    ['W10', 'WB-010'],
    ['WB04', 'WB-004'],
    ['DR06', 'DR-06'],
    ['GR25', 'G-25'],
    ['CMH LPX105', 'LPX-105'],
  ])('maps %s -> %s', (raw, expected) => {
    expect(canonicalizeMachineCode(raw).canonical).toBe(expected);
  });
});

describe('resolveMachineAlias', () => {
  it('resolves registered aliases to canonical machine UUID', () => {
    const res = resolveMachineAlias('ADT34', SAMPLE_REGISTRY);
    expect(res.status).toBe('RESOLVED');
    expect(res.canonicalIdentifier).toBe('DT-34');
    expect(res.machineId).toBe('1');
  });

  it('reports unresolved identifiers without guessing', () => {
    const res = resolveMachineAlias('TLB12', SAMPLE_REGISTRY);
    expect(res.status).toBe('UNRESOLVED');
    expect(res.machineId).toBeNull();
  });
});
