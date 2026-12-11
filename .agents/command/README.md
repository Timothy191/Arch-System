# Arch-System Agent Command

This directory defines the cross-project operating model for research, engineering, cybersecurity, administration and operational support. It extends the existing `.agents/`, A2A bus, specialist definitions, skills and CI gates; it does not create a competing runtime.

## Read order
1. `CHARTER.md` — authority and non-negotiable rules.
2. `AGENT-ROLES.md` — council, teams and routing.
3. `EVIDENCE-STANDARD.md` — research, claims and verification.
4. `PERMISSIONS.md` — capability tiers and approval gates.
5. `PLUGIN-ROUTING.md` — connected tool routing and connector boundaries.
6. `SESSION-PROTOCOL.md` — lifecycle, handoffs, memory and reporting.

## Existing infrastructure to reuse
- Agent definitions: `.agents/agents/`
- A2A registry and schemas: `.agents/a2a/`
- Reusable skills: `.agents/skills/`
- Always-on rules: `.agents/rules/`
- Hooks: `.agents/hooks/`
- Agent verification: `pnpm agent:verify`
- Repository authority: root `AGENTS.md`

## Status and scope
Created as a documentation/governance layer on a dedicated branch. It does not install software, grant new credentials, provision cloud services, alter databases, or deploy anything. Tool availability and external account authorization must be checked at runtime.
