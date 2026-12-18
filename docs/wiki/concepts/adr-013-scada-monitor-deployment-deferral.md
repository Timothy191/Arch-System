---
title: 'ADR-013: SCADA Monitor Deployment Deferral'
created: 2026-12-18
updated: 2026-12-18
type: decision
status: accepted
tags: [adr, cloudflare, workers, scada, security, deployment]
sources: [wrangler.toml, workers/scada-monitor.js, workers/README.md]
confidence: high
---

# ADR-013: SCADA Monitor Deployment Deferral

## Status

**Accepted** — December 18, 2026 (Deployment Hold; local-only)

## Context

The `arch-system-scada-monitor` Cloudflare Worker (`workers/scada-monitor.js`, configured in `wrangler.toml`) is a standalone edge telemetry module designed to augment the primary Next.js 16 portal hosted on Vercel (`https://plantcorarch.app`). It passes local validation (`pnpm test:workers` 8/8 tests, `wrangler deploy --dry-run` 43.35 KiB), enforces fail-closed `REQUIRE_SCADA_AUTH="true"` HMAC-SHA256 verification, and defines a SQLite-backed Durable Object (`AgentCoordinator`).

However, repository and Cloudflare account audits confirm:

1. **No integration demand:** Zero active mine-site SCADA producers or portal consumers currently target `arch-system-scada-monitor`.
2. **Legacy cleanup complete:** Unused legacy Cloudflare Workers (`arch-system`, `arch-system1`) were removed from the Cloudflare account so primary hosting remains cleanly consolidated on Vercel (`https://plantcorarch.app`).
3. **Unnecessary live exposure:** Deploying the Worker before a verified producer exists would expose a public `workers_dev = true` endpoint and provision an idle SQLite Durable Object with no operational traffic.

## Decision

Maintain `arch-system-scada-monitor` as a **local-only, deployment-ready** component. Do **not** deploy it to Cloudflare until an approved mine-site SCADA integration requires it.

| Area                | Decision                                             |
| :------------------ | :--------------------------------------------------- |
| Deployment          | Hold (local-only)                                    |
| Local testing       | Approved (`pnpm test:workers`, `wrangler --dry-run`) |
| Authentication      | Keep fail-closed (`REQUIRE_SCADA_AUTH="true"`)       |
| Durable Object      | Do not provision through deployment yet              |
| Public endpoint     | Do not expose                                        |
| Existing production | Preserve unchanged (`https://plantcorarch.app`)      |
| Future deployment   | Conditional on integration readiness                 |

### Agent Guardrail

> Future coding or deployment agents **MUST NOT** deploy `arch-system-scada-monitor` autonomously simply because unit tests or Wrangler dry-runs pass. **Passing automated tests establishes technical readiness, not operational readiness.** Any deployment requires completing all three deployment gates, satisfying every item in the activation checklist below, and obtaining explicit project-owner approval.

## Mandatory Deployment Gates

| Gate                     | Requirement                                                                                             |
| :----------------------- | :------------------------------------------------------------------------------------------------------ |
| **Gate 1 — Integration** | At least one verified mine-site SCADA producer or portal consumer                                       |
| **Gate 2 — Security**    | Authentication, `SCADA_INGEST_SECRET` provisioning, replay protection, rate limiting, and audit logging |
| **Gate 3 — Operations**  | Monitoring, logging, recovery procedures, and explicit project-owner deployment approval                |

## Target Integration Architecture

```mermaid
flowchart LR
  SCADA["Mine-site SCADA / Edge PLC (Future authorized data producer)"] --> INGEST["SCADA Ingestion Layer (Not deployed — Auth, Validation, Heartbeats)"]
  INGEST --> CR["Arch-System Control Room (Equipment status, Site monitoring, Operational visibility)"]
```

## Deployment Activation Checklist

All items below are mandatory before deploying `arch-system-scada-monitor`:

- [ ] Identify and approve an actual mine-site SCADA producer.
- [ ] Establish the edge-to-cloud ingestion architecture.
- [ ] Define heartbeat payloads and validation requirements.
- [ ] Provision `SCADA_INGEST_SECRET` using Cloudflare secret management (`wrangler secret put SCADA_INGEST_SECRET`).
- [ ] Verify secret sharing between the authorized producer and Worker.
- [ ] Verify canonical portal URL references (`plantcorarch.app`, no stale `arch-system.vercel.app`).
- [ ] Verify authentication, replay protection, rate limiting, and audit logging.
- [ ] Re-run worker unit tests (`pnpm test:workers`) and `wrangler deploy --dry-run`.
- [ ] Obtain explicit project-owner deployment approval.
- [ ] Deploy and verify ingestion end-to-end.

## Reassessment Trigger & Consequences

- **Reassessment trigger:** First approved mine-site SCADA integration.
- **Production impact:** None; existing Arch-System deployment on Vercel remains untouched.
- **Positive:** Minimizes exposed infrastructure and attack surface, avoids provisioning an idle SQLite Durable Object, and preserves a tested, deployment-ready Worker.
- **Trade-offs:** Onboarding the first edge SCADA producer requires completing the activation checklist and obtaining explicit deployment approval first.
