<!-- cspell:ignore Replit Floot -->

# Plugin and Connector Routing Registry

This is a routing policy, not a claim that every external account is authenticated. Plugin installation, tool visibility, OAuth connection, scopes and target-resource access are separate states. Check the actual tool result and permissions before relying on an integration.

## Primary integrations

| Capability                        | Preferred integration                                        | Use                                                                                             |
| --------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Source control, branches, PRs, CI | GitHub                                                       | Repository evidence, branch work, PRs and workflow inspection                                   |
| Local workstation/filesystem      | Remote Desktop Commander                                     | Authorized local inspection, file operations and tests; stay inside allowed directories         |
| Web research and page extraction  | Web search, Firecrawl, Liner/Parallel when available         | Current public evidence, crawling and cross-checking                                            |
| Browser automation                | Browser / Browser Use; TinyFish only if separately connected | Read-only UI checks by default; form submission and external mutations need approval            |
| Database and identity             | Supabase                                                     | Schema, migrations, RLS and query inspection; production writes need approval                   |
| Hosting and deployment            | Vercel; Railway for alternative infrastructure               | Inspect status/logs/config; production deployment requires approval                             |
| Coding workflow                   | Superpowers, OpenAI Developers, Replit, Lovable, Floot       | Skills, agent patterns, prototypes and documentation; never bypass repository governance        |
| Design                            | Figma, Product Design                                        | Design context, prototypes and UI review                                                        |
| Redis                             | Redis development                                            | Data modelling, caching, security and observability                                             |
| Work management                   | Linear, Asana, Atlassian/Jira, Todoist, Trello, monday.com   | Use the user's chosen system; do not create duplicate task systems                              |
| Communication and scheduling      | Gmail, Google Calendar                                       | Read/search and draft; sending, inviting, cancelling or committing externally requires approval |
| Analytics / BI                    | Power-bi, available analytics connectors                     | Query governed datasets and reports; do not fabricate missing data                              |

## Connection status discipline

- Connector, MCP server, and browser availability varies by host runtime (IDE agent, CLI, or web client). Do not assume a connector is active based on another environment's inventory.
- Plugin installation, tool visibility, OAuth connection, scopes, and target-resource access are separate states. Test a specific read-only probe before describing a connector as active.
- Installing or connecting new plugins always requires the project owner's action.

## Selection policy

1. Prefer the system of record already used by the project.
2. Avoid overlapping tools and duplicate monitoring/task systems.
3. Use read-only calls first.
4. Select tools by the task, not by a desire to invoke every connector.
5. Never copy credentials or secrets into agent prompts.
6. Log source, connector, account/workspace, timestamp and action result for consequential operations.
