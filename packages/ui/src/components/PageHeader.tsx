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

interface PageHeaderProps {
  title: string;
  showDate?: boolean;
}

export function PageHeader({ title, showDate = true }: PageHeaderProps) {
  return (
    <div className="gold-steel-border gold-steel-border-slim flex items-center justify-between rounded-xl bg-white/75 px-4 py-2.5 shadow-panel-sm backdrop-blur-md">
      <h2 className="font-medium text-[var(--text-heading)] text-fluid-2xl">{title}</h2>
      {showDate && (
        <p className="text-[var(--text-muted)] text-fluid-xs">
          {new Date().toLocaleDateString('en-ZA', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            timeZone: 'Africa/Johannesburg',
          })}
        </p>
      )}
    </div>
  );
}
