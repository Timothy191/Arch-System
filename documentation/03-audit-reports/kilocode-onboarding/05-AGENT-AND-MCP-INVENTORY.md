# 05 — Agent and MCP Inventory

**Platform:** Arch-System (Plantcor / Arch OS)
**Investigation date:** 2026-12-03
**Classification:** VERIFIED (read-only investigation)

---

## Agent Definitions — `.agents/agents/` (19 agents)

All 19 agents have `agent.md` (YAML frontmatter: name, mode, model, temperature, max_steps, permissions, scope + 9-pillar runbook) and a corresponding registry JSON card in `.agents/a2a/registry/`.

| #   | Agent                          | Mode         | Model   | Max Steps | Edit  | Bash   | Read  | Purpose                                                            | Classification                             |
| --- | ------------------------------ | ------------ | ------- | --------- | ----- | ------ | ----- | ------------------------------------------------------------------ | ------------------------------------------ |
| 1   | agentic-engineer               | orchestrator | inherit | 40        | allow | scoped | allow | Central coordination & integration owner for agent-content modules | Defined, Registered, Callable              |
| 2   | ai-memory-curator              | specialist   | flash   | 30        | allow | scoped | allow | Cross-session memory synthesis & knowledge curation                | Defined, Registered, Callable              |
| 3   | autonomous-orchestrator        | —            | —       | —         | —     | —      | —     | Autonomous orchestration                                           | Defined, Registered                        |
| 4   | autonomous-watchdog-supervisor | —            | —       | —         | —     | —      | —     | Watchdog supervision                                               | Defined, Registered                        |
| 5   | core-coordinator               | —            | —       | —         | —     | —      | —     | Core coordination                                                  | Defined, Registered                        |
| 6   | critique-council-reviewer      | reviewer     | pro     | 50        | deny  | deny   | allow | Independent isolated reviewer (feasibility, RLS InitPlan)          | Defined, Registered, Callable              |
| 7   | database-architect             | subagent     | pro     | 10        | allow | scoped | allow | PostgreSQL schemas, migrations, RLS InitPlan                       | Defined, Registered, Callable              |
| 8   | github-workflow-specialist     | specialist   | flash   | 40        | allow | allow  | allow | GitHub PR automation, CI/CD via gh CLI                             | Defined, Registered, Callable              |
| 9   | realtime-telemetry-engineer    | subagent     | flash   | 10        | allow | scoped | allow | Supabase Realtime CDC, WS reconnect                                | Defined, Registered, Callable              |
| 10  | research-specialist            | subagent     | pro     | 12        | allow | deny   | allow | Frontier research & benchmarking                                   | Defined, Registered, Callable              |
| 11  | resilience-field-engineer      | subagent     | flash   | 10        | allow | deny   | allow | Offline persistence, optimistic UI                                 | Defined, Registered, Callable              |
| 12  | responder-orchestrator         | orchestrator | pro     | 100       | allow | allow  | allow | T0 master orchestrator; decomposes goals, delegates via A2A        | Defined, Registered, Callable, Operational |
| 13  | security-quality-gatekeeper    | subagent     | pro     | 12        | deny  | scoped | allow | Boundary/TS/Biome/SQL-injection audit                              | Defined, Registered, Callable              |
| 14  | smart-indexer-agent            | indexer      | flash   | 30        | allow | scoped | allow | Memory/codebase indexing & auto-recall                             | Defined, Registered, Callable              |
| 15  | spec-breakdown-architect       | subagent     | pro     | 10        | allow | scoped | allow | EARS specs & quality scores                                        | Defined, Registered, Callable              |
| 16  | spec-driven-implementer        | subagent     | pro     | 12        | allow | allow  | allow | Implement single EARS spec                                         | Defined, Registered, Callable              |
| 17  | system-simplifier              | subagent     | pro     | 10        | allow | scoped | allow | Dead code, bundle, dependency pruning                              | Defined, Registered, Callable              |
| 18  | telemetry-codebase-architect   | subagent     | flash   | 10        | allow | scoped | allow | Topology maps, contract drift audit                                | Defined, Registered, Callable              |
| 19  | ui-engineer                    | subagent     | flash   | 10        | allow | deny   | allow | React 19 components, OKLCH tokens                                  | Defined, Registered, Callable              |

**Classification summary:** All 19 agents are **Defined** (agent.md exists), **Registered** (registry JSON exists), and **Callable** (A2A handoff schema + intercom bus). Only **responder-orchestrator** shows evidence of being **Operational** (event-log dispatches to agents). Per-agent dedicated test harness evidence is **not** present — package-level tests exist in `packages/agents/` and `packages/intelligence/` but no per-agent test coverage is confirmed. Confidence: High for Defined/Registered/Callable; Medium for Operational/Tested.

---

## A2A Infrastructure — `.agents/a2a/`

| Component           | Path                                    | Purpose                                                                                      | Confidence |
| ------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------- | ---------- |
| SPEC.md             | `.agents/a2a/SPEC.md`                   | A2A-v1.0 protocol; 9 Core Agent Setup Pillars; Maker-Checker + Fan-Out/Fan-In topologies     | VERIFIED   |
| Event bus           | `.agents/a2a/bus/event-log.jsonl`       | Append-only JSONL (eventId, timestamp, eventType, sender, recipient, taskId, payloadSummary) | VERIFIED   |
| Hook events         | `.agents/a2a/bus/hook-events.jsonl`     | Hook event logging                                                                           | VERIFIED   |
| Council transcripts | `.agents/a2a/bus/council-transcripts/`  | 5 transcripts                                                                                | VERIFIED   |
| Registry            | `.agents/a2a/registry/`                 | 19 JSON agent cards mirroring agent.md                                                       | VERIFIED   |
| Schemas             | `.agents/a2a/schemas/`                  | 4 schemas: code-generation-result, review-verdict, status-heartbeat, task-handoff            | VERIFIED   |
| Whiteboard          | `.agents/a2a/whiteboard/canvas.md`      | Active swarm tasks                                                                           | VERIFIED   |
| Claims              | `.agents/a2a/whiteboard/claims.json`    | Active file claims (currently empty)                                                         | VERIFIED   |
| Intercom            | `.agents/a2a/whiteboard/intercom.jsonl` | Cross-agent messages                                                                         | VERIFIED   |

---

## Agent Rules — `.agents/rules/` (53 rules)

Key rules: `accessibility-wcag.md`, `agent-accuracy-enforcement.md`, `agent-intercom-coordination.md`, `anti-mock-facade-invariants.md`, `api-guidelines.md`, `automated-versioning.md`, `autonomous-browser-devtools-loop.md`, `autonomous-ci-gatekeeper.md`, `clean-code-and-refactoring.md`, `client-side-data-fetching.md`, `code-intelligence-substrate.md`, `context-lifecycle-and-compaction.md`, `css-in-js.md`, `css-modern-features.md`, `database-migrations.md`, `data-fetching-patterns.md`, `debugging.md`, `event-loop-child-process-safety.md`, `evidence-based-verification-and-security.md`, `execution-guardrails.md`, `image-optimization.md`, `internationalization.md`, `isr-cache-components.md`, `json-formatting-rules.md`, `lexical-and-naming-governance.md`, `local-dev-ops.md`, `mandatory-ai-engineering-governance.md`, `monorepo-fullstack-architecture.md`, `nextjs-16-caching.md`, `nextjs-comprehensive-rules.md`, `nextjs-use-client.md`, `next-ssr-hydration.md`, `next-turbopack.md`, `permanent-engineering-rules.md`, `postgres-rls-performance.md`, `propagated-task-completion.md`, `react-19-patterns.md`, `react-components.md`, `real-world-adaptive-execution.md`, `real-world-engineering.md`, `redis-capabilities.md`, `rendering-environments-and-rsc.md`, `revalidation.md`, `structured-thinking-mandate.md`, `tailwind-utility-composition.md`, `testing-rules.md`, `todo-completion-and-detailed-reporting.md`.

---

## Skills — `.agents/skills/` (15 skills)

`agent-accuracy-enforcement`, `agentic-engineer`, `agent-intercom-coordination`, `agents-md`, `audit-federation`, `code-intelligence`, `context-engineering`, `deep-audit`, `deploy-federation`, `industrial-rca`, `permanent-engineering-rules`, `structured-thinking`, `testing-rules`, `todo-completion`, `workspace-onboard`.

---

## Hooks — `.agents/hooks/`

Registered in `hooks.json`: PreInvocation (`pre-invocation-inject.sh`), PostToolUse (`post-tool-tracer.sh`), Stop (`worktree-guard.sh`). Additional: `post-task-token-track.cjs`, `pre-task-budget-check.cjs`.

---

## Memory Base — `.agents/memory_base/`

Files: `context-budget.json`, `index.json`, `index-snapshot.json`, `README.md`, `schema.json`, `task-meta.json`, `token-usage.json`, `workflow-log.json`, `retrospectives/`, `retrospectives-archived/`. `index.json`: 2 compaction entries. README catalogs 9 retrospectives (err-*).

---

## MCP Servers — `.mcp.json` (14 servers)

| #   | Server             | Type   | Command / URL                                                   | Purpose                                                  | Auth                           |
| --- | ------------------ | ------ | --------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------ |
| 1   | codemap            | stdio  | `/home/tim/.local/bin/codemap mcp --root .`                     | Codebase structural intelligence (AST, symbols, imports) | none                           |
| 2   | skills-mcp         | stdio  | `node ../skills-mcp/dist/index.js`                              | Skill registry & ephemeral injection                     | none                           |
| 3   | memory-gateway-mcp | stdio  | `node ../memory-gateway-mcp/dist/index.js`                      | Federated memory gateway                                 | none                           |
| 4   | slim-tooling-mcp   | stdio  | `node ../slim-tooling-mcp/dist/index.js`                        | Token-saving tooling & codemods                          | none                           |
| 5   | context7           | stdio  | `npx -y @upstash/context7-mcp`                                  | Documentation & code examples                            | none                           |
| 6   | chrome-devtools    | stdio  | `npx chrome-devtools-mcp@1.12.0`                                | Browser inspection & automation                          | none                           |
| 7   | agent-lsp          | stdio  | `agent-lsp --merge-config .agents/lsp-config.json`              | Multi-language LSP bridge                                | none                           |
| 8   | next-devtools      | stdio  | `npx -y next-devtools-mcp@latest`                               | Next.js runtime errors, routes, logs                     | none                           |
| 9   | fallow             | stdio  | `fallow-mcp`                                                    | Dead code, complexity, duplication                       | none                           |
| 10  | frontend-checklist | remote | `https://mcp.frontendchecklist.io`                              | Frontend best-practice rules                             | none                           |
| 11  | supabase           | remote | `https://mcp.supabase.com/mcp?project_ref=mrwhtxbhrzyttlsyuofc` | DB/RLS/schema/Edge Functions                             | Bearer `${SUPABASE_MCP_TOKEN}` |
| 12  | vibemon            | remote | `https://vibemon.dev/api/mcp`                                   | Session pulse, TODOs, handoffs                           | Bearer `${VIBEMON_API_KEY}`    |
| 13  | vercel             | remote | `https://mcp.vercel.com`                                        | Deployments, logs, status                                | Bearer `${VERCEL_TOKEN}`       |
| 14  | sentry             | remote | `https://mcp.sentry.dev/mcp`                                    | Stack traces, issue triage                               | Bearer `${SENTRY_AUTH_TOKEN}`  |

**MCP onboarding status:** 100% PASS — all 14 servers registered across all 8 agent client configs (Antigravity, Standard, Claude Code, OpenCode, Cursor, VS Code, Arch-System local `.agents/mcp_config.json`, Arch-System root `.mcp.json`).

---

## Agent-Related Packages

| Package                  | Purpose                                                                                                                                                                                                                                                    | Tests              | Confidence |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------- |
| `packages/agents/`       | quality-gate, parallel-deployment, fleet-runner, harness-engine, reflection-engine, autonomous-coordinator, token-budget, sdk, specialists, prompt-envelope, memory, langfuse, swarm                                                                       | jest tests present | VERIFIED   |
| `packages/intelligence/` | arch-intelligence-naming, engines (operations-copilot, predictive-maintenance, production-forecast, shift-intelligence, telemetry-anomaly), quality (agent-verifier, gate-registry, regression-engine, release-certifier, scoring-engine, secret-redactor) | jest tests present | VERIFIED   |

---

## Confidence Summary

| Finding                                | Confidence                           |
| -------------------------------------- | ------------------------------------ |
| 19 agent definitions                   | VERIFIED                             |
| A2A bus/registry/schemas/whiteboard    | VERIFIED                             |
| 53 rule files                          | VERIFIED                             |
| 15 skills                              | VERIFIED                             |
| 14 MCP servers, 100% onboarding PASS   | VERIFIED                             |
| Package-level agent/intelligence tests | VERIFIED                             |
| Per-agent dedicated test coverage      | NOT FOUND (Medium)                   |
| Operational agent status               | responder-orchestrator only (Medium) |

---

## Recommendations

1. **Per-agent test coverage** — add dedicated test harnesses for agent definitions to move from "Callable" to "Tested and verified."
2. **Operationalize more agents** — currently only responder-orchestrator shows event-log dispatch evidence; expand operational confirmation across agents.
3. **MCP version pinning** — several stdio servers use `npx -y …@latest` (context7, chrome-devtools, next-devtools); pin versions for supply-chain stability.
