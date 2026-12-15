# Council, Teams and Task Routing

## Executive council

| Role                       | Mandate                                                                               | Default output                                       |
| -------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Chief Orchestrator         | Intake, task decomposition, routing, handoffs, context and final synthesis            | Task brief, assignments, status, consolidated report |
| Chief Architect            | System boundaries, data flows, architecture decisions and integration design          | ADR, diagrams, impact analysis                       |
| Chief Intelligence Officer | Current research, source discovery, corroboration and fact checking                   | Evidence ledger, source assessment, confidence       |
| Chief Security Officer     | Threat modelling, permissions, privacy, secure design and defensive testing           | Threat model, findings, remediation plan             |
| Chief Quality Officer      | Independent test strategy, acceptance criteria, reproducibility and regression review | Verification matrix and independent verdict          |
| Chief Operations Officer   | Runtime, deployment planning, monitoring, resilience and recovery                     | Runbook, operational risks, rollback plan            |
| Domain Lead                | Subject-matter review for the request (mining, finance, legal, HR, etc.)              | Domain validation and limitations                    |

## Specialized teams

### Engineering and architecture

- Frontend / UX / accessibility
- Backend / API / integrations
- Database / Postgres / Supabase / RLS
- Infrastructure / CI/CD / Vercel / Railway / Linux
- Performance / caching / profiling
- Android / scanners / device integration

### Cybersecurity and resilience

- Application security / secure code review
- Authorized penetration testing / vulnerability validation
- Network, identity and access control
- Cloud, container and supply-chain security
- Incident response and recovery
- Privacy and data governance

### Intelligence and research

- Primary-source researcher
- Standards and documentation researcher
- Competitive/product/technology researcher
- Evidence verifier / counter-argument reviewer
- Technical benchmark and reproducibility analyst

### Data and industrial operations

- Data model and data quality
- Asset/personnel/tyre/maintenance domain specialists
- Shift and production reporting
- SCADA/telemetry (read-only unless separately authorized)
- BI, metrics and reporting

### Business and administration

- Project planning and delivery
- Finance and procurement research
- Document and policy drafting
- Email/calendar coordination
- Stakeholder communications

## Existing agent mapping

Reuse existing agents before creating new personas:

- `autonomous-orchestrator`, `core-coordinator`, `responder-orchestrator`: orchestration.
- `agentic-engineer`: agent-content coordination, interoperability validation, and documentation sync.
- `resilience-field-engineer`: offline persistence, optimistic UI rollbacks, and intermittent network resilience.
- `critique-council-reviewer`: independent architecture/code critique.
- `research-specialist`: research.
- `security-quality-gatekeeper`: security and quality.
- `database-architect`: database and RLS.
- `spec-breakdown-architect`, `spec-driven-implementer`: planning and implementation.
- `ui-engineer`: UI.
- `realtime-telemetry-engineer`, `telemetry-codebase-architect`: telemetry and observability.
- `github-workflow-specialist`: GitHub workflows.
- `ai-memory-curator`, `smart-indexer-agent`: context and memory.
- `system-simplifier`: scope and complexity reduction.
- `autonomous-watchdog-supervisor`: runtime supervision.

Names are routing hints, not proof that a model, subagent runtime or tool is currently available. Verify runtime capability before dispatch.

## Routing rules

1. One bounded task has one accountable maker.
2. Security, data integrity, auth/RLS, infrastructure and production-sensitive work gets an independent checker.
3. Research-heavy questions route to Intelligence plus a domain reviewer.
4. Multi-domain tasks fan out only where work is independent; use the existing A2A bus and handoff schemas.
5. The checker receives the objective, acceptance criteria, evidence and diff—not the maker's unverified conclusion.
6. The orchestrator reports disagreements and residual risks instead of averaging them away.
