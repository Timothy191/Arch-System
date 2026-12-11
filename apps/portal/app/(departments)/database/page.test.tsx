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

import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import DatabaseError from './error';
import DatabaseLayout from './layout';
import DatabaseLoading from './loading';
import DatabaseDashboardPage, { DatabaseDashboardContent } from './page';
import { parsePrometheusMetrics } from './supabase-telemetry';

const mockFrom = jest.fn();
const mockCreateReadReplicaClient = jest.fn();

jest.mock('@repo/supabase/read-replica', () => ({
  createReadReplicaClient: () => mockCreateReadReplicaClient(),
}));

jest.mock('@repo/ui', () => ({
  Badge: ({ children, variant }: { children: React.ReactNode; variant?: string }) => (
    <span data-testid="badge" data-variant={variant}>
      {children}
    </span>
  ),
}));

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

const mockRequest = { host: 'localhost:3000' };

jest.mock('next/headers', () => ({
  headers: async () => ({ get: (name: string) => (name === 'host' ? mockRequest.host : null) }),
}));

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  usePathname: jest.fn(() => '/database'),
}));

jest.mock('@/components/nav/ActiveDepartmentSetter', () => ({
  ActiveDepartmentSetter: ({ department }: { department: string | null }) => (
    <div data-testid="active-dept-setter" data-dept={department ?? ''} />
  ),
}));

jest.mock('@/lib/errors/error-logger', () => ({
  logError: jest.fn(),
}));

describe('Database Admin Department Route Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest.host = 'localhost:3000';
    delete process.env.GRAFANA_PUBLIC_URL;
  });

  describe('DatabaseDashboardPage (page.tsx)', () => {
    it('renders live connected badge and aggregated row counts when read replica queries succeed', async () => {
      mockFrom.mockImplementation((tableName: string) => ({
        select: jest.fn(async () => ({
          count: tableName === 'departments' ? 12 : 10,
          error: null,
        })),
      }));
      mockCreateReadReplicaClient.mockResolvedValue({
        from: (tableName: string) => mockFrom(tableName),
      });

      const jsx = await DatabaseDashboardContent();
      render(jsx);

      expect(screen.getByText('Supabase PostgreSQL 17 Operations Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Supabase Live Connected')).toBeInTheDocument();
      expect(screen.getByText('SUPABASE CLUSTER METRICS')).toBeInTheDocument();
      expect(screen.getByText('522')).toBeInTheDocument();
      expect(screen.getByTestId('department-readiness-matrix')).toBeInTheDocument();
      expect(screen.getByText('Migration #229')).toBeInTheDocument();
      expect(screen.getByText('Migration #220')).toBeInTheDocument();
      expect(screen.getByTestId('redis-insight-workbench-card')).toBeInTheDocument();
      expect(screen.getByText('Open RedisInsight (:5540)')).toBeInTheDocument();
      expect(screen.getByText('drilling:telemetry:stream')).toBeInTheDocument();
      expect(screen.getByTestId('supabase-prometheus-telemetry-card')).toBeInTheDocument();
      expect(screen.getByText('Open Grafana (:9091)')).toBeInTheDocument();
      expect(screen.getByTestId('supabase-addons-health-card')).toBeInTheDocument();
      expect(screen.getByText('refresh-dept-production-summary')).toBeInTheDocument();
    });

    it('drops local-only monitoring links when the request is hosted', async () => {
      mockRequest.host = 'app.example.com';
      mockCreateReadReplicaClient.mockRejectedValue(new Error('Replica offline'));

      const jsx = await DatabaseDashboardContent();
      const { container } = render(jsx);

      expect(container.querySelectorAll('a[href*="localhost"]')).toHaveLength(0);
      expect(screen.queryByText('Open RedisInsight (:5540)')).not.toBeInTheDocument();
      expect(screen.getByText(/Local sidecar/)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Open Grafana/ })).not.toBeInTheDocument();
      expect(screen.getByText(/GRAFANA_PUBLIC_URL/)).toBeInTheDocument();
    });

    it('wraps DatabaseDashboardContent in Suspense via default export', () => {
      const jsx = DatabaseDashboardPage();
      expect(jsx).toBeTruthy();
      expect(jsx.props.fallback).toBeTruthy();
    });

    it('links the Grafana button to GRAFANA_PUBLIC_URL when configured', async () => {
      mockRequest.host = 'app.example.com';
      process.env.GRAFANA_PUBLIC_URL = 'https://grafana.example.com';
      mockCreateReadReplicaClient.mockRejectedValue(new Error('Replica offline'));

      const jsx = await DatabaseDashboardContent();
      render(jsx);

      expect(screen.getByRole('link', { name: /Open Grafana/ })).toHaveAttribute(
        'href',
        'https://grafana.example.com'
      );
      expect(screen.queryByText(/GRAFANA_PUBLIC_URL/)).not.toBeInTheDocument();
    });

    it('parses Supabase Prometheus metric lines and aggregates labeled series accurately', () => {
      const sampleMetrics = [
        '# HELP pg_up Whether the last scrape of metrics from PostgreSQL was able to connect',
        'pg_up{project="mrwhtxbhrzyttlsyuofc"} 1',
        'connection_stats_connection_count{username="authenticator"} 4',
        'connection_stats_connection_count{username="supabase_admin"} 15',
        'node_load1{project="mrwhtxbhrzyttlsyuofc"} 0.05',
      ].join('\n');

      const parsed = parsePrometheusMetrics(sampleMetrics);
      expect(parsed.pg_up).toBe(1);
      expect(parsed.connection_stats_connection_count).toBe(19);
      expect(parsed.node_load1).toBeCloseTo(0.05);
    });

    it('degrades gracefully to Supabase Standby when read replica connection throws or fails', async () => {
      mockCreateReadReplicaClient.mockRejectedValue(new Error('Replica offline'));

      const jsx = await DatabaseDashboardContent();
      render(jsx);

      expect(screen.getByText('Supabase Standby')).toBeInTheDocument();
      expect(screen.getAllByText('Standby').length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('DatabaseLayout (layout.tsx)', () => {
    it('renders ActiveDepartmentSetter and DepartmentLayout for database department', async () => {
      const jsx = await DatabaseLayout({
        children: <div data-testid="db-child">Database Child Content</div>,
      });
      render(jsx);

      expect(screen.getByTestId('active-dept-setter')).toHaveAttribute('data-dept', 'database');
      expect(screen.getByTestId('db-child')).toBeInTheDocument();
    });
  });

  describe('DatabaseLoading (loading.tsx)', () => {
    it('renders an accessible skeleton loader with aria-busy and cluster metric placeholders', () => {
      const { container } = render(<DatabaseLoading />);

      const root = container.firstElementChild as HTMLElement;
      expect(root).toHaveAttribute('aria-busy', 'true');
      expect(root).toHaveAttribute('aria-label', 'Loading database operations');
      expect(screen.getByText('SUPABASE CLUSTER METRICS')).toBeInTheDocument();
      expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(5);
    });
  });

  describe('DatabaseError (error.tsx)', () => {
    it('renders Database Error heading and calls reset handler when Try again is clicked', () => {
      const resetMock = jest.fn();
      const testError = new Error('Connection pool exhausted');

      render(<DatabaseError error={testError} reset={resetMock} />);

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('Database Error')).toBeInTheDocument();
      expect(screen.getByText('Connection pool exhausted')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
      expect(resetMock).toHaveBeenCalledTimes(1);
    });
  });
});
