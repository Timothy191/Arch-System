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
  EM_DASH,
  formatNumber,
  formatPercent,
  formatRatio,
  formatTonnes,
} from './executive-format';
import type { ExecutiveData } from './executive-metrics';

const TONNE_DECIMALS = 2;
const RATE_DECIMALS = 2;
const DRIFT_DECIMALS = 1;

const PDF_TABLE_HEADERS = [
  'Date',
  'Coal (t)',
  'Waste (t)',
  'Total Tonnage (t)',
  'Fuel (L)',
  'Hours',
  'Drift %',
];

interface PdfReportData {
  title: string;
  subtitle: string;
  kpis: { label: string; value: string }[];
  tableHeaders: string[];
  tableRows: string[][];
}

function fixed(raw: number, decimals: number): string {
  return raw.toFixed(decimals);
}

export function buildExportRows(executive: ExecutiveData): Record<string, string>[] {
  return executive.daily.map((point) => ({
    Date: point.date,
    'Coal (t)': fixed(point.coal, TONNE_DECIMALS),
    'Waste (t)': fixed(point.waste, TONNE_DECIMALS),
    'Total (t)': fixed(point.total, TONNE_DECIMALS),
    'Fuel (L)': fixed(point.fuelLitres, TONNE_DECIMALS),
    'Machine Hours (h)': fixed(point.hours, TONNE_DECIMALS),
    'Fuel Efficiency (L/t)':
      point.fuelPerTonne === null ? '' : fixed(point.fuelPerTonne, RATE_DECIMALS),
    'Reconciliation Drift (%)': fixed(point.drift, DRIFT_DECIMALS),
  }));
}

function buildPdfKpis(executive: ExecutiveData): PdfReportData['kpis'] {
  const { mtd, fleet, breakdowns, target } = executive;
  const fuel = mtd.fuelPerTonne === null ? EM_DASH : formatNumber(mtd.fuelPerTonne, RATE_DECIMALS);
  return [
    { label: 'Total Tonnage', value: formatTonnes(mtd.total) },
    { label: 'Coal Removed', value: formatTonnes(mtd.coal) },
    { label: 'Waste Removed', value: formatTonnes(mtd.waste) },
    { label: 'Strip Ratio', value: formatRatio(mtd.stripRatio) },
    { label: 'Fuel Efficiency', value: `${fuel} L/t` },
    { label: 'Reconciliation Drift', value: formatPercent(mtd.avgAbsDriftPct) },
    { label: 'Fleet Availability', value: formatPercent(fleet.availabilityPct, 0) },
    { label: 'Active Breakdowns', value: formatNumber(breakdowns.open) },
    { label: 'Coal Target Attainment', value: formatPercent(target?.coalAttainmentPct ?? null) },
  ];
}

export function buildPdfReport(executive: ExecutiveData): PdfReportData {
  return {
    title: 'Executive Production & Fleet Report',
    subtitle: `Generated on ${executive.today} — Month-to-date analysis`,
    kpis: buildPdfKpis(executive),
    tableHeaders: [...PDF_TABLE_HEADERS],
    tableRows: executive.daily.map((point) => [
      point.date,
      fixed(point.coal, TONNE_DECIMALS),
      fixed(point.waste, TONNE_DECIMALS),
      fixed(point.total, TONNE_DECIMALS),
      fixed(point.fuelLitres, 0),
      fixed(point.hours, DRIFT_DECIMALS),
      `${fixed(point.drift, DRIFT_DECIMALS)}%`,
    ]),
  };
}
