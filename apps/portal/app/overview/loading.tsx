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

import { Zap } from 'lucide-react';

export default function OverviewLoading() {
  return (
    <div className="flex flex-col items-center gap-4 p-8" role="status" aria-live="polite">
      <Zap className="h-12 w-12 animate-pulse text-accent-gold" aria-hidden="true" />
      <p className="text-sm text-text-secondary">Loading system overview data...</p>
    </div>
  );
}
