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

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { type NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { logError } from '@/lib/errors/error-logger';

/**
 * @swagger
 * /api/plugins/rust-telemetry:
 *   post:
 *     summary: Rust telemetry engine for predictive maintenance
 *     description: Calculates wear index and remaining useful life (RUL) for drilling equipment using either native Rust engine or JavaScript fallback. Requires authentication and rate limiting.
 *     tags:
 *       - Plugins
 *       - Telemetry
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               hours:
 *                 type: number
 *                 default: 150.0
 *                 description: Operating hours
 *               temp:
 *                 type: number
 *                 default: 55.0
 *                 description: Operating temperature in Celsius
 *               rpm:
 *                 type: number
 *                 default: 1000.0
 *                 description: Rotational speed
 *     responses:
 *       200:
 *         description: Telemetry analysis results
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 wearIndex:
 *                   type: number
 *                 probability:
 *                   type: number
 *                   description: Failure probability percentage
 *                 rulHours:
 *                   type: number
 *                   description: Remaining useful life in hours
 *                 status:
 *                   type: string
 *                   enum: [critical, warning, optimal]
 *                 isNative:
 *                   type: boolean
 *                   description: Whether results came from native Rust engine
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *       429:
 *         description: Rate limit exceeded
 */

const execFileAsync = promisify(execFile);

async function handleTelemetryRequest(req: NextRequest): Promise<NextResponse> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      departmentId?: string;
      hours?: number;
      temp?: number;
      rpm?: number;
    };

    let h = typeof body.hours === 'number' ? body.hours : null;
    let t = typeof body.temp === 'number' ? body.temp : null;
    let r = typeof body.rpm === 'number' ? body.rpm : null;

    if (h === null || t === null || r === null) {
      let query = supabase
        .from('machine_telemetry')
        .select('engine_temp, engine_rpm, recorded_at')
        .order('recorded_at', { ascending: false })
        .limit(1);

      if (typeof body.departmentId === 'string' && body.departmentId.length > 0) {
        query = query.eq('department_id', body.departmentId);
      }

      const { data: latestRows, error: telemetryError } = await query;
      if (telemetryError) {
        return NextResponse.json(
          { error: `Failed to query machine telemetry: ${telemetryError.message}` },
          { status: 500 }
        );
      }

      const latest = latestRows?.[0];
      if (!latest) {
        return NextResponse.json(
          { error: 'No live machine telemetry readings available for analysis' },
          { status: 404 }
        );
      }

      t = t ?? Number(latest.engine_temp ?? 55.0);
      r = r ?? Number(latest.engine_rpm ?? 1000.0);
      h = h ?? 150.0;
    }

    // Direct path targeting our compiled native Rust release executable
    const binaryPath = path.join(
      process.cwd(),
      'plugins',
      'rust-telemetry-engine',
      'target',
      'release',
      'rust-telemetry-engine'
    );

    if (fs.existsSync(binaryPath)) {
      const { stdout } = await execFileAsync(binaryPath, [
        '--hours',
        String(h),
        '--temp',
        String(t),
        '--rpm',
        String(r),
      ]);

      const rustResult = JSON.parse(stdout.trim());
      return NextResponse.json({
        ...rustResult,
        isNative: true,
      });
    } else {
      // Clean high-fidelity JavaScript telemetry emulator fallback if binary is compiling
      const base = h * 0.18;
      const thermal = t > 65.0 ? (t - 65.0) * 2.4 : 0.0;
      const kinetic = (r / 1200.0) * 7.5;
      const wear = base + thermal + kinetic;
      const z = (wear - 45.0) / 10.0;
      const prob = (1.0 / (1.0 + Math.exp(-z))) * 100.0;

      // Mirror the Rust engine's wear-rate projection exactly so the JS
      // fallback and native binary never diverge on the same input.
      const wearRate = 1.0 + wear * 0.05;
      const rulHours = Math.max(0.0, (1200.0 - h) / wearRate);
      return NextResponse.json({
        wearIndex: parseFloat(wear.toFixed(2)),
        probability: parseFloat(prob.toFixed(1)),
        rulHours: parseFloat(rulHours.toFixed(1)),
        status: prob > 75.0 ? 'critical' : prob > 35.0 ? 'warning' : 'optimal',
        isNative: false,
      });
    }
  } catch (err: unknown) {
    logError(err, {
      context: 'rust_telemetry_plugin',
    });
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Native Rust pipeline runtime exception',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return withRateLimit(req, () => handleTelemetryRequest(req));
}
