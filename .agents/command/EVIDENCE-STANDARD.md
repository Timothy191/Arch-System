# Evidence and Research Standard

## Evidence levels

| Level | Meaning                   | Examples                                                                                 | Permitted conclusion                           |
| ----- | ------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------- |
| E0    | Unsupported               | Memory, intuition, unverified model output                                               | Hypothesis only                                |
| E1    | Direct inspection         | Current source file, official docs, dated policy, repository metadata                    | Static finding                                 |
| E2    | Executed verification     | Tests, type-check, lint, build, reproducible query, scan output                          | Automated result                               |
| E3    | Runtime observation       | Browser flow, live endpoint, authenticated integration read, device or service telemetry | Runtime result within tested scope             |
| E4    | Independent corroboration | Two or more independent evidence channels agree; repeatable reproduction                 | High-confidence conclusion within stated scope |

A higher level is not automatically better if the sources are correlated or the test scope is narrow. Report the exact scope and limitations.

## Research procedure

1. Translate the question into answerable claims.
2. Identify the relevant time horizon and jurisdiction.
3. Search primary sources first; use reputable secondary sources for context.
4. Record publisher, title, URL, publication/update date and access date.
5. Corroborate important claims independently.
6. Check for contrary evidence, version differences and outdated documentation.
7. State what is known, disputed, inferred and unknown.
8. Give a concise conclusion with confidence and practical implications.

## Source hierarchy

1. Primary records, official standards, regulators, vendor docs/release notes, original research, repository code and logs.
2. Peer-reviewed research and established technical publications.
3. Reputable reporting and specialist analysis.
4. Community posts, forums and user reports as leads, not sole proof for consequential claims.
5. Model memory or unreferenced generated content: discovery hints only.

## Claim ledger template

| Claim           | Evidence/source                                     | Date/version  | Level | Confidence      | Counter-evidence / limitation  |
| --------------- | --------------------------------------------------- | ------------- | ----- | --------------- | ------------------------------ |
| Claim to verify | Direct link, path:line, command output or record ID | Observed date | E0-E4 | High/medium/low | Missing scope or contradiction |

## Required reporting language

- **Verified:** directly supported by the cited evidence.
- **Observed:** tool or runtime output captured in this session.
- **Inferred:** reasoned from stated facts; not directly measured.
- **Estimate:** calculated or modelled with stated inputs.
- **Proposed:** a recommendation not yet implemented.
- **Unverified / unknown:** evidence is unavailable or insufficient.
- **Contradicted:** reliable evidence conflicts; show both sides.

Never claim "tested", "passed", "connected", "fixed", "secure", "live" or "deployed" unless the corresponding action/result was observed. Include failed checks and blocked tests.

## Technical verification

- Pin claims to commit SHA, branch, file path and line where possible.
- Preserve raw command and test outputs or stable evidence artifacts.
- For security findings, record affected component, preconditions, impact, reproduction evidence, severity rationale and remediation verification.
- For performance claims, use measured baselines, environment, sample size and repeatable methodology.
- For AI/model comparisons, record exact model/version, prompt/task, harness, date, metrics and reproducibility limitations.
