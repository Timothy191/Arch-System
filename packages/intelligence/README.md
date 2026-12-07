# @repo/intelligence

<!-- cspell:words EWMA flatline -->

Arch Intelligence — deterministic mining-operations intelligence engines plus the
canonical quality core used by release certification.

## Engines

| Engine                 | Module                   | Purpose                                                           |
| :--------------------- | :----------------------- | :---------------------------------------------------------------- |
| Telemetry anomaly      | `telemetry-anomaly`      | Modified Z-Score + EWMA + flatline detection over SCADA readings  |
| Predictive maintenance | `predictive-maintenance` | Breakdown/SMU/anomaly risk ranking with FMEA RPN scoring          |
| Production forecast    | `production-forecast`    | Capacity-adjusted damped Holt forecast with 95% bounds            |
| Shift intelligence     | `shift-handover`         | Deterministic handover brief with optional LLM enhancer           |
| Operations copilot     | `operations-copilot`     | Grounded Q&A with citation enforcement and deterministic fallback |

## Quality core (`@repo/intelligence/quality`)

- `scoring-engine` — 8-category weighted score (20/20/15/15/10/10/5/5), confidence,
  coverage, security risk, and release-blocking decision.
- `regression-engine` — new vs pre-existing regression classification against a
  baseline run.
- `secret-redactor` — labeled, idempotent credential redaction for logs and evidence.
- `release-certifier` — canonical JSON serialization, SHA-256 evidence digests, and
  the 10-requirement release certification evaluation.

The CLI orchestrator (`tools/scripts/quality-orchestrator.mjs`) delegates to these
modules; `src/quality/parity.test.ts` runs both implementations in a subprocess and
fails if they drift on weights, digests, scores, redaction, or regression output.

## Commands

```bash
pnpm --filter @repo/intelligence test
pnpm --filter @repo/intelligence type-check
node --test tools/scripts/quality-orchestrator.test.mjs
```

See `docs/quality-intelligence/quality-gates.md` for the gate catalog and evidence
workflow.
