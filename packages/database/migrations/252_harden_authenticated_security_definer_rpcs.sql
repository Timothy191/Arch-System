-- ============================================================================
-- Migration 252: Harden authenticated SECURITY DEFINER RPCs
-- ============================================================================
-- 1. Revokes PUBLIC, anon, and authenticated EXECUTE on 11 internal ops,
--    telemetry, and vector/memory helper RPCs (restricting to service_role).
-- 2. Hardens public.search_memories_hybrid() to enforce caller identity
--    (p_user_id = auth.uid()) when invoked by authenticated users.
-- ============================================================================

-- 1. Restrict internal ops/cron/telemetry & unused vector/memory RPCs to service_role
REVOKE ALL ON FUNCTION public.archive_monthly_control_room_shifts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_monthly_control_room_shifts() TO service_role;

REVOKE ALL ON FUNCTION public.check_mv_freshness(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_mv_freshness(text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_mv_refresh_stats(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_mv_refresh_stats(text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_pg_cron_jobs_health() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_pg_cron_jobs_health() TO service_role;

REVOKE ALL ON FUNCTION public.get_slow_queries(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_slow_queries(integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_telemetry_summary(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_telemetry_summary(uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.get_conversation_history(text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_conversation_history(text, uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.search_memories_semantic(extensions.vector, uuid, text, text, integer, double precision, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_memories_semantic(extensions.vector, uuid, text, text, integer, double precision, integer) TO service_role;

REVOKE ALL ON FUNCTION public.cache_vector_search_results(character varying, jsonb, jsonb, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cache_vector_search_results(character varying, jsonb, jsonb, uuid, text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_cached_vector_search(character varying, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_cached_vector_search(character varying, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.record_vector_search_performance(uuid, text, integer, integer, integer, double precision, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_vector_search_performance(uuid, text, integer, integer, integer, double precision, boolean) TO service_role;

-- 2. Harden public.search_memories_hybrid() with caller identity check
CREATE OR REPLACE FUNCTION public.search_memories_hybrid(
  query_embedding extensions.vector,
  query_text text,
  p_user_id uuid,
  p_session_id text DEFAULT NULL::text,
  p_memory_type text DEFAULT NULL::text,
  match_count integer DEFAULT 10,
  semantic_weight double precision DEFAULT 0.6,
  keyword_weight double precision DEFAULT 0.2,
  temporal_weight double precision DEFAULT 0.2,
  ef_search integer DEFAULT NULL::integer
)
RETURNS TABLE(
  id uuid,
  session_id text,
  content text,
  metadata jsonb,
  memory_type text,
  created_at timestamp with time zone,
  semantic_score double precision,
  keyword_score double precision,
  temporal_score double precision,
  combined_score double precision
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  lambda FLOAT := 0.05;
  adaptive_ef_search INT;
BEGIN
  IF (SELECT auth.role()) = 'authenticated'
     AND ((SELECT auth.uid()) IS NULL OR p_user_id IS DISTINCT FROM (SELECT auth.uid())) THEN
    RAISE EXCEPTION 'Access denied: caller cannot query another user''s memories'
      USING ERRCODE = '42501';
  END IF;

  -- Adaptive ef_search: higher for complex queries, lower for simple ones
  IF ef_search IS NOT NULL THEN
    adaptive_ef_search := ef_search;
  ELSE
    IF match_count > 20 THEN
      adaptive_ef_search := 300;
    ELSIF match_count > 10 THEN
      adaptive_ef_search := 200;
    ELSE
      adaptive_ef_search := 150;
    END IF;
  END IF;

  SET LOCAL hnsw.ef_search = adaptive_ef_search;

  RETURN QUERY
  SELECT
    m.id,
    m.session_id,
    m.content,
    m.metadata,
    m.memory_type,
    m.created_at,
    (1 - (m.embedding <=> query_embedding))::FLOAT AS semantic_score,
    COALESCE(
      ts_rank(
        to_tsvector('english', m.content),
        plainto_tsquery('english', query_text)
      ),
      0
    )::FLOAT AS keyword_score,
    EXP(-lambda * EXTRACT(EPOCH FROM (NOW() - m.created_at)) / 3600)::FLOAT AS temporal_score,
    (
      semantic_weight * (1 - (m.embedding <=> query_embedding))::FLOAT +
      keyword_weight * COALESCE(
        ts_rank(
          to_tsvector('english', m.content),
          plainto_tsquery('english', query_text)
        ),
        0
      )::FLOAT +
      temporal_weight * EXP(-lambda * EXTRACT(EPOCH FROM (NOW() - m.created_at)) / 3600)::FLOAT
    )::FLOAT AS combined_score
  FROM public.memory_embeddings m
  WHERE m.user_id = p_user_id
    AND (p_session_id IS NULL OR m.session_id = p_session_id)
    AND (p_memory_type IS NULL OR m.memory_type = p_memory_type)
  ORDER BY combined_score DESC
  LIMIT match_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.search_memories_hybrid(extensions.vector, text, uuid, text, text, integer, double precision, double precision, double precision, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_memories_hybrid(extensions.vector, text, uuid, text, text, integer, double precision, double precision, double precision, integer) TO authenticated, service_role;
