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

export default function EngineeringLoading() {
  return (
    <div className="space-y-4 p-6" aria-busy="true" aria-label="Loading engineering">
      <div className="h-8 w-40 animate-pulse rounded bg-[var(--bg-secondary)]" />
      <div className="h-48 animate-pulse rounded-xl bg-[var(--bg-secondary)]" aria-hidden="true" />
      <div className="grid grid-cols-2 gap-4">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-xl bg-[var(--bg-secondary)]"
            aria-hidden="true"
          />
        ))}
      </div>
    </div>
  );
}
