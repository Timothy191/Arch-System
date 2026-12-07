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

import { SubagentCoordinator } from '@repo/agents';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { inngest, shiftCloseoutReportEvent } from '@repo/utils/inngest';
import { logError } from '@/lib/errors/error-logger';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

export interface ShiftCloseoutReportResult {
  readonly success: true;
  readonly filename: string;
  readonly aiSummary: string;
}

type ServiceClient = ReturnType<typeof createServiceRoleClient>;

interface ShiftReportRow {
  readonly report_date: string;
  readonly shift_type: string;
  readonly operator_name: string;
  readonly alarm_response_avg_seconds: number | null;
  readonly incident_ack_avg_seconds: number | null;
  readonly system_uptime_percent: number | null;
  readonly missed_incidents_count: number | null;
  readonly completed_checklist_count: number | null;
  readonly total_checklist_count: number | null;
  readonly summary_notes: string | null;
  readonly department_id: string;
}

async function fetchShiftReport(
  supabase: ServiceClient,
  reportId: string
): Promise<ShiftReportRow> {
  const { data: report, error } = await supabase
    .from('control_room_shift_reports')
    .select('*')
    .eq('id', reportId)
    .single();

  if (error || !report) {
    throw new Error(`Failed to fetch shift report: ${error?.message}`);
  }
  return report as unknown as ShiftReportRow;
}

function buildRawContext(report: ShiftReportRow): string {
  return `
        Shift Date: ${report.report_date}
        Shift Type: ${report.shift_type}
        Operator: ${report.operator_name}
        KPIs:
        - Alarm Response Avg: ${report.alarm_response_avg_seconds}s
        - Incident Ack Avg: ${report.incident_ack_avg_seconds}s
        - System Uptime: ${report.system_uptime_percent}%
        - Missed Incidents: ${report.missed_incidents_count}
        Checklist Completed: ${report.completed_checklist_count}/${report.total_checklist_count}
        Original Notes: ${report.summary_notes}
      `;
}

async function generateExecutiveSummary(
  report: ShiftReportRow,
  rawContext: string
): Promise<string> {
  try {
    const coordinator = new SubagentCoordinator();
    return await coordinator.run(
      'Summarize the shift report into a clear, professional executive summary paragraph suitable for management.',
      [
        {
          id: 'generate-summary',
          specialistRole: 'Executive Summarizer',
          instructions:
            'Review the shift KPIs and notes, and write a single 3-4 sentence professional executive summary of the shift performance. Do not include introductory or concluding filler. Start directly with the summary.',
          workspaceContext: rawContext,
          expectation: 'A single concise paragraph.',
        },
      ]
    );
  } catch (aiErr) {
    logError(aiErr instanceof Error ? aiErr : new Error(String(aiErr)), {
      context: 'ai_shift_summary_fallback',
    });
    return `(Auto-Summary unavailable) ${report.summary_notes || ''}`;
  }
}

function buildReportData(report: ShiftReportRow, aiSummary: string) {
  return {
    title: `Shift Closeout Report: ${report.shift_type.toUpperCase()}`,
    subtitle: `Date: ${report.report_date} | Operator: ${report.operator_name}`,
    kpis: [
      { label: 'Uptime', value: `${report.system_uptime_percent}%` },
      { label: 'Alarm Resp. Avg', value: `${report.alarm_response_avg_seconds}s` },
      { label: 'Incident Ack Avg', value: `${report.incident_ack_avg_seconds}s` },
      {
        label: 'Checklist Score',
        value: `${report.completed_checklist_count}/${report.total_checklist_count}`,
      },
    ],
    tableHeaders: ['Metric', 'Value'],
    tableRows: [
      ['Missed Incidents', String(report.missed_incidents_count)],
      ['Executive Summary', aiSummary],
    ],
  };
}

async function renderPdf(report: ShiftReportRow, aiSummary: string) {
  const { pdf } = await import('@react-pdf/renderer');
  const { ReportTemplate } = await import('@/features/analytics/components/ReportTemplate');
  const React = await import('react');

  const doc = React.createElement(ReportTemplate, {
    reportData: buildReportData(report, aiSummary),
  });
  return pdf(doc as unknown as Parameters<typeof pdf>[0]).toBuffer();
}

type RenderedPdf = Awaited<ReturnType<typeof renderPdf>>;

async function uploadPdf(
  supabase: ServiceClient,
  filename: string,
  buffer: RenderedPdf
): Promise<void> {
  const { error: uploadError } = await supabase.storage.from('documents').upload(filename, buffer, {
    contentType: 'application/pdf',
    upsert: true,
  });

  if (uploadError) {
    throw new Error(`Failed to upload PDF: ${uploadError.message}`);
  }
}

/**
 * Generates the PDF report for a committed shift closeout. Idempotent: the PDF
 * object is upserted and the AI summary overwrites the row's summary notes, so
 * both the Inngest event and the Vercel Cron outbox drain can safely re-run it.
 */
export async function runShiftCloseoutReport(reportId: string): Promise<ShiftCloseoutReportResult> {
  const supabase = createServiceRoleClient();
  const start = performance.now();
  let success = true;

  try {
    const report = await fetchShiftReport(supabase, reportId);
    const aiSummary = await generateExecutiveSummary(report, buildRawContext(report));
    const buffer = await renderPdf(report, aiSummary);
    const filename = `shift-reports/${report.department_id}/${report.report_date}_${report.shift_type}_${reportId}.pdf`;

    await uploadPdf(supabase, filename, buffer);
    await supabase
      .from('control_room_shift_reports')
      .update({ summary_notes: aiSummary })
      .eq('id', reportId);

    return { success: true, filename, aiSummary };
  } catch (err) {
    success = false;
    logError(err instanceof Error ? err : new Error(String(err)), {
      context: 'shift_closeout_report_job',
      reportId,
    });
    throw err;
  } finally {
    recordJobExecution('shift-closeout-report', performance.now() - start, success);
  }
}

export const shiftCloseoutReportFn = inngest.createFunction(
  { id: 'shift-closeout-report', triggers: [{ event: shiftCloseoutReportEvent }] },
  async ({ event }) => {
    const reportId = String(event.data.reportId);
    return runShiftCloseoutReport(reportId);
  }
);
