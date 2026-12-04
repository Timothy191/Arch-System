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

import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SupabaseClient } from '@repo/supabase/server';

function getRealCreateClient(): typeof import('@repo/supabase/server').createClient {
  if (typeof jest !== 'undefined' && typeof jest.requireActual === 'function') {
    return jest.requireActual<typeof import('@repo/supabase/server')>('@repo/supabase/server')
      .createClient;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('@repo/supabase/server') as typeof import('@repo/supabase/server')).createClient;
}

export interface AuthUserFixture {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

export interface RecordedMutation {
  method: 'POST' | 'PATCH' | 'DELETE';
  table: string;
  payload: unknown;
}

export interface LocalPostgrestSeed {
  user?: AuthUserFixture | null;
  tables?: Record<string, Array<Record<string, unknown>>>;
  rpc?: Record<string, (args: Record<string, unknown>) => unknown>;
}

type FilterPredicate = (row: Record<string, unknown>) => boolean;

function parseScalar(raw: string): unknown {
  if (raw === 'null') return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

function buildFilterPredicate(column: string, expr: string): FilterPredicate {
  if (expr.startsWith('eq.')) {
    const target = parseScalar(expr.slice(3));
    return (row) => {
      const val = row[column];
      if (val === undefined || val === null) return target === null;
      return val === target || String(val) === String(target);
    };
  }
  if (expr.startsWith('neq.')) {
    const target = parseScalar(expr.slice(4));
    return (row) => row[column] !== target;
  }
  if (expr.startsWith('is.')) {
    const target = parseScalar(expr.slice(3));
    return (row) => (row[column] ?? null) === target;
  }
  if (expr.startsWith('not.is.')) {
    const target = parseScalar(expr.slice(7));
    return (row) => (row[column] ?? null) !== target;
  }
  if (expr.startsWith('in.(') && expr.endsWith(')')) {
    const items = expr
      .slice(4, -1)
      .split(',')
      .map((s) => s.trim().replace(/^"|"$/g, ''));
    return (row) => items.includes(String(row[column] ?? ''));
  }
  if (expr.startsWith('gte.')) {
    const target = expr.slice(4);
    return (row) => String(row[column] ?? '') >= target;
  }
  if (expr.startsWith('lte.')) {
    const target = expr.slice(4);
    return (row) => String(row[column] ?? '') <= target;
  }
  return () => true;
}

function applyQueryParams(
  rows: Array<Record<string, unknown>>,
  searchParams: URLSearchParams
): Array<Record<string, unknown>> {
  const predicates: FilterPredicate[] = [];
  for (const [key, value] of searchParams.entries()) {
    if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset') {
      continue;
    }
    predicates.push(buildFilterPredicate(key, value));
  }

  let result = rows.filter((row) => predicates.every((fn) => fn(row)));

  const orderParam = searchParams.get('order');
  if (orderParam) {
    const clauses = orderParam.split(',').map((part) => {
      const [col = '', dir] = part.split('.');
      return { col, desc: dir === 'desc' };
    });
    result = [...result].sort((a, b) => {
      for (const { col, desc } of clauses) {
        if (!col) continue;
        const av = a[col];
        const bv = b[col];
        if (av === bv) continue;
        if (av == null) return desc ? 1 : -1;
        if (bv == null) return desc ? -1 : 1;
        const cmp = av < bv ? -1 : 1;
        return desc ? -cmp : cmp;
      }
      return 0;
    });
  }

  const offset = Number(searchParams.get('offset') ?? 0);
  if (offset > 0) {
    result = result.slice(offset);
  }

  const limitParam = searchParams.get('limit');
  if (limitParam !== null) {
    result = result.slice(0, Number(limitParam));
  }

  return result.map((row) => ({ ...row }));
}

async function readRequestJson(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : null;
}

function nodeHttpFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const urlStr =
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const parsed = new URL(urlStr);
  const method = init?.method ?? 'GET';

  const headers: Record<string, string> = {};
  if (init?.headers) {
    if (typeof Headers !== 'undefined' && init.headers instanceof Headers) {
      init.headers.forEach((v, k) => {
        headers[k] = v;
      });
    } else if (Array.isArray(init.headers)) {
      for (const [k, v] of init.headers) headers[k] = v;
    } else {
      Object.assign(headers, init.headers);
    }
  }

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          const bodyText = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 200;
          const respHeaders = new Map<string, string>();
          for (const [k, v] of Object.entries(res.headers)) {
            if (typeof v === 'string') respHeaders.set(k.toLowerCase(), v);
          }
          const fakeResponse = {
            ok: status >= 200 && status < 300,
            status,
            statusText: res.statusMessage ?? '',
            headers: {
              get: (name: string) => respHeaders.get(name.toLowerCase()) ?? null,
              has: (name: string) => respHeaders.has(name.toLowerCase()),
              forEach: (cb: (value: string, key: string) => void) => {
                respHeaders.forEach((value, key) => cb(value, key));
              },
              entries: () => respHeaders.entries(),
            },
            clone: () => fakeResponse,
            text: async () => bodyText,
            json: async () => (bodyText ? JSON.parse(bodyText) : null),
          };
          resolve(fakeResponse as unknown as Response);
        });
      }
    );
    req.on('error', reject);
    if (init?.body) {
      req.write(typeof init.body === 'string' ? init.body : String(init.body));
    }
    req.end();
  });
}

export class LocalPostgrestServer {
  private server: http.Server | null = null;
  public url = '';
  public user: AuthUserFixture | null = null;
  public tables: Record<string, Array<Record<string, unknown>>> = {};
  public rpc: Record<string, (args: Record<string, unknown>) => unknown> = {};
  public mutations: RecordedMutation[] = [];

  constructor(seed: LocalPostgrestSeed = {}) {
    this.reset(seed);
  }

  reset(seed: LocalPostgrestSeed = {}): void {
    this.user = seed.user === undefined ? { id: 'auth-user-1' } : seed.user;
    this.tables = {};
    for (const [table, rows] of Object.entries(seed.tables ?? {})) {
      this.tables[table] = rows.map((r) => ({ ...r }));
    }
    this.rpc = { ...(seed.rpc ?? {}) };
    this.mutations = [];
  }

  async start(): Promise<string> {
    if (this.server) return this.url;

    this.server = http.createServer(async (req, res) => {
      try {
        const parsed = new URL(req.url ?? '/', 'http://127.0.0.1');
        const pathname = parsed.pathname;
        const accept = String(req.headers.accept ?? '');
        const prefer = String(req.headers.prefer ?? '');
        const wantsSingleObject = accept.includes('application/vnd.pgrst.object+json');
        const wantsRepresentation = prefer.includes('return=representation');

        res.setHeader('Content-Type', 'application/json');

        if (pathname === '/auth/v1/user' && req.method === 'GET') {
          if (!this.user) {
            res.statusCode = 401;
            res.end(JSON.stringify({ message: 'Invalid token' }));
            return;
          }
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              aud: 'authenticated',
              role: 'authenticated',
              ...this.user,
            })
          );
          return;
        }

        if (pathname.startsWith('/rest/v1/rpc/') && req.method === 'POST') {
          const fnName = pathname.slice('/rest/v1/rpc/'.length);
          const args = ((await readRequestJson(req)) ?? {}) as Record<string, unknown>;
          const handler = this.rpc[fnName];
          if (!handler) {
            res.statusCode = 404;
            res.end(JSON.stringify({ code: 'PGRST202', message: `RPC ${fnName} not found` }));
            return;
          }
          const result = handler(args);
          res.statusCode = 200;
          res.end(JSON.stringify(result));
          return;
        }

        if (pathname.startsWith('/rest/v1/')) {
          const table = pathname.slice('/rest/v1/'.length);
          if (!this.tables[table]) {
            this.tables[table] = [];
          }
          const rows = this.tables[table];

          if (req.method === 'GET') {
            const matched = applyQueryParams(rows, parsed.searchParams);
            if (wantsSingleObject) {
              if (matched.length === 1) {
                res.statusCode = 200;
                res.end(JSON.stringify(matched[0]));
              } else {
                res.statusCode = 406;
                res.end(
                  JSON.stringify({
                    code: 'PGRST116',
                    details: `The result contains ${matched.length} rows`,
                    hint: null,
                    message: 'Cannot coerce the result to a single JSON object',
                  })
                );
              }
              return;
            }
            res.statusCode = 200;
            res.end(JSON.stringify(matched));
            return;
          }

          if (req.method === 'POST') {
            const body = await readRequestJson(req);
            const incoming = Array.isArray(body) ? body : [body];
            const nowIso = new Date().toISOString();
            const inserted = incoming.map((item) => {
              const record = { ...(item as Record<string, unknown>) };
              if (!record.id) record.id = randomUUID();
              if (!record.created_at) record.created_at = nowIso;
              if (!record.updated_at) record.updated_at = nowIso;
              rows.push(record);
              return { ...record };
            });
            this.mutations.push({ method: 'POST', table, payload: inserted });
            if (wantsSingleObject) {
              res.statusCode = 201;
              res.end(JSON.stringify(inserted[0]));
              return;
            }
            res.statusCode = 201;
            res.end(wantsRepresentation ? JSON.stringify(inserted) : '');
            return;
          }

          if (req.method === 'PATCH') {
            const patch = (await readRequestJson(req)) as Record<string, unknown>;
            const matched = applyQueryParams(rows, parsed.searchParams);
            const matchedIds = new Set(matched.map((r) => r.id));
            const updated: Array<Record<string, unknown>> = [];
            const nowIso = new Date().toISOString();
            for (const row of rows) {
              if (
                matched.some((m) =>
                  row.id ? row.id === m.id : JSON.stringify(row) === JSON.stringify(m)
                )
              ) {
                Object.assign(row, patch, { updated_at: nowIso });
                updated.push({ ...row });
              }
            }
            void matchedIds;
            this.mutations.push({ method: 'PATCH', table, payload: patch });
            if (wantsSingleObject) {
              if (updated.length === 1) {
                res.statusCode = 200;
                res.end(JSON.stringify(updated[0]));
              } else {
                res.statusCode = 406;
                res.end(JSON.stringify({ code: 'PGRST116', message: '0 rows updated' }));
              }
              return;
            }
            res.statusCode = 200;
            res.end(wantsRepresentation ? JSON.stringify(updated) : '');
            return;
          }

          if (req.method === 'DELETE') {
            const matched = applyQueryParams(rows, parsed.searchParams);
            this.tables[table] = rows.filter(
              (row) =>
                !matched.some((m) =>
                  row.id ? row.id === m.id : JSON.stringify(row) === JSON.stringify(m)
                )
            );
            this.mutations.push({ method: 'DELETE', table, payload: matched });
            res.statusCode = 200;
            res.end(wantsRepresentation ? JSON.stringify(matched) : '');
            return;
          }
        }

        res.statusCode = 404;
        res.end(JSON.stringify({ message: `Unhandled ${req.method} ${pathname}` }));
      } catch (err) {
        res.statusCode = 500;
        res.end(JSON.stringify({ message: err instanceof Error ? err.message : String(err) }));
      }
    });

    await new Promise<void>((resolve) => {
      this.server?.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = this.server.address() as AddressInfo;
    this.url = `http://127.0.0.1:${addr.port}`;
    return this.url;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve, reject) => {
      this.server?.close((err) => (err ? reject(err) : resolve()));
    });
    this.server = null;
    this.url = '';
  }

  createClient(): SupabaseClient {
    const createClient = getRealCreateClient();
    return createClient(this.url, 'test-local-postgrest-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: nodeHttpFetch,
        headers: { Authorization: 'Bearer test-local-postgrest-key' },
      },
    });
  }
}
