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

import { createServerSupabaseClient } from '@repo/supabase/server';
import { inngest } from '@repo/utils/inngest';
import { logError } from '@/lib/errors/error-logger';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

export const generateReportFn = inngest.createFunction(
  { id: 'generate-shift-report', triggers: [{ event: 'reports/generate' }] },
  async ({ event }) => {
    const { departmentId, dateFrom, dateTo } = event.data;
    const supabase = await createServerSupabaseClient();
    const start = performance.now();
    let success = true;

    try {
      // Fetch aggregated data for the report
      const { data: dailyLogs } = await supabase
        .from('daily_logs')
        .select('*')
        .eq('department_id', departmentId)
        .gte('log_date', dateFrom)
        .lte('log_date', dateTo);

      const { data: productionLogs } = await supabase
        .from('production_logs')
        .select('*, daily_logs!inner(department_id)')
        .eq('daily_logs.department_id', departmentId)
        .gte('daily_log_date', dateFrom)
        .lte('daily_log_date', dateTo);

      const totalCoal = productionLogs?.reduce((sum, log) => sum + (log.coal_tonnes ?? 0), 0);
      const totalWaste = productionLogs?.reduce((sum, log) => sum + (log.waste_tonnes ?? 0), 0);

      const reportData = {
        department_id: departmentId,
        date_from: dateFrom,
        date_to: dateTo,
        total_shifts: dailyLogs?.length ?? 0,
        total_coal_tonnes: totalCoal,
        total_waste_tonnes: totalWaste,
        generated_at: new Date().toISOString(),
      };

      const { error } = await supabase.from('generated_reports').insert(reportData);

      if (error) throw error;

      return { success: true, report: reportData };
    } catch (err) {
      success = false;
      logError(err, {
        context: 'generate_report_job',
        departmentId,
        dateFrom,
        dateTo,
      });
      throw err;
    } finally {
      recordJobExecution('generate-shift-report', performance.now() - start, success);
    }
  }
);
