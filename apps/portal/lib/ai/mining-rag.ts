// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

import { searchAvailability, searchVectors, upsertVector } from '@repo/redis/search';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { logError } from '@/lib/errors/error-logger';
import { generateEmbedding } from './embeddings';
import {
  cosineDistanceToScore,
  DOCUMENTS_VECTOR_SPEC,
  ensureIndexOnce,
  MINING_VECTOR_SPEC,
} from './vector-indexes';

export interface BreakdownVectorItem {
  id: string;
  fleet_id: string;
  machine_type: string;
  reason: string;
  repair_notes?: string | null;
  status?: string;
}

export interface ShiftNoteVectorItem {
  id: string;
  shift_type: string;
  note_date: string;
  note_text: string;
  delay_minutes?: number | null;
}

export interface BreakdownSearchResult {
  id: string;
  breakdownId?: string;
  fleetId: string;
  machineType: string;
  reason: string;
  repairNotes?: string;
  score: number;
  createdAt: string;
}

export interface ShiftIntelligenceResult {
  id: string;
  noteId?: string;
  shiftType: string;
  noteDate: string;
  content: string;
  score: number;
  createdAt: string;
}

export interface SearchMemoriesHybridRow {
  id: string;
  session_id: string;
  content: string;
  metadata: unknown;
  memory_type: string;
  created_at: string;
  semantic_score: number;
  keyword_score: number;
  temporal_score: number;
  combined_score: number;
}

export type OperationalGraphRelation =
  | 'SAME_FLEET'
  | 'SAME_MACHINE_TYPE'
  | 'CORRELATED_SHIFT_DELAY';

export interface OperationalGraphEdge {
  sourceId: string;
  targetId: string;
  relation: OperationalGraphRelation;
  weight: number;
}

export interface FleetGraphSummary {
  fleetId: string;
  machineType: string;
  breakdownCount: number;
  relatedShiftCount: number;
}

export interface OperationalGraphContext {
  seedBreakdowns: BreakdownSearchResult[];
  relatedShiftNotes: ShiftIntelligenceResult[];
  edges: OperationalGraphEdge[];
  fleetSummary: Record<string, FleetGraphSummary>;
}

const SAME_FLEET_WEIGHT = 0.95;
const SAME_MACHINE_TYPE_WEIGHT = 0.65;
const CORRELATED_SHIFT_WEIGHT = 0.85;
const DATE_PREFIX_LEN = 10;
const SIMILARITY_SCORE_SCALE = 100;

/**
 * Format breakdown details into high-density semantic text for vector search.
 */
export function formatBreakdownText(breakdown: BreakdownVectorItem): string {
  const parts = [
    `Fleet: ${breakdown.fleet_id}`,
    `Type: ${breakdown.machine_type}`,
    `Symptom/Reason: ${breakdown.reason}`,
  ];
  if (breakdown.repair_notes && breakdown.repair_notes.trim() !== '') {
    parts.push(`Repair/Resolution: ${breakdown.repair_notes}`);
  }
  if (breakdown.status) {
    parts.push(`Status: ${breakdown.status}`);
  }
  return parts.join(' | ');
}

/**
 * Format shift notes into high-density semantic text for cross-shift intelligence.
 */
export function formatShiftNoteText(note: ShiftNoteVectorItem): string {
  const parts = [
    `Shift: ${note.shift_type.toUpperCase()}`,
    `Date: ${note.note_date}`,
    `Observation: ${note.note_text}`,
  ];
  if (note.delay_minutes && note.delay_minutes > 0) {
    parts.push(`Delay: ${note.delay_minutes} min`);
  }
  return parts.join(' | ');
}

/**
 * Index a machine breakdown into the semantic vector store.
 */
export async function indexBreakdownVector(
  breakdown: BreakdownVectorItem,
  userId: string
): Promise<{ success: boolean; id?: string }> {
  try {
    const text = formatBreakdownText(breakdown);
    const vector = await generateEmbedding(text, userId);
    const supabase = await createServerSupabaseClient();

    const { data, error } = await supabase
      .from('memory_embeddings')
      .insert({
        session_id: 'breakdowns',
        user_id: userId,
        content: text,
        embedding: JSON.stringify(vector),
        memory_type: 'semantic',
        metadata: {
          source: 'breakdown',
          breakdown_id: breakdown.id,
          fleet_id: breakdown.fleet_id,
          machine_type: breakdown.machine_type,
          status: breakdown.status || 'active',
        },
      })
      .select('id')
      .single();

    if (error) {
      logError(new Error(error.message), {
        context: 'index_breakdown_vector_failed',
        breakdownId: breakdown.id,
      });
      return { success: false };
    }

    if (data?.id) {
      try {
        const availability = await searchAvailability();
        if (availability.available && (await ensureIndexOnce(MINING_VECTOR_SPEC))) {
          await upsertVector({
            spec: MINING_VECTOR_SPEC,
            id: data.id,
            vector: new Float32Array(vector),
            fields: {
              session_id: 'breakdowns',
              user_id: userId,
              content: text,
              source: 'breakdown',
              breakdown_id: breakdown.id,
              fleet_id: breakdown.fleet_id,
              machine_type: breakdown.machine_type,
              repair_notes: breakdown.repair_notes ?? '',
              status: breakdown.status || 'active',
              created_at: new Date().toISOString(),
            },
          });
        }
      } catch (redisErr) {
        logError(redisErr instanceof Error ? redisErr : new Error(String(redisErr)), {
          context: 'index_breakdown_redis_stack_failed',
          breakdownId: breakdown.id,
        });
      }
    }

    return { success: true, id: data?.id };
  } catch (err) {
    logError(err instanceof Error ? err : new Error(String(err)), {
      context: 'index_breakdown_vector_exception',
      breakdownId: breakdown.id,
    });
    return { success: false };
  }
}

/**
 * Index a shift note into the semantic vector store.
 */
export async function indexShiftNoteVector(
  note: ShiftNoteVectorItem,
  userId: string
): Promise<{ success: boolean; id?: string }> {
  try {
    const text = formatShiftNoteText(note);
    const vector = await generateEmbedding(text, userId);
    const supabase = await createServerSupabaseClient();

    const { data, error } = await supabase
      .from('memory_embeddings')
      .insert({
        session_id: 'shift_notes',
        user_id: userId,
        content: text,
        embedding: JSON.stringify(vector),
        memory_type: 'semantic',
        metadata: {
          source: 'shift_note',
          note_id: note.id,
          shift_type: note.shift_type,
          note_date: note.note_date,
        },
      })
      .select('id')
      .single();

    if (error) {
      logError(new Error(error.message), {
        context: 'index_shift_note_vector_failed',
        noteId: note.id,
      });
      return { success: false };
    }

    if (data?.id) {
      try {
        const availability = await searchAvailability();
        if (availability.available && (await ensureIndexOnce(MINING_VECTOR_SPEC))) {
          await upsertVector({
            spec: MINING_VECTOR_SPEC,
            id: data.id,
            vector: new Float32Array(vector),
            fields: {
              session_id: 'shift_notes',
              user_id: userId,
              content: text,
              source: 'shift_note',
              note_id: note.id,
              shift_type: note.shift_type,
              note_date: note.note_date,
              created_at: new Date().toISOString(),
            },
          });
        }
      } catch (redisErr) {
        logError(redisErr instanceof Error ? redisErr : new Error(String(redisErr)), {
          context: 'index_shift_note_redis_stack_failed',
          noteId: note.id,
        });
      }
    }

    return { success: true, id: data?.id };
  } catch (err) {
    logError(err instanceof Error ? err : new Error(String(err)), {
      context: 'index_shift_note_vector_exception',
      noteId: note.id,
    });
    return { success: false };
  }
}

/**
 * Search past breakdown solutions and symptoms using hybrid vector + keyword matching.
 */
export async function searchSimilarBreakdowns(
  query: string,
  userId: string,
  matchCount = 5
): Promise<BreakdownSearchResult[]> {
  if (!query || query.trim() === '') return [];

  try {
    const vector = await generateEmbedding(query, userId);

    try {
      const availability = await searchAvailability();
      if (availability.available) {
        const matches = await searchVectors({
          spec: MINING_VECTOR_SPEC,
          vector: new Float32Array(vector),
          k: matchCount * 2,
          filter: '@session_id:breakdowns',
          returns: [
            'user_id',
            'breakdown_id',
            'fleet_id',
            'machine_type',
            'content',
            'repair_notes',
            'created_at',
          ],
        });
        const scoped = matches.filter((m) => m.fields.user_id === userId).slice(0, matchCount);
        if (scoped.length > 0) {
          return scoped.map((m) => ({
            id: m.id,
            breakdownId: m.fields.breakdown_id || undefined,
            fleetId: m.fields.fleet_id || 'Fleet Unit',
            machineType: m.fields.machine_type || 'Equipment',
            reason: m.fields.content || '',
            repairNotes: m.fields.repair_notes || undefined,
            score: cosineDistanceToScore(m.score),
            createdAt: m.fields.created_at || new Date().toISOString(),
          }));
        }
      }
    } catch {
      // Non-fatal: fall back to Postgres pgvector RPC
    }

    const supabase = await createServerSupabaseClient();

    // Call PostgreSQL hybrid search RPC
    const { data, error } = await supabase.rpc('search_memories_hybrid', {
      query_embedding: JSON.stringify(vector),
      query_text: query,
      p_user_id: userId,
      p_session_id: 'breakdowns',
      p_memory_type: 'semantic',
      match_count: matchCount,
      semantic_weight: 0.7,
      keyword_weight: 0.2,
      temporal_weight: 0.1,
    });

    if (error) {
      logError(new Error(error.message), {
        context: 'search_similar_breakdowns_rpc_failed',
        query,
      });
      return [];
    }

    if (!data || data.length === 0) return [];

    return (data as SearchMemoriesHybridRow[]).map((row) => {
      const meta = (row.metadata as Record<string, unknown>) || {};
      return {
        id: row.id,
        breakdownId: meta.breakdown_id as string | undefined,
        fleetId: (meta.fleet_id as string) || 'Fleet Unit',
        machineType: (meta.machine_type as string) || 'Equipment',
        reason: row.content,
        repairNotes: meta.repair_notes as string | undefined,
        score: Math.round((row.combined_score ?? 0) * 100),
        createdAt: row.created_at,
      };
    });
  } catch (err) {
    logError(err instanceof Error ? err : new Error(String(err)), {
      context: 'search_similar_breakdowns_exception',
      query,
    });
    return [];
  }
}

/**
 * Search shift notes and delay logs for cross-shift intelligence and handover context.
 */
export async function searchShiftIntelligence(
  query: string,
  userId: string,
  matchCount = 5
): Promise<ShiftIntelligenceResult[]> {
  if (!query || query.trim() === '') return [];

  try {
    const vector = await generateEmbedding(query, userId);

    try {
      const availability = await searchAvailability();
      if (availability.available) {
        const matches = await searchVectors({
          spec: MINING_VECTOR_SPEC,
          vector: new Float32Array(vector),
          k: matchCount * 2,
          filter: '@session_id:shift_notes',
          returns: ['user_id', 'note_id', 'shift_type', 'note_date', 'content', 'created_at'],
        });
        const scoped = matches.filter((m) => m.fields.user_id === userId).slice(0, matchCount);
        if (scoped.length > 0) {
          return scoped.map((m) => ({
            id: m.id,
            noteId: m.fields.note_id || undefined,
            shiftType: m.fields.shift_type || 'shift',
            noteDate: m.fields.note_date || '',
            content: m.fields.content || '',
            score: cosineDistanceToScore(m.score),
            createdAt: m.fields.created_at || new Date().toISOString(),
          }));
        }
      }
    } catch {
      // Non-fatal: fall back to Postgres pgvector RPC
    }

    const supabase = await createServerSupabaseClient();

    const { data, error } = await supabase.rpc('search_memories_hybrid', {
      query_embedding: JSON.stringify(vector),
      query_text: query,
      p_user_id: userId,
      p_session_id: 'shift_notes',
      p_memory_type: 'semantic',
      match_count: matchCount,
      semantic_weight: 0.6,
      keyword_weight: 0.2,
      temporal_weight: 0.2,
    });

    if (error) {
      logError(new Error(error.message), {
        context: 'search_shift_intelligence_rpc_failed',
        query,
      });
      return [];
    }

    if (!data || data.length === 0) return [];

    return (data as SearchMemoriesHybridRow[]).map((row) => {
      const meta = (row.metadata as Record<string, unknown>) || {};
      return {
        id: row.id,
        noteId: meta.note_id as string | undefined,
        shiftType: (meta.shift_type as string) || 'shift',
        noteDate: (meta.note_date as string) || '',
        content: row.content,
        score: Math.round((row.combined_score ?? 0) * 100),
        createdAt: row.created_at,
      };
    });
  } catch (err) {
    logError(err instanceof Error ? err : new Error(String(err)), {
      context: 'search_shift_intelligence_exception',
      query,
    });
    return [];
  }
}

function addBreakdownPairEdges(
  breakdowns: readonly BreakdownSearchResult[],
  edges: OperationalGraphEdge[]
): void {
  for (let i = 0; i < breakdowns.length; i++) {
    const first = breakdowns[i];
    if (!first) continue;
    for (let j = i + 1; j < breakdowns.length; j++) {
      const second = breakdowns[j];
      if (!second) continue;

      if (first.fleetId && first.fleetId === second.fleetId) {
        edges.push({
          sourceId: first.id,
          targetId: second.id,
          relation: 'SAME_FLEET',
          weight: SAME_FLEET_WEIGHT,
        });
        continue;
      }

      if (first.machineType && first.machineType === second.machineType) {
        edges.push({
          sourceId: first.id,
          targetId: second.id,
          relation: 'SAME_MACHINE_TYPE',
          weight: SAME_MACHINE_TYPE_WEIGHT,
        });
      }
    }
  }
}

/**
 * Assemble an operational GraphRAG context linking seed breakdowns, machine types,
 * fleet units, and correlated shift delay notes via typed relationship edges.
 */
export function buildOperationalGraphContext(
  breakdowns: readonly BreakdownSearchResult[],
  shiftNotes: readonly ShiftIntelligenceResult[]
): OperationalGraphContext {
  const edges: OperationalGraphEdge[] = [];
  const fleetSummary: Record<string, FleetGraphSummary> = {};

  for (const breakdown of breakdowns) {
    const existing = fleetSummary[breakdown.fleetId];
    if (existing) {
      existing.breakdownCount += 1;
      continue;
    }
    fleetSummary[breakdown.fleetId] = {
      fleetId: breakdown.fleetId,
      machineType: breakdown.machineType,
      breakdownCount: 1,
      relatedShiftCount: 0,
    };
  }

  addBreakdownPairEdges(breakdowns, edges);

  for (const breakdown of breakdowns) {
    const fleetNeedle = breakdown.fleetId.toLowerCase();
    const machineNeedle = breakdown.machineType.toLowerCase();
    const breakdownDate = breakdown.createdAt.slice(0, DATE_PREFIX_LEN);

    for (const note of shiftNotes) {
      const noteLower = note.content.toLowerCase();
      const mentionsFleet = fleetNeedle !== '' && noteLower.includes(fleetNeedle);
      const mentionsMachine = machineNeedle !== '' && noteLower.includes(machineNeedle);
      const matchesDate = breakdownDate !== '' && breakdownDate === note.noteDate;
      if (!mentionsFleet && !mentionsMachine && !matchesDate) continue;

      edges.push({
        sourceId: breakdown.id,
        targetId: note.id,
        relation: 'CORRELATED_SHIFT_DELAY',
        weight: CORRELATED_SHIFT_WEIGHT,
      });

      const summary = fleetSummary[breakdown.fleetId];
      if (summary) {
        summary.relatedShiftCount += 1;
      }
    }
  }

  return {
    seedBreakdowns: [...breakdowns],
    relatedShiftNotes: [...shiftNotes],
    edges,
    fleetSummary,
  };
}

/**
 * Execute Operational GraphRAG retrieval combining breakdown vectors, shift intelligence,
 * and cross-entity relation expansion in a single parallel pass.
 */
export async function searchOperationalGraphRag(
  query: string,
  userId: string,
  matchCount = 5
): Promise<OperationalGraphContext> {
  if (!query || query.trim() === '') {
    return {
      seedBreakdowns: [],
      relatedShiftNotes: [],
      edges: [],
      fleetSummary: {},
    };
  }

  const [seedBreakdowns, relatedShiftNotes] = await Promise.all([
    searchSimilarBreakdowns(query, userId, matchCount),
    searchShiftIntelligence(query, userId, matchCount),
  ]);

  return buildOperationalGraphContext(seedBreakdowns, relatedShiftNotes);
}

export interface ExternalDocumentMatch {
  id: string;
  title: string;
  source: string;
  content: string;
  score: number;
}

/**
 * Search tenant-wide external documentation & manuals indexed via Admin -> External Content
 * using RediSearch (`arch:vector:documents`) with PostgreSQL pgvector RPC fallback.
 */
export async function searchExternalDocuments(
  query: string,
  userId: string,
  matchCount = 4
): Promise<ExternalDocumentMatch[]> {
  if (!query || query.trim() === '') return [];

  try {
    const vector = await generateEmbedding(query, userId);

    try {
      const availability = await searchAvailability();
      if (availability.available) {
        const matches = await searchVectors({
          spec: DOCUMENTS_VECTOR_SPEC,
          vector: new Float32Array(vector),
          k: matchCount,
          filter: '@session_id:external_content',
          returns: ['title', 'source', 'source_id', 'content'],
        });
        if (matches.length > 0) {
          return matches.map((m) => ({
            id: m.id,
            title: String(m.fields.title ?? m.fields.source_id ?? 'External Document'),
            source: String(m.fields.source ?? 'external_content'),
            content: String(m.fields.content ?? ''),
            score: cosineDistanceToScore(m.score),
          }));
        }
      }
    } catch {
      // Fall through to PostgreSQL pgvector RPC fallback
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc('match_external_content_documents', {
      query_embedding: JSON.stringify(vector),
      match_threshold: 0.45,
      match_count: matchCount,
    });
    if (error || !Array.isArray(data)) return [];
    return (data as Array<Record<string, unknown>>).map((row) => {
      const meta = (row.metadata as Record<string, unknown> | undefined) ?? {};
      return {
        id: String(row.id ?? ''),
        title: String(meta.title ?? meta.source_id ?? 'External Document'),
        source: String(meta.source ?? 'external_content'),
        content: String(row.content ?? ''),
        score: Math.round(Number(row.similarity ?? 0) * SIMILARITY_SCORE_SCALE),
      };
    });
  } catch (err) {
    logError(err instanceof Error ? err : new Error(String(err)), {
      context: 'search_external_documents_failed',
    });
    return [];
  }
}
