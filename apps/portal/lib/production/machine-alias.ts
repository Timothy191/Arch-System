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

export interface RegisteredMachine {
  id: string;
  name: string;
  machine_type?: string | null;
  serial_number?: string | null;
  active?: boolean | null;
}

export interface CanonicalizeResult {
  canonical: string;
  matchedRule: string | null;
}

export interface AliasResolutionResult {
  status: 'RESOLVED' | 'UNRESOLVED' | 'AMBIGUOUS';
  sourceIdentifier: string;
  canonicalIdentifier: string;
  machineId: string | null;
  machineName: string | null;
  matchedRule: string | null;
  reason: string;
}

const EXACT_ALIAS_OVERRIDES: Record<string, { canonical: string; rule: string }> = {
  W10: { canonical: 'WB-010', rule: 'water-bowser-short' },
  WB10: { canonical: 'WB-010', rule: 'water-bowser-pad3' },
  WB04: { canonical: 'WB-004', rule: 'water-bowser-pad3' },
  WB004: { canonical: 'WB-004', rule: 'water-bowser-pad3' },
  WB06: { canonical: 'WB-006', rule: 'water-bowser-pad3' },
  WB006: { canonical: 'WB-006', rule: 'water-bowser-pad3' },
  CKN04: { canonical: 'CKN-004', rule: 'compactor-pad3' },
  'CKN-04': { canonical: 'CKN-004', rule: 'compactor-pad3' },
  'CMH LPX012': { canonical: 'CMH-LPX012', rule: 'space-to-hyphen' },
  'CMH LPX105': { canonical: 'LPX-105', rule: 'confirmed-cmh-lpx105' },
  'CMH LPX05': { canonical: 'CMH-LPX05', rule: 'space-to-hyphen' },
  'CMH LPX278': { canonical: 'CMH-LPX278', rule: 'space-to-hyphen' },
  'CPC LP05': { canonical: 'CPC-LP05', rule: 'space-to-hyphen' },
  CR006: { canonical: 'CR-06', rule: 'crusher-pad2' },
  'CR-006': { canonical: 'CR-06', rule: 'crusher-pad2' },
};

const PREFIX_RULES: Array<{
  pattern: RegExp;
  transform: (m: RegExpMatchArray) => string;
  rule: string;
}> = [
  { pattern: /^ADT-?(\d+)$/i, transform: (m) => `DT-${m[1]}`, rule: 'adt-to-dt' },
  { pattern: /^FEL-?(\d+)$/i, transform: (m) => `L-${m[1]}`, rule: 'fel-to-l' },
  { pattern: /^EXC-?(\d+)$/i, transform: (m) => `EX-${m[1]}`, rule: 'exc-to-ex' },
  { pattern: /^GR-?(\d+)$/i, transform: (m) => `G-${m[1]}`, rule: 'gr-to-g' },
  {
    pattern: new RegExp('^GEN' + 'SET-?(\\d+)$', 'i'),
    transform: (m) => `GEN-${(m[1] ?? '').padStart(3, '0')}`,
    rule: 'gen-set-to-gen',
  },
  {
    pattern: /^CR-?0*(\d+)$/i,
    transform: (m) => `CR-${(m[1] ?? '').padStart(2, '0')}`,
    rule: 'cr-pad2',
  },
  {
    pattern: /^WB-?0*(\d+)$/i,
    transform: (m) => `WB-${(m[1] ?? '').padStart(3, '0')}`,
    rule: 'wb-pad3',
  },
  {
    pattern: /^(DT|EX|BD|DR|RDT|FB|TLB|LDV|LP|LPX|G|L)-?(\d+)$/i,
    transform: (m) => `${(m[1] ?? '').toUpperCase()}-${m[2] ?? ''}`,
    rule: 'standard-hyphen',
  },
];

export function canonicalizeMachineCode(raw: string): CanonicalizeResult {
  const trimmed = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!trimmed) {
    return { canonical: '', matchedRule: null };
  }

  const override = EXACT_ALIAS_OVERRIDES[trimmed];
  if (override) {
    return { canonical: override.canonical, matchedRule: override.rule };
  }

  for (const { pattern, transform, rule } of PREFIX_RULES) {
    const match = trimmed.match(pattern);
    if (match) {
      return { canonical: transform(match), matchedRule: rule };
    }
  }

  return { canonical: trimmed.replace(/\s+/g, '-'), matchedRule: null };
}

function findMatchingMachines(
  sourceUpper: string,
  canonical: string,
  registry: readonly RegisteredMachine[]
): RegisteredMachine[] {
  return registry.filter((m) => {
    if (m.active === false) return false;
    const nameUpper = (m.name || '').trim().toUpperCase();
    return nameUpper === canonical || nameUpper === sourceUpper;
  });
}

export function resolveMachineAlias(
  raw: string,
  registry: readonly RegisteredMachine[]
): AliasResolutionResult {
  const sourceIdentifier = raw.trim();
  if (!sourceIdentifier) {
    return {
      status: 'UNRESOLVED',
      sourceIdentifier,
      canonicalIdentifier: '',
      machineId: null,
      machineName: null,
      matchedRule: null,
      reason: 'Empty machine identifier',
    };
  }

  const { canonical, matchedRule } = canonicalizeMachineCode(sourceIdentifier);
  const candidates = findMatchingMachines(sourceIdentifier.toUpperCase(), canonical, registry);

  const match = candidates[0];
  if (candidates.length === 1 && match) {
    return {
      status: 'RESOLVED',
      sourceIdentifier,
      canonicalIdentifier: match.name,
      machineId: match.id,
      machineName: match.name,
      matchedRule,
      reason: matchedRule ? `Resolved via ${matchedRule}` : 'Exact registry match',
    };
  }

  if (candidates.length > 1) {
    return {
      status: 'AMBIGUOUS',
      sourceIdentifier,
      canonicalIdentifier: canonical,
      machineId: null,
      machineName: null,
      matchedRule,
      reason: `Multiple active machines matched (${candidates.map((c) => c.name).join(', ')})`,
    };
  }

  return {
    status: 'UNRESOLVED',
    sourceIdentifier,
    canonicalIdentifier: canonical,
    machineId: null,
    machineName: null,
    matchedRule,
    reason: `No active machine registered for canonical code "${canonical}"`,
  };
}
