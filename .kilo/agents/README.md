# Kilo Code specialist swarm for Arch-System

This directory defines four **read-only** Kilo Code subagents for the initial Arch Assistant enablement audit:

- `@mcp-integration-architect`
- `@security-iam-auditor`
- `@cms-content-architect`
- `@release-qa-engineer`

## Run the audit

1. Open this branch in the Arch-System workspace:
   `chore/kilo-local-agent-swarm`
2. Use a local Ollama model in Kilo Code for private repository work. Configure the Ollama provider with `http://127.0.0.1:11434/v1` and select an installed model as `ollama/<model-name>`. No API key is needed for local Ollama.
3. Set Kilo's background/small model to the same local provider/model. Leave the subagent model unset so it inherits the primary local model. Log out of Kilo Gateway if you need to ensure requests cannot fall back to cloud inference.
4. Open Kilo Agent Manager and run four independent sessions, each assigned one specialist above, or ask a full-tool-access primary agent to invoke the four named subagents concurrently.
5. Ask the primary agent to consolidate the four reports into one evidence-linked implementation plan. Keep all initial tasks read-only.

## Primary-agent orchestration prompt

> Audit Arch-System to prepare the ChatGPT-to-Arch capability. Invoke the four project subagents concurrently: MCP integration architect, security/IAM auditor, CMS content architect, and release/QA engineer. Give each the scope in its agent definition. They must remain read-only and must not edit files, run shell commands, create commits/branches, touch Supabase data/schema, change Vercel settings, or deploy. Consolidate their findings, remove duplicates, resolve contradictions against source evidence, and produce a prioritised implementation plan with exact file paths, acceptance criteria, test requirements, risks, and owner approval gates. Distinguish verified facts, recommendations, assumptions, and unknowns.

## Privacy and cost

- These agent definitions deny file edits and shell execution.
- Prefer local Ollama for proprietary Arch source. Kilo's hosted free-model tier can route prompts to partner providers; do not send private source, credentials, employee data, or operational data to hosted free endpoints unless the data handling is separately approved.
- Local inference avoids per-token API charges, but performance depends on available RAM/VRAM and the selected model.
- Do not place secrets, API keys, Supabase service-role credentials, or production tokens in prompts or repository files.

## Delivery boundaries

This branch adds agent prompt configuration only. It does not modify Arch runtime behavior, production, main, database schema/data, domains, DNS, environment variables, or Vercel configuration. Any later implementation must use a separate task branch and pull request, pass the repository's verification floor, and receive explicit approval before production changes.
