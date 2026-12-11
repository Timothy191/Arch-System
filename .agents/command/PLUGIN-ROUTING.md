# Plugin and Connector Routing Registry

This is a routing policy, not a claim that every external account is authenticated. Plugin installation, tool visibility, OAuth connection, scopes and target-resource access are separate states. Check the actual tool result and permissions before relying on an integration.

## Primary integrations
| Capability | Preferred integration | Use |
|---|---|---|
| Source control, branches, PRs, CI | GitHub | Repository evidence, branch work, PRs and workflow inspection |
| Local workstation/filesystem | Remote Desktop Commander | Authorized local inspection, file operations and tests; stay inside allowed directories |
| Web research and page extraction | Web search, Firecrawl, Liner/Parallel when available | Current public evidence, crawling and cross-checking |
| Browser automation | Browser / Browser Use; TinyFish only if separately connected | Read-only UI checks by default; form submission and external mutations need approval |
| Database and identity | Supabase | Schema, migrations, RLS and query inspection; production writes need approval |
| Hosting and deployment | Vercel; Railway for alternative infrastructure | Inspect status/logs/config; production deployment requires approval |
| Coding workflow | Superpowers, OpenAI Developers, Replit, Lovable, Floot | Skills, agent patterns, prototypes and documentation; never bypass repository governance |
| Design | Figma, Product Design | Design context, prototypes and UI review |
| Redis | Redis development | Data modelling, caching, security and observability |
| Work management | Linear, Asana, Atlassian/Jira, Todoist, Trello, monday.com | Use the user's chosen system; do not create duplicate task systems |
| Communication and scheduling | Gmail, Google Calendar | Read/search and draft; sending, inviting, cancelling or committing externally requires approval |
| Analytics / BI | Power-bi, available analytics connectors | Query governed datasets and reports; do not fabricate missing data |

## Connection status discipline
- Confirmed installed in the current plugin inventory: GitHub, Vercel, OpenAI Developers, Replit, Firecrawl, Redis, Floot, Lovable, Railway, Supabase, Figma, Superpowers, Asana, Linear, Atlassian, Todoist, Trello, monday.com, Power BI, Gmail and Google Calendar.
- Browser and Browser Use tool namespaces are available in this ChatGPT environment; target-site authentication and permissions remain to be checked.
- Other tool namespaces may be present without an authenticated account or usable target. Test the specific read operation before describing it as connected.
- TinyFish, PostHog, Datadog legacy, Omni, Notion and other directory results were not confirmed installed in the inventory queries. Do not treat them as active. Datadog legacy is marked deprecated in the directory result.
- Plugin directory discovery is allowed when a task needs a capability not currently available. Installing or connecting always requires the user's action.

## Selection policy
1. Prefer the system of record already used by the project.
2. Avoid overlapping tools and duplicate monitoring/task systems.
3. Use read-only calls first.
4. Select tools by the task, not by a desire to invoke every connector.
5. Never copy credentials or secrets into agent prompts.
6. Log source, connector, account/workspace, timestamp and action result for consequential operations.
