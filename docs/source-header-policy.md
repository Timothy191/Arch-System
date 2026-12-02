# Source Code Header Policy — Ownership Declaration

All newly-authored source code files in Arch-System (Plantcor / Arch OS) must carry the
canonical ownership declaration at the top of the file, immediately after any
framework-required directive (e.g. `'use client';`).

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

- Every new `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs` source file under `apps/`, `packages/`, `libs/`, `tools/`, `scripts/`.
- Framework-required directives (`'use client';`) take precedence on line 1; the header follows immediately after.

## Persistence

This declaration shall not be removed or obscured from any source file once added. File headers are not user-dismissible UI; they persist in source control as the canonical record of ownership.

## Reference

See `docs/OWNERSHIP_NOTICE.md`, `docs/legal/copyright.md`, `EULA.md`, and `LICENSE`.
