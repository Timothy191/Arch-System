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

import { AreaChart, Text } from '@tremor/react';
import { linearForecast } from '@/lib/analytics/forecast';

interface TrendPoint {
  date: string;
  coal: number;
  waste: number;
}

export interface ProductionTrendChartProps {
  data: TrendPoint[];
  showForecast?: boolean;
}

export function ProductionTrendChart({ data, showForecast = true }: ProductionTrendChartProps) {
  const coalValues = data.map((d) => d.coal);
  const forecast: number[] = showForecast && data.length >= 7 ? linearForecast(coalValues, 7) : [];

  const lastDate = data.at(-1)?.date ?? new Date().toISOString().split('T')[0]!;

  const forecastPoints = forecast.map((forecastValue: number, dayOffset: number) => {
    const d = new Date(lastDate);
    d.setDate(d.getDate() + dayOffset + 1);
    return {
      date: d.toISOString().split('T')[0]!,
      coal: undefined,
      waste: undefined,
      'Coal Forecast': Math.max(0, Math.round(forecastValue)),
    };
  });

  const chartData = [
    ...data.map((d) => ({
      date: d.date,
      'Coal (t)': Math.round(d.coal),
      'Waste (t)': Math.round(d.waste),
      'Coal Forecast': undefined,
    })),
    ...forecastPoints,
  ];

  const categories =
    showForecast && forecast.length > 0
      ? ['Coal (t)', 'Waste (t)', 'Coal Forecast']
      : ['Coal (t)', 'Waste (t)'];

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Text className="text-[var(--text-muted)]">No production data in the last 30 days</Text>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-4 text-[var(--text-muted)] text-xs">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-accent-green" />
          Coal Removed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-accent-blue" />
          Waste Removed
        </span>
        {forecast.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-indigo-500" />
            7-day Forecast
          </span>
        )}
      </div>
      <AreaChart
        className="h-64"
        data={chartData}
        index="date"
        categories={categories as unknown as string[]}
        colors={['emerald', 'blue', 'indigo']}
        showLegend={false}
        showGridLines={false}
        curveType="monotone"
        connectNulls
      />
    </div>
  );
}
