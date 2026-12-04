# Source Code Header Policy — Ownership Declaration

Every tracked source code file in Arch-System (Plantcor / Arch OS) must carry the
canonical ownership declaration in its header. The declaration is inserted at the
top of the file, immediately after any framework-required directive (e.g.
`'use client';`) or interpreter shebang (`#!`).

## Required header

```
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
```

## Where it applies

- Every `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs` file under `apps/`, `packages/`, `libs/`, `tools/`, and `scripts/`.
- Framework-required directives (`'use client';`, `'use server';`) and interpreter
  shebangs take precedence on line 1; the header follows immediately after.

## Generated and protected files

The following are exempt because tooling owns their contents and
`tools/scripts/protect-paths.sh` blocks hand-edits:

- `packages/supabase/src/database.types.ts`
- `packages/theme/src/tokens/generated.ts`, `generated-sd.ts`, `variables-generated.css`
- `packages/contract/src/generated/**`
- any path matching `*.generated.*`
- `apps/portal/next-env.d.ts` and `apps/portal/app/.well-known/**`

## Enforcement

```bash
pnpm audit:headers        # verify every tracked source file carries the header
pnpm audit:headers --fix  # insert the header where it is missing
```

The check runs as part of `pnpm audit:compliance`.

## Persistence

This declaration shall not be removed or obscured from any source file once added.
File headers are not user-dismissible UI; they persist in source control as the
canonical record of ownership.

## Reference

See `docs/OWNERSHIP_NOTICE.md`, `docs/legal/copyright.md`, `EULA.md`, and `LICENSE`.
