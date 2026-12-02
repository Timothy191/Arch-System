# Arch-System Production Deployment Report

**Deployment Date:** 2 December 2026  
**Project:** arch-system (Org: server-management1)  
**Vercel CLI:** 61.0.0  
**Deployed By:** raniaoniel23-2760  
**Status:** ✅ PRODUCTION LIVE

## Production URLs

| Resource              | URL                                                                              |
| --------------------- | -------------------------------------------------------------------------------- |
| Primary Production    | <https://arch-system-65byqxpht-server-management1.vercel.app>                    |
| Custom Domain         | <https://plantcorarch.app>                                                       |
| www Redirect          | <https://www.plantcorarch.app>                                                   |
| Deployment Inspection | <https://vercel.com/server-management1/arch-system/GtJxDdroSDX5vcBJKcMt78GQ4HxK> |

---

## 2. Environment Configuration (Vercel Production)

All 50+ production environment variables configured in Vercel Dashboard (Project Settings → Environment Variables), set for Production and Preview.

### Critical Variables

| Variable                        | Type   | Purpose                                  |
| ------------------------------- | ------ | ---------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Config | Supabase REST endpoint (cloud)           |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Config | Public client API key                    |
| `SUPABASE_SERVICE_KEY`          | Secret | Server-side admin key (bypasses RLS)     |
| `DATABASE_POOLER_URL`           | Config | Supavisor transaction pooler (port 6543) |
| `REDIS_URL`                     | Config | L2 cache / rate limiter (non-localhost)  |
| `UPSTASH_REDIS_REST_URL`        | Config | Upstash serverless Redis REST            |
| `CRON_SECRET`                   | Config | Cron job authentication                  |
| `SITE_URL`                      | Config | <https://plantcorarch.app>               |
| `NEXT_PUBLIC_APP_URL`           | Config | <https://plantcorarch.app>               |

AI/Integration providers also configured: GEMINI_API_KEY, GOOGLE_AI_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY, WORKOS_CLIENT_ID, NOVU_API_KEY, CLOUDFLARE_API_TOKEN, UPSTASH_BLOB_TOKEN, and more.
