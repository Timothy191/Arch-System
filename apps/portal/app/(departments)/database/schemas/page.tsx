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

import { Badge } from '@repo/ui';
import { Divider } from '@repo/ui/Divider';
import { Database, GitBranch, Lock, ShieldCheck } from 'lucide-react';
import DatabaseSchema from '@/app/overview/sections/DatabaseSchema';

export default async function DatabaseSchemasPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2.5 font-semibold text-2xl text-[var(--text-heading)]">
            <Database className="h-6 w-6 text-accent-green" />
            Supabase PostgreSQL 17 Schema & Visual ER Diagram
          </h2>
          <p className="mt-1 text-[var(--text-secondary)] text-xs">
            Interactive Entity-Relationship architecture map, primary/foreign key constraints, and
            Row Level Security (RLS) InitPlan helper functions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="green" size="sm">
            <Lock className="mr-1 inline h-3 w-3" />
            100% RLS Enabled
          </Badge>
          <Badge variant="blue" size="sm">
            <GitBranch className="mr-1 inline h-3 w-3" />
            Interactive ER Map
          </Badge>
          <Badge variant="blue" size="sm">
            <ShieldCheck className="mr-1 inline h-3 w-3" />
            Migration #229 · 179 SQL Files
          </Badge>
        </div>
      </div>

      <Divider variant="fading" label="VISUAL ER ARCHITECTURE & SCHEMA CATALOG" />

      <div className="-mx-6">
        <DatabaseSchema />
      </div>
    </div>
  );
}
