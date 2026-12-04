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

import { getAuthenticatedEmployee } from '@repo/supabase';
import { NextResponse } from 'next/server';
import { createSwaggerSpec } from 'next-swagger-doc';

/**
 * @swagger
 * /api/doc:
 *   get:
 *     summary: OpenAPI specification
 *     description: Returns the OpenAPI 3.0 specification for all API routes. Requires authentication with admin or engineering role.
 *     tags:
 *       - Documentation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: OpenAPI specification in JSON format
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *       401:
 *         description: Unauthorized - user not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *       403:
 *         description: Forbidden - user lacks required role
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 */

// AGENT-TRACE: API documentation endpoint for OpenAPI spec generation
// This route automatically generates OpenAPI specification from JSDoc annotations in API routes
// Only accessible to authenticated users with admin or engineering roles via Supabase auth

async function assertAuthorizedUser() {
  const principal = await getAuthenticatedEmployee();
  if (!principal) return { error: 'Unauthorized', status: 401 } as const;
  if (!principal.employee) return { error: 'Forbidden', status: 403 } as const;

  // Allow admin and engineering roles to access API docs
  const allowedRoles = new Set(['admin', 'engineering']);
  if (!allowedRoles.has(principal.employee.role)) {
    return { error: 'Forbidden', status: 403 } as const;
  }

  return principal;
}

export async function GET() {
  // Check authorization
  const auth = await assertAuthorizedUser();
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const spec = createSwaggerSpec({
    definition: {
      openapi: '3.0.0',
      info: {
        title: 'Arch-Systems Portal API',
        version: '1.0.0',
        description:
          'API for industrial operations portal - control room, drilling, engineering, and production management',
      },
      servers: [
        {
          url: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
          description: 'Development server',
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
            description: 'Supabase JWT authentication token',
          },
        },
      },
      security: [
        {
          bearerAuth: [],
        },
      ],
    },
    apiFolder: 'app/api',
  });

  return NextResponse.json(spec, {
    headers: {
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  });
}
