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

import * as React from 'react';

interface ShiftToggleProps {
  value: 'day' | 'night';
  // eslint-disable-next-line no-unused-vars
  onChange: (value: 'day' | 'night') => void;
  name?: string;
}

export function ShiftToggle({ value, onChange, name = 'shift-toggle' }: ShiftToggleProps) {
  return (
    <div className="cir-tabs" role="radiogroup" aria-label="Shift selector">
      {(['day', 'night'] as const).map((shift) => {
        const id = `${name}-${shift}`;
        const isChecked = value === shift;
        return (
          <React.Fragment key={shift}>
            <input
              type="radio"
              id={id}
              name={name}
              checked={isChecked}
              onChange={() => onChange(shift)}
              className="cir-tabs-r"
            />
            <label htmlFor={id} className="cir-tabs-t">
              {shift === 'day' ? 'Day' : 'Night'}
            </label>
          </React.Fragment>
        );
      })}
    </div>
  );
}

// AGENT-TRACE: getCurrentShift was consolidated into @repo/utils (timezone-aware,
// Africa/Johannesburg default). Import it from "@repo/utils" instead of here.
