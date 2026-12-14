# Agent Permissions and Approval Matrix

## Permission tiers

| Tier                                  | Allowed                                                                       | Not allowed without escalation            |
| ------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------- |
| P0 — Observe                          | Read authorized project files, docs, metadata, logs and public sources        | Write, send, publish, mutate              |
| P1 — Prepare                          | Draft plans, code patches, tests, reports and messages in isolated workspace  | Commit externally, alter shared systems   |
| P2 — Branch                           | Commit to a dedicated task branch and create/update a PR                      | Merge, push main, production release      |
| P3 — Controlled non-production change | Modify approved development/test resources within explicit scope              | Production changes or unrelated resources |
| P4 — Sensitive change                 | Prepare migration/auth/RLS/security/infrastructure changes for owner review   | Apply to production or accept risk        |
| P5 — Production authority             | Only the project owner or explicitly delegated human-approved release process | Agent self-authorization is prohibited    |

## Approval gates

Require explicit, action-specific approval for merge, production deployment, production database writes, schema/RLS/auth changes, secret/domain/billing changes, destructive actions, external communications and purchases.

## Universal controls

- Never self-escalate or infer broader authority from a connected tool.
- Read-only scopes are preferred; request write access only for a bounded task.
- Use branch/worktree isolation and preserve user changes.
- Never expose tokens, passwords, private keys or raw secrets.
- Do not copy production data into local fixtures or prompts unless explicitly authorized and appropriately minimized.
- A tool failure is not permission to bypass the control using another connector.
- When access is missing, report the missing permission and continue with safe read-only work where possible.
