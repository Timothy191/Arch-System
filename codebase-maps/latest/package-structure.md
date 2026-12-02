# 📁 Package Structure & Module Map

**Generated:** 12/2/2026, 2:01:28 PM UTC  
**Standard**: Clean Workspace Modularization + Strict Directional Layering

---

## 📂 Visual Monorepo Structure & Package Hierarchy

```mermaid
flowchart TD
    ROOT["Fork / Federated Workspace Root"]
    
    subgraph AppLayer ["apps/ (Applications)"]
        PORTAL["portal (Next.js 16 App Router · mining operations)"]
    end

    subgraph FeatureLayer ["libs/features/ (Domain Feature Libraries)"]
        AUTH_LIB["@repo/auth (ui · data-access · utils)"]
        DEPTS_LIB["@repo/departments (ui · data-access)"]
        HUB_LIB["@repo/hub (ui)"]
    end

    subgraph SharedLayer ["libs/shared/ (Shared Feature Primitives)"]
        SHARED_DA["@repo/shared/data-access"]
        SHARED_HOOKS["@repo/shared/hooks"]
        SHARED_UTILS["@repo/shared/utils"]
    end

    subgraph PackageLayer ["packages/ (Core Infrastructure)"]
        P_UI["@repo/ui (GlassCard · Radix primitives)"]
        P_THEME["@repo/theme (OKLCH tokens · Tailwind preset)"]
        P_CONTRACT["@repo/contract (Canonical Zod Schemas)"]
        P_SUPABASE["@repo/supabase (SSR client · Kysely factory)"]
        P_DATABASE["@repo/database (PostgreSQL 17 migrations)"]
        P_REDIS["@repo/redis (L1/L2 cache · session · streams)"]
        P_ERRORS["@repo/errors (AppError hierarchy)"]
        P_LOGGER["@repo/logger (Structured Pino/Winston)"]
        P_RATELIMIT["@repo/rate-limiter (Token bucket)"]
        P_AGENTS["@repo/agents (Specialist swarms · Langfuse)"]
        P_INTEL["@repo/intelligence (Anomaly · FMEA · Copilot)"]
        P_CODE_INTEL["@repo/code-intelligence (Tree-sitter substrate)"]
    end

    ROOT --> PORTAL
    PORTAL --> FeatureLayer
    FeatureLayer --> SharedLayer
    FeatureLayer --> PackageLayer
```

---

## 📂 Detailed Directory Responsibilities

- **`apps/portal/`**: Unified Next.js 16 App Router application. Contains route groups, `proxy.ts`, Server Actions, and `lib/server-cache.ts`.
- **`packages/`**: Reusable shared infrastructure libraries:
  - `@repo/ui`: Pure presentational React 19 components (GlassCard, Button, Tabs, Badge). Storybook-tested.
  - `@repo/theme`: Single Source of Truth for OKLCH color primitives and Tailwind configuration preset.
  - `@repo/contract`: Canonical Zod schemas defining all database tables, API mutations, and input validation.
  - `@repo/supabase`: SSR/Browser/Kysely Supabase client factories and auth helpers.
  - `@repo/database`: Numbered SQL migrations (`migrations/*.sql`), RLS policies, and migration linters.
  - `@repo/redis`: Capability-only façade for L1/L2 caching, session management, locks, and streams.
  - `@repo/errors`: Canonical `AppError` domain error class hierarchy.
  - `@repo/logger`: Structured telemetry and log formatting.
  - `@repo/rate-limiter`: Token bucket and sliding window rate limiting.
  - `@repo/agents`: Multi-agent orchestration, LLM Critique Council, and Langfuse tracing.
  - `@repo/intelligence`: Operational mining intelligence engines (telemetry anomaly detection, FMEA, handover synthesis).
  - `@repo/code-intelligence`: Tree-sitter symbol search, context assembly, and refactoring safety substrate.
  - `@repo/eval`: Python/DeepEval evaluation suite for AI service quality and code generation compliance.
  - `@repo/utils`: Third-party integration helpers (Inngest, Novu, Excel exports).
  - `@repo/typescript-config`: Shared strict TypeScript compiler baselines.
- **`libs/features/`**: Domain-specific business logic divided into workspace subpackages:
  - `@repo/auth/{ui,data-access,utils}`: Authentication forms, session guards, and credential handlers.
  - `@repo/departments/{ui,data-access}`: Mining operational departments (drilling, production, control room, engineering, access control).
  - `@repo/hub/ui`: Central Command Hub carousel, live department grid, and KPI strip.
- **`libs/shared/`**: Cross-feature shared utilities, custom hooks, and data-access adapters.
- **`tools/`**: Build-time verification scripts, policy compiler, anti-drift test suites, and codebase map generators.
- **`codebase-maps/`**: Automated architectural topology maps, versioned snapshots, and metadata manifest index.
