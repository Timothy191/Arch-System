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

import { createServiceRoleClient } from '@repo/supabase/service-role';
import { dailyPdfReportEvent, inngest } from '@repo/utils/inngest';
import { logError } from '@/lib/errors/error-logger';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

/**
 * Daily Shift PDF & Summary Report Generation Job
 *
 * Runs automatically 15 minutes after shift closeout window (06:15 and 18:15)
 * to aggregate coal production, waste excavation, fleet hours, and breakdown metrics
 * into permanent operational report archives.
 */
interface DailyPdfReportEventData {
  date?: string;
  shiftType?: 'day' | 'night';
}

export const dailyPdfReportGenerationFn = inngest.createFunction(
  {
    id: 'daily-pdf-report-generation',
    name: 'Automated Daily PDF & Shift Report Generation',
    triggers: [{ cron: '15 6,18 * * *' }, { event: dailyPdfReportEvent }],
  },
  async ({ event, step: _step }) => {
    const serviceRole = createServiceRoleClient();
    const start = performance.now();
    let success = true;

    try {
      const now = new Date();
      const eventData = event?.data as DailyPdfReportEventData | undefined;
      const targetDate = eventData?.date || now.toISOString().split('T')[0]!;
      const hour = now.getHours();
      // If run in morning (around 06:15), it summarizes previous night shift; in evening (18:15), summarizes day shift.
      const shiftType: 'day' | 'night' = eventData?.shiftType || (hour < 12 ? 'night' : 'day');

      // AGENT-TRACE: Fetch active operational departments
      const { data: departments, error: deptError } = await serviceRole
        .from('departments')
        .select('id, name, display_name')
        .is('deleted_at', null);

      if (deptError) throw deptError;

      const generatedReports: Array<{ departmentId: string; reportId: string }> = [];

      for (const dept of departments || []) {
        // Fetch production logs for the shift
        const { data: productionLogs } = await serviceRole
          .from('production_logs')
          .select('coal_tonnes, waste_tonnes, daily_logs!inner(department_id)')
          .eq('daily_logs.department_id', dept.id)
          .eq('daily_log_date', targetDate);

        // Fetch machine hours
        const { data: machineHours } = await serviceRole
          .from('machine_hours')
          .select('hours_worked, machine_id, daily_logs!inner(department_id)')
          .eq('daily_logs.department_id', dept.id)
          .eq('daily_log_date', targetDate);

        // Fetch breakdowns
        const { data: breakdowns } = await serviceRole
          .from('breakdowns')
          .select('id, status, reason, fleet_id')
          .eq('department_id', dept.id)
          .eq('date_in', targetDate);

        const totalCoal = (productionLogs || []).reduce((sum, p) => sum + (p.coal_tonnes ?? 0), 0);
        const totalWaste = (productionLogs || []).reduce(
          (sum, p) => sum + (p.waste_tonnes ?? 0),
          0
        );
        const totalHours = (machineHours || []).reduce(
          (sum, m) =>
            sum +
            ((m as { hours_worked?: number; hours_operated?: number }).hours_worked ??
              (m as { hours_operated?: number }).hours_operated ??
              0),
          0
        );

        const reportSummary = {
          department_id: dept.id,
          report_date: targetDate,
          shift_type: shiftType,
          report_data: {
            date_from: targetDate,
            date_to: targetDate,
            total_shifts: 1,
            total_coal_tonnes: totalCoal,
            total_waste_tonnes: totalWaste,
            total_operating_hours: totalHours,
            breakdown_count: breakdowns?.length ?? 0,
          },
          generated_at: new Date().toISOString(),
        };

        const { data: insertedReport, error: insertError } = await serviceRole
          .from('generated_reports')
          .insert(reportSummary)
          .select('id')
          .single();

        if (insertError) {
          logError(insertError, {
            context: 'daily_pdf_report_insert_failed',
            departmentId: dept.id,
          });
          continue;
        }

        // Record audit trail for report archive
        await serviceRole.from('audit_logs').insert({
          action: 'automated_report_archive',
          table_name: 'generated_reports',
          department_id: dept.id,
          record_id: insertedReport.id,
          new_data: {
            date: targetDate,
            shift_type: shiftType,
            total_coal_tonnes: totalCoal,
            total_waste_tonnes: totalWaste,
            total_operating_hours: totalHours,
            breakdown_count: breakdowns?.length ?? 0,
          },
        });

        generatedReports.push({
          departmentId: dept.id,
          reportId: insertedReport.id,
        });
      }

      return {
        success: true,
        targetDate,
        shiftType,
        reportsGenerated: generatedReports.length,
        reports: generatedReports,
      };
    } catch (err) {
      success = false;
      logError(err, {
        context: 'daily_pdf_report_generation_job',
      });
      throw err;
    } finally {
      recordJobExecution('daily-pdf-report-generation', performance.now() - start, success);
    }
  }
);
