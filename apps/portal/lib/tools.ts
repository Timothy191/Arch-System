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

import { PRODUCTIVITY_TOOLS } from '@repo/departments/data-access';
import { CacheCategory } from '@repo/redis';
import { createReadReplicaClient } from '@repo/supabase/read-replica';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { withCache } from '@/lib/cache-utils';
import { cacheLife, cacheTag } from '@/lib/server-cache';

interface Tool {
  id: string;
  name: string;
  displayName: string;
  description: string;
  icon: string;
  color: string;
}

interface ExternalTool {
  name: string;
  displayName: string;
  url: string;
  description: string;
  icon: string;
  color: string;
}

/**
 * Fetch productivity tools from database.
 * Falls back to PRODUCTIVITY_TOOLS constant if database query fails.
 */
export async function getTools(
  cookieList?: Array<{ name: string; value: string }>
): Promise<Tool[]> {
  'use cache';

  cacheLife({ stale: 3600, revalidate: 3600, expire: 3600 });
  cacheTag(CACHE_TAGS.TABLE_TOOLS);

  return withCache(
    async () => {
      const db = await createReadReplicaClient(cookieList ?? []);

      const { data, error } = await db
        .from('tools')
        .select('id, name, display_name, description, icon, color')
        .eq('active', true)
        .order('sort_order', { ascending: true });

      if (error) {
        // eslint-disable-next-line no-console
        console.warn('Failed to fetch tools from database, falling back to constant:', error);
        return PRODUCTIVITY_TOOLS.map((t, i) => ({
          id: String(i),
          name: t.name,
          displayName: t.displayName,
          description: t.description,
          icon: t.icon,
          color: t.color,
        }));
      }

      if (!data || data.length === 0) {
        return PRODUCTIVITY_TOOLS.map((t, i) => ({
          id: String(i),
          name: t.name,
          displayName: t.displayName,
          description: t.description,
          icon: t.icon,
          color: t.color,
        }));
      }

      return data.map((t) => ({
        id: t.id,
        name: t.name,
        displayName: t.display_name,
        description: t.description,
        icon: t.icon,
        color: t.color,
      }));
    },
    {
      category: CacheCategory.METRICS,
      keyParts: ['hub', 'tools'],
      tags: [CACHE_TAGS.TABLE_TOOLS],
    }
  );
}

/**
 * External tool configurations.
 * Override URLs via environment variables:
 *   FLOWISE_URL=http://localhost:3001
 *
 * (Flowise runs on port 3001 in docker-compose.tools.yml;
 *  port 3000 is reserved for the Next.js dev server.)
 */
export const EXTERNAL_TOOLS: ExternalTool[] = [
  {
    name: 'n8n',
    displayName: 'n8n Workflows',
    url: '/admin/workflows',
    description: 'Visual automation pipeline and BullMQ asynchronous queue dispatcher',
    icon: 'Network',
    color: '#ea4b71',
  },
  {
    name: 'redisinsight',
    displayName: 'RedisInsight',
    url: '/admin/redis',
    description: 'Real-time telemetry cache inspector & memory key browser',
    icon: 'Database',
    color: '#dc382d',
  },
  {
    name: 'flowise',
    displayName: 'Flowise',
    url: process.env.FLOWISE_URL ?? 'http://localhost:3001',
    description: 'Visual AI workflow builder — drag-and-drop LangChain agents and LLM pipelines',
    icon: 'Bot',
    color: '#3ecf8e',
  },
];
