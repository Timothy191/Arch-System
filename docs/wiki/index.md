# Wiki Index

> Content catalog for the Arch-Systems (Plantcor / Arch OS) company knowledge base.
> Read this first to find relevant pages for any query.
> Last updated: 2026-12-18 | Total pages: 89 (19 concepts + 9 entities + 9 comparisons + 11 ADRs + 6 queries + 5 operational + 4 gittree + 2 reports + 1 schema)
> Current project version: v1.6.2 (Industrial Command & Turborepo 2.x) | Next.js 16.4.6 | React 19.2.7 | Node.js >=24 | Supabase PostgreSQL 17 | Light Theme + Metallic Gold (`#d4af37`) | 172+ Migrations

## Quick Reference

| I need to...                  | Go to                                                 |
| ----------------------------- | ----------------------------------------------------- |
| Understand project history    | [[gittree/README\|Git Tree & Branches]]               |
| View project structure        | [[arch-systems]]                                      |
| Understand system & stack     | [[project-overview]]                                  |
| Start developing              | [[turborepo-monorepo]] → [[supabase-local-dev]]       |
| Build a department feature    | [[department-features]] → [[portal-app-architecture]] |
| Add UI components             | [[design-system]]                                     |
| Work with database            | [[database-schema]] → [[rls-policy]]                  |
| Implement auth                | [[auth-middleware]]                                   |
| Set up external tools         | [[external-tools]]                                    |
| Monitor/debug                 | [[monitoring-error-tracking]]                         |
| Run tests/eval                | [[deepeval-integration]]                              |
| Debug issues                  | [[how-to-debug-issues]]                               |
| Deploy code                   | [[how-to-deploy-production]]                          |
| Set up production server      | [[on-premises-deployment]]                            |
| Understand observability      | [[monitoring-error-tracking]]                         |
| Improve test coverage         | [[testing-qa-strategy]]                               |
| Scale the database            | [[database-optimization]]                             |
| Add mobile/PWA support        | [[mobile-pwa]]                                        |
| Build analytics & reports     | [[analytics-reporting]]                               |
| Understand data visualization | [[gittree/visual-graphs-reporting]]                   |
| Learn code graph analysis     | [[gittree/conceptual-code-graphs]]                    |
| Study graph algorithms        | [[gittree/graph-data-structures]]                     |
| See why we chose X            | [[monorepo-tools\|Comparisons]] section below         |

---

## Entities (9)

- [[arch-systems|Arch-Systems (Plantcor)]] — Multi-departmental mining operations portal built as a Turborepo monorepo
- [[drilling-department|Drilling Department]] — Drill rig operations & bit depth telemetry
- [[production-department|Production Department]] — Coal yield, tonnage & extraction tracking
- [[access-control-department|Access Control Department]] — Site access, badging & security
- [[engineering-department|Engineering Department]] — Equipment specs, maintenance & CAD
- [[engineering-breakdown-tire-assessment|Engineering / Breakdown / Tyre Management — Operational Assessment]] — Source-verified operational audit of Engineering, Breakdowns, and Tyre Management
- [[control-room-department|Control Room Department]] — SCADA systems, shift sheets & real-time monitoring
- [[plant-processing-department|Plant & Processing Department]] — DMS wash plant hourly input sheets, circuit delays & yield rollups
- [[plant-inventory-department|Plant Inventory Department]] — Wash plant dense medium, reagents & wear spares stock control

## Concepts (19 + 11 ADRs + 5 Operational + 4 Git Tree)

### Architecture & Setup

- [[project-overview|Project Overview & Tech Stack]] — Authoritative entry point for system architecture, the technology stack, design decisions, and development workflow
- [[overview|System Overview Architecture]] — Interactive React Flow architecture topology and telemetry views
- [[turborepo-monorepo|Turborepo Monorepo Structure]] — Workspace layout, target configuration defaults, and build commands
- [[supabase-local-dev|Supabase Local Development]] — Local DB, auth, and storage setup with remote sync
- [[portal-app-architecture|Portal App Architecture]] — Next.js 16 App Router, RSC, server actions, and feature organization

#### Architecture Decision Records (ADRs)

- [[adr-001-nextjs-app-router|ADR-001]] — Next.js 16 App Router adoption
- [[adr-002-supabase-backend|ADR-002]] — Supabase as backend platform
- [[adr-003-turborepo-monorepo|ADR-003 (Superseded)]] — Turborepo for monorepo management
- [[adr-004-tailwind-design-system|ADR-004]] — Tailwind CSS with design tokens
- [[adr-005-zustand-state-management|ADR-005]] — Zustand for client state
- [[adr-006-multi-provider-ai|ADR-006 (Superseded)]] — Multi-provider AI with failover
- [[adr-007-react-19-adoption|ADR-007]] — React 19 adoption strategy
- [[adr-008-turborepo-monorepo|ADR-008]] — Turborepo for Monorepo Management (supersedes ADR-003)
- [[adr-011-turborepo-monorepo|ADR-011]] — Turborepo 2.x Task Pipeline Standardization
- [[adr-012-asynchronous-processing-topology|ADR-012]] — Asynchronous Processing Topology
- [[adr-013-scada-monitor-deployment-deferral|ADR-013]] — SCADA Monitor Deployment Deferral (hold deployment; local-only until mine-site SCADA integration)

#### Operational Guides

- [[troubleshooting|Troubleshooting Guide]] — Common issues and fixes
- [[deployment|Deployment Runbook]] — Production deployment procedures
- [[on-premises-deployment|On-Premises Deployment & Cockpit]] — Linux server provisioning, Cockpit setup, offline deployment
- [[onboarding|Team Onboarding]] — New developer setup guide
- [[incident-response|Incident Response Playbook]] — Production incident handling

### Database & Security

- [[database-schema|Database Schema]] — Full PostgreSQL schema (185 migrations) with RLS policies, tables, and views
- [[rls-policy|RLS Policy Standards]] — Row Level Security requirements and auth helpers
- [[auth-middleware|Auth and Middleware]] — Supabase auth flow, middleware, role-based access, cross-department permissions
- [[database-optimization|Database Optimization & Scaling]] — Partitioning, PgBouncer, read replicas, materialized views

### Features

- [[department-features|Department Features]] — Control room, engineering, drilling, production, plant processing, plant inventory, access control, availability & utilization, system overview, and database capabilities
- [[external-tools|External Tools Integration]] — Flowise, Univer embedding, Inngest background jobs, Novu notifications, health checks
- [[monitoring-error-tracking|Monitoring and Error Tracking]] — Native Observability & CI Console (`/admin/observability`), OpenTelemetry Collector, Prometheus/Grafana, Woodpecker CI, VibeMon `v32`, Sentry, and Supabase Realtime CDC
- [[analytics-reporting|Advanced Analytics & Reporting]] — Executive KPI dashboard, `@repo/intelligence` engines, PDF/Excel export, trend analysis, ML predictive maintenance

### Quality & Design

- [[design-system|Portal Design System]] — Light-only macOS Sonoma OKLCH design tokens, canonical Metallic Gold (`--accent-gold` / `#d4af37`), Style Dictionary pipeline, and shared `@repo/ui` components
- [[deepeval-integration|DeepEval Integration]] — LLM evaluation framework for AI service quality and code convention compliance
- [[testing-qa-strategy|Testing & QA Strategy]] — 28-gate `pnpm agent:verify`, Autonomous CI Gatekeeper (`pnpm ci:gatekeeper`), unit coverage, Playwright E2E, and security auditing
- [[mobile-pwa|Mobile Responsiveness & PWA]] — Offline IndexedDB queue (`useOfflineQueue`), touch-optimized forms, PWA install

### Git Tree & Project History

- [[gittree/README|Git Tree History]] — Complete git graph from project start to Phase 5.2, all branches and milestones
- [[gittree/visual-graphs-reporting|Visual Graphs for Reporting]] — Data visualization for metrics, dashboards, and analytics
- [[gittree/conceptual-code-graphs|Conceptual Code Graphs]] — ASTs, CFGs, CPGs for static analysis and security scanning
- [[gittree/graph-data-structures|Graph Data Structures]] — Algorithms (BFS, DFS, Dijkstra), adjacency representations

## Comparisons (9)

- [[testing-frameworks|Testing Framework Comparison]] — Jest vs Vitest vs Node.js Test Runner for React 19
- [[state-management|State Management Comparison]] — Zustand vs Redux Toolkit vs React Context for RSC architecture
- [[rich-text-editors|Rich Text Editor Comparison]] — Novel vs Tiptap vs Slate.js vs Lexical
- [[monorepo-tools|Monorepo Tool Comparison]] — Turborepo vs Nx vs pnpm workspaces
- [[database-backend|Database/Backend Comparison]] — Supabase vs Firebase vs self-hosted PostgreSQL
- [[map-libraries|Map/GIS Library Comparison]] — react-map-gl + MapLibre vs Google Maps vs Leaflet
- [[styling-approaches|Styling Approach Comparison]] — Tailwind CSS vs CSS-in-JS vs CSS Modules
- [[react-patterns|React Rendering Pattern Comparison]] — App Router (RSC) vs Pages Router vs SPA
- [[animation-libraries|Animation Library Comparison]] — Framer Motion vs React Spring vs GSAP vs CSS-only

## Reports (2)

Comprehensive project analysis and visual dashboards:

- [[project-comprehensive-report|Project Comprehensive Report]] — Full system analysis with architecture diagrams, performance metrics, and 5 recommended next steps
- [[project-report-visual|Visual HTML Report]] — Interactive dashboard with charts, graphs, and real-time metrics visualization

## Queries (6)

Curated answers to common questions:

- [[how-to-add-department|Q: How do I add a new department?]] — Step-by-step department creation
- [[how-does-auth-work|Q: How does authentication work?]] — Auth flow, RLS, and security
- [[how-to-fetch-data|Q: How should I fetch data?]] — Server Components, Actions, real-time
- [[why-query-returns-empty|Q: Why is my query returning empty?]] — Database/RLS debugging
- [[how-to-deploy-production|Q: How do I deploy to production?]] — Deployment checklist
- [[how-to-debug-issues|Q: How do I debug issues?]] — General debugging guide
