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

import { DEPARTMENTS, getDepartmentTabs } from '@repo/departments/data-access';
import { DepartmentLayout } from '@repo/ui/DepartmentLayout';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';

const mockUsePathname = jest.fn(() => '/control-room');
const mockUseSearchParams = jest.fn(() => new URLSearchParams());

jest.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => mockUseSearchParams(),
}));
describe('DepartmentLayout — Control Room Department & Auto-hide Sidebar', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockUsePathname.mockReturnValue('/control-room');
    mockUseSearchParams.mockReturnValue(new URLSearchParams());
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const controlRoomDept = DEPARTMENTS.find((d) => d.name === 'control-room')!;
  const controlRoomTabs = getDepartmentTabs('control-room');

  it('renders Control Room department tabs and title correctly', () => {
    render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs}>
        <div>Control Room Main Content</div>
      </DepartmentLayout>
    );

    // Title / Department text
    expect(screen.getAllByText('Control Room').length).toBeGreaterThan(0);
    expect(screen.getByText('Control Room Main Content')).toBeInTheDocument();

    // Verify all Control Room tabs are present in the side menu
    const dashboardLinks = screen.getAllByRole('link', { name: /^Dashboard$/i });
    expect(dashboardLinks).toHaveLength(2);
    expect(dashboardLinks[0]).toHaveAttribute('href', '/control-room');
    expect(screen.getByTestId('reports-subtab-dashboard')).toHaveAttribute(
      'href',
      '/control-room/reports'
    );
    const scadaDashboardSubtab = screen.getByTestId('dashboard-subtab-scada');
    expect(scadaDashboardSubtab).toBeInTheDocument();
    expect(scadaDashboardSubtab).toHaveAttribute('href', '/control-room');
    expect(scadaDashboardSubtab).toHaveTextContent('SCADA Dashboard');
    expect(screen.getByRole('link', { name: /Hourly Loads/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Machine Operations/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Delays$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Excavator Activity/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Reports/i })).toBeInTheDocument();
    expect(screen.getByTestId('reports-subtabs-toggle')).toHaveAttribute('aria-expanded', 'true');
    const pdfReportSubtab = screen.getByTestId('reports-subtab-pdf-report');
    expect(pdfReportSubtab).toBeInTheDocument();
    expect(pdfReportSubtab).toHaveAttribute('href', '/control-room/reports?tab=pdf-report');
    const whatsappReportSubtab = screen.getByTestId('reports-subtab-whatsapp-report');
    expect(whatsappReportSubtab).toBeInTheDocument();
    expect(whatsappReportSubtab).toHaveAttribute(
      'href',
      '/control-room/reports?tab=whatsapp-report'
    );
    expect(whatsappReportSubtab).toHaveTextContent('WhatsApp Report');
    expect(screen.getByTestId('dashboard-subtabs-toggle')).toHaveAttribute('aria-expanded', 'true');
    const shiftOperationsSubtab = screen.getByTestId('dashboard-subtab-shift-operations');
    expect(shiftOperationsSubtab).toBeInTheDocument();
    expect(shiftOperationsSubtab).toHaveAttribute('href', '/control-room/shift-compilation');
    const shiftCloseoutSubtab = screen.getByTestId('dashboard-subtab-shift-closeout');
    expect(shiftCloseoutSubtab).toBeInTheDocument();
    expect(shiftCloseoutSubtab).toHaveAttribute('href', '/control-room/shift-closeout');
    expect(shiftCloseoutSubtab).toHaveTextContent('Shift Closeout');

    // Verify exact ordering (Dashboard at the top with Shift Operations as its sub-tab)
    expect(controlRoomTabs.map((t) => t.label)).toEqual([
      'Dashboard',
      'Excavator Activity',
      'Hourly Loads',
      'Machine Operations',
      'Delays',
      'Reports',
    ]);
  });

  it('reveals the sidebar when mouse enters proximity or hover zone and auto collapses after delay on mouse leave', () => {
    const { container } = render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs}>
        <div>Main Area</div>
      </DepartmentLayout>
    );

    const aside = container.querySelector('aside')!;
    const trigger = container.querySelector('[aria-hidden="true"]')!;

    // Initially collapsed: has negative translate
    expect(aside.className).toContain('-translate-x-[calc(100%-12px)]');
    expect(aside.className).not.toContain('translate-x-0');

    // Trigger proximity / hover by entering the edge trigger zone
    act(() => {
      fireEvent.mouseEnter(trigger);
    });

    // Sidebar should now be revealed
    expect(aside.className).toContain('translate-x-0');

    // Mouse leaves aside
    act(() => {
      fireEvent.mouseLeave(aside);
    });

    // Immediately after mouse leave, it should still be open during the delay window
    expect(aside.className).toContain('translate-x-0');

    // Advance timer past the collapse delay (450ms)
    act(() => {
      jest.advanceTimersByTime(500);
    });

    // Now it should be auto-collapsed
    expect(aside.className).toContain('-translate-x-[calc(100%-12px)]');
  });

  it('cancels auto collapse if mouse re-enters sidebar before delay expires', () => {
    const { container } = render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs}>
        <div>Main Area</div>
      </DepartmentLayout>
    );

    const aside = container.querySelector('aside')!;

    // Reveal sidebar
    act(() => {
      fireEvent.mouseEnter(aside);
    });
    expect(aside.className).toContain('translate-x-0');

    // Mouse leaves
    act(() => {
      fireEvent.mouseLeave(aside);
    });

    // Advance 200ms (less than 450ms delay)
    act(() => {
      jest.advanceTimersByTime(200);
    });
    expect(aside.className).toContain('translate-x-0');

    // Re-enter sidebar
    act(() => {
      fireEvent.mouseEnter(aside);
    });

    // Advance another 300ms
    act(() => {
      jest.advanceTimersByTime(300);
    });

    // Should still remain revealed because timer was reset
    expect(aside.className).toContain('translate-x-0');
  });

  it('reveals on global mouse proximity near left edge (< 36px)', () => {
    const { container } = render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs}>
        <div>Main Area</div>
      </DepartmentLayout>
    );

    const aside = container.querySelector('aside')!;
    const mainContainer = container.firstElementChild!;

    // Initially collapsed
    expect(aside.className).toContain('-translate-x-[calc(100%-12px)]');

    // Move mouse near left edge (clientX = 20)
    act(() => {
      fireEvent.mouseMove(mainContainer, { clientX: 20 });
    });

    expect(aside.className).toContain('translate-x-0');
  });

  it('pins sidebar permanently when clicking Pin button and toggles main content padding offset', () => {
    const { container } = render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs}>
        <div>Main Area</div>
      </DepartmentLayout>
    );

    const aside = container.querySelector('aside')!;
    const workspace = screen.getByRole('region', { name: 'Department workspace' });
    const pinBtn = screen.getByRole('button', { name: /Pin sidebar/i });

    // Initial unpinned state: base padding p-lg with pl-12 rail clearance
    expect(container.querySelector('main')).toBeNull();
    expect(workspace.className).toContain('p-lg');
    expect(workspace.className).toContain('pl-12');
    expect(workspace.className).not.toContain('pl-64');

    // Click pin button
    act(() => {
      fireEvent.click(pinBtn);
    });

    // Pinned state: base padding p-lg with pl-64 expanded sidebar clearance
    expect(aside.className).toContain('translate-x-0');
    expect(workspace.className).toContain('p-lg');
    expect(workspace.className).toContain('pl-64');
    expect(workspace.className).not.toContain('pl-12');

    // Mouse leaves
    act(() => {
      fireEvent.mouseLeave(aside);
      jest.advanceTimersByTime(1000);
    });

    // Stays open and pinned
    expect(aside.className).toContain('translate-x-0');
    expect(workspace.className).toContain('pl-64');
  });

  it('highlights Dashboard or PDF Report sub-tab under Reports and toggles sub-tabs via the small arrow button', () => {
    mockUsePathname.mockReturnValue('/control-room/reports');
    mockUseSearchParams.mockReturnValue(new URLSearchParams('tab=pdf-report'));

    render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs}>
        <div>Reports Content</div>
      </DepartmentLayout>
    );

    const reportsLink = screen.getByRole('link', { name: /^Reports$/i });
    const reportsDashboardLink = screen.getByTestId('reports-subtab-dashboard');
    const pdfReportLink = screen.getByTestId('reports-subtab-pdf-report');
    const arrowToggle = screen.getByTestId('reports-subtabs-toggle');

    expect(pdfReportLink.className).toContain('bg-[var(--accent-blue)]/10');
    expect(reportsDashboardLink.className).not.toContain('bg-[var(--accent-blue)]/10');
    expect(reportsLink.className).not.toContain('bg-[var(--accent-blue)]/10');

    // Click the small arrow button to collapse sub-tabs
    fireEvent.click(arrowToggle);
    expect(arrowToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('reports-subtabs')).not.toBeInTheDocument();

    // Click the small arrow button again to expand sub-tabs
    fireEvent.click(arrowToggle);
    expect(arrowToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('reports-subtabs')).toBeInTheDocument();
  });

  it('highlights Shift Operations sub-tab under Dashboard and toggles Dashboard sub-tabs via the arrow button', () => {
    mockUsePathname.mockReturnValue('/control-room/shift-compilation');
    mockUseSearchParams.mockReturnValue(new URLSearchParams());

    render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs}>
        <div>Shift Operations Content</div>
      </DepartmentLayout>
    );

    const dashboardLinks = screen.getAllByRole('link', { name: /^Dashboard$/i });
    const mainDashboardLink = dashboardLinks[0]!;
    const shiftOperationsSubtab = screen.getByTestId('dashboard-subtab-shift-operations');
    const dashboardArrowToggle = screen.getByTestId('dashboard-subtabs-toggle');

    expect(shiftOperationsSubtab.className).toContain('bg-[var(--accent-blue)]/10');
    expect(mainDashboardLink.className).not.toContain('bg-[var(--accent-blue)]/10');

    // Click the small arrow button to collapse Dashboard sub-tabs
    fireEvent.click(dashboardArrowToggle);
    expect(dashboardArrowToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('dashboard-subtabs')).not.toBeInTheDocument();

    // Click the small arrow button again to expand Dashboard sub-tabs
    fireEvent.click(dashboardArrowToggle);
    expect(dashboardArrowToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('dashboard-subtabs')).toBeInTheDocument();
  });

  it('locks the sidebar to fixed full-screen height while scrolling, honors defaultPinned, and renders an editorial Active Command header distinct from nav cards', () => {
    const { container } = render(
      <DepartmentLayout department={controlRoomDept} tabs={controlRoomTabs} defaultPinned>
        <div>Pinned Scrollable Content</div>
      </DepartmentLayout>
    );

    const aside = container.querySelector('aside')!;
    const workspace = screen.getByRole('region', { name: 'Department workspace' });
    const commandHeader = screen.getByTestId('sidebar-command-header');

    expect(aside.className).toContain('fixed');
    expect(aside.className).toContain('top-14');
    expect(aside.className).toContain('bottom-12');
    expect(aside.className).toContain('left-0');
    expect(aside.className).toContain('translate-x-0');
    expect(workspace.className).toContain('pl-64');
    expect(commandHeader).toHaveTextContent('Active Command');
    expect(commandHeader).toHaveTextContent('Control Room');
    expect(commandHeader.className).not.toContain('gold-steel-border');
    expect(commandHeader.className).toContain('border-b');
  });

  it('renders all 6 Access Logs sub-tabs under Access Control sidebar and highlights active category', () => {
    const accessControlDept = DEPARTMENTS.find((d) => d.name === 'access-control')!;
    const accessControlTabs = getDepartmentTabs('access-control');
    mockUsePathname.mockReturnValue('/access-control/access-logs');
    mockUseSearchParams.mockReturnValue(new URLSearchParams('category=fleet-coal-trucks'));

    render(
      <DepartmentLayout department={accessControlDept} tabs={accessControlTabs}>
        <div>Access Logs Content</div>
      </DepartmentLayout>
    );

    const expectedSubtabs = [
      { key: 'employees', label: 'Employees' },
      { key: 'contractors', label: 'Contractors' },
      { key: 'fleet-machines', label: 'Fleet (Machines on site)' },
      { key: 'fleet-ldv', label: 'Fleet (Company LDV)' },
      { key: 'fleet-personal', label: 'Fleet (Personal Vehicles of employees)' },
      { key: 'fleet-coal-trucks', label: 'Fleet (Coal trucks)' },
    ];

    expect(screen.getByTestId('access-logs-subtabs')).toBeInTheDocument();
    for (const subtab of expectedSubtabs) {
      const link = screen.getByTestId(`access-logs-subtab-${subtab.key}`);
      expect(link).toHaveTextContent(subtab.label);
      expect(link).toHaveAttribute('href', `/access-control/access-logs?category=${subtab.key}`);
    }

    const activeCoalLink = screen.getByTestId('access-logs-subtab-fleet-coal-trucks');
    expect(activeCoalLink.className).toContain('bg-[var(--accent-blue)]/10');
    expect(screen.queryByLabelText('Toggle department navigation')).not.toBeInTheDocument();
  });

  it('omits Daily Log, Reports, and History from Office sidebar tabs', () => {
    const officeDept = DEPARTMENTS.find((d) => d.name === 'office')!;
    const officeTabs = getDepartmentTabs('office');
    mockUsePathname.mockReturnValue('/office');
    mockUseSearchParams.mockReturnValue(new URLSearchParams(''));

    render(
      <DepartmentLayout department={officeDept} tabs={officeTabs}>
        <div>Office Content</div>
      </DepartmentLayout>
    );

    expect(screen.getByText('Office Workspace')).toBeInTheDocument();
    expect(screen.queryByText('Daily Log')).not.toBeInTheDocument();
    expect(screen.queryByText('Reports')).not.toBeInTheDocument();
    expect(screen.queryByText('History')).not.toBeInTheDocument();
  });

  it('uses dedicated report routes, WAI-ARIA current/pressed attributes, and Escape-to-close for Engineering', () => {
    localStorage.removeItem('arch:sidebar:pinned');
    const engineeringDept = DEPARTMENTS.find((d) => d.name === 'engineering')!;
    const engineeringTabs = getDepartmentTabs('engineering');
    mockUsePathname.mockReturnValue('/engineering/reports/pdf');
    mockUseSearchParams.mockReturnValue(new URLSearchParams(''));

    const { container } = render(
      <DepartmentLayout department={engineeringDept} tabs={engineeringTabs}>
        <div>Engineering PDF Report</div>
      </DepartmentLayout>
    );

    const aside = container.querySelector('aside')!;
    expect(aside).toHaveAttribute('aria-label', 'Engineering navigation sidebar');
    expect(screen.getByRole('navigation', { name: 'Engineering navigation' })).toBeInTheDocument();

    expect(screen.getByTestId('reports-subtab-dashboard')).toHaveAttribute(
      'href',
      '/engineering/reports'
    );
    expect(screen.getByTestId('reports-subtab-pdf-report')).toHaveAttribute(
      'href',
      '/engineering/reports/pdf'
    );
    expect(screen.getByTestId('reports-subtab-pdf-report')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('reports-subtab-whatsapp-report')).toHaveAttribute(
      'href',
      '/engineering/reports/whatsapp'
    );

    const pinBtn = screen.getByRole('button', { name: /Pin sidebar/i });
    expect(pinBtn).toHaveAttribute('aria-pressed', 'false');

    // Open unpinned sidebar, then press Escape to close
    act(() => {
      fireEvent.mouseEnter(aside);
    });
    expect(aside.className).toContain('translate-x-0');

    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(aside.className).toContain('-translate-x-[calc(100%-12px)]');
  });

  it('renders engineering sidebar video background and falls back to static schematic on error', () => {
    render(
      <DepartmentLayout
        department={{
          name: 'engineering',
          displayName: 'Engineering',
          description: 'Engineering department',
        }}
        tabs={[{ name: 'dashboard', displayName: 'Dashboard', icon: 'LayoutDashboard' }]}
        userEmail="eng@plantcor.com"
      >
        <div>Engineering Content</div>
      </DepartmentLayout>
    );

    const video = screen.getByTestId('engineering-sidebar-video') as HTMLVideoElement;
    expect(video).toHaveAttribute('src', '/images/departments/engineering.mp4');
    expect(video.muted).toBe(true);
    expect(video).toHaveAttribute('autoplay');
    expect(video).toHaveAttribute('loop');
    expect(video).toHaveAttribute('playsinline');

    const commandHeader = screen.getByTestId('sidebar-command-header');
    expect(commandHeader.className).toContain('bg-slate-900/[0.06]');
    expect(commandHeader.className).not.toContain('gold-steel-border');
    expect(screen.getByText('Active Command').className).toContain('text-amber-950');
    expect(commandHeader.textContent).toContain('Engineering');
    expect(commandHeader.innerHTML).toContain('text-slate-950');

    fireEvent.error(video);
    expect(screen.queryByTestId('engineering-sidebar-video')).not.toBeInTheDocument();
    expect(screen.getByTestId('engineering-sidebar-fallback-svg')).toBeInTheDocument();
  });

  it('never emits SSR opacity:0 on workspace content or a nested <main> landmark', () => {
    const engineeringDept = DEPARTMENTS.find((d) => d.name === 'engineering')!;
    const engineeringTabs = getDepartmentTabs('engineering');
    const ssrHtml = renderToString(
      <DepartmentLayout department={engineeringDept} tabs={engineeringTabs}>
        <div data-testid="ssr-visible-child">SSR Visible Engineering Content</div>
      </DepartmentLayout>
    );

    expect(ssrHtml).toContain('role="region"');
    expect(ssrHtml).toContain('aria-label="Department workspace"');
    expect(ssrHtml).not.toContain('<main');
    expect(ssrHtml).not.toMatch(/style="[^"]*opacity:\s*0\b/);
    expect(ssrHtml).toContain('SSR Visible Engineering Content');
  });
});
