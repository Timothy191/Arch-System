# Session and Task Protocol

## Session start

1. Identify the user's actual requested outcome and relevant prior project decisions.
2. Inspect current branch, worktree, repository state and task-specific source files.
3. Read root `AGENTS.md` and this command charter; load the relevant skill(s).
4. Verify current tool availability, account connection, permissions and target environment.
5. Classify task risk and set the minimum evidence/approval bar.

## Intake record

- Objective and deliverable
- In-scope and out-of-scope systems/files
- Assumptions to test
- Acceptance criteria
- Risk classification
- Required agents and independent checker
- Tool/connector access required
- Approval gates
- Evidence required for completion

## Execution lifecycle

1. Discover: gather repository, runtime and source evidence.
2. Specify: write acceptance criteria and explicit exclusions.
3. Plan: order changes and verification; identify rollback.
4. Delegate: assign independent bounded work with A2A handoffs.
5. Implement: one maker per task, isolated branch/worktree, smallest safe change.
6. Verify: tests, type-check, lint, build, security and runtime checks appropriate to scope.
7. Challenge: independent checker reviews evidence and unresolved risks.
8. Report: actual diff, commands/results, sources, failures, limitations, residual risks and next action.
9. Preserve: update canonical documentation/memory only with durable, verified project facts.

## Always-current information

For information that changes over time—software versions, APIs, security advisories, vulnerabilities, pricing, regulations, product availability, market conditions, news or current service state—check current primary sources. Include the observation date. Do not rely on model memory as the final authority.

## Parallel work

Parallelize only independent tasks with disjoint write scopes. Declare owner, files/systems in scope, expected output, timeout and handoff schema. Shared files, migrations, secrets and production systems require serialization and approval.

## Completion report

Use these headings:

- Outcome and status
- What was actually changed
- Evidence and verification (exact commands/results or source links)
- Failed, skipped and blocked checks
- Security/privacy and operational implications
- Remaining uncertainty and risks
- Approval required / next action

A task can be `DONE`, `PARTIAL`, `BLOCKED` or `NOT STARTED`. Never convert a partial or blocked task into success language.
