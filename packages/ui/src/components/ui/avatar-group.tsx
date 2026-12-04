'use client';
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
import { cn } from '../../lib/utils';
import { Avatar } from './avatar';

export interface AvatarMember {
  username?: string;
  src?: string | null;
  letter?: string;
  title?: string;
}

export interface AvatarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  members: AvatarMember[];
  limit?: number;
  size?: 16 | 20 | 24 | 32 | 36 | 40 | 48 | 64 | number;
  reverse?: boolean;
  overlap?: 'auto' | number;
  className?: string;
}

export function AvatarGroup({
  members = [],
  limit,
  size = 32,
  reverse = false,
  overlap = 'auto',
  className,
  ...props
}: AvatarGroupProps): React.JSX.Element {
  const visibleMembers = typeof limit === 'number' && limit > 0 ? members.slice(0, limit) : members;

  const overflowCount =
    typeof limit === 'number' && limit > 0 ? Math.max(0, members.length - limit) : 0;

  // Calculate negative margin for overlap
  const computedMarginLeft = React.useMemo(() => {
    if (typeof overlap === 'number') {
      return `-${overlap}px`;
    }
    // "auto" overlap: approximately ~28% to 33% of avatar diameter
    const offset = Math.round(size * 0.28);
    return `-${offset}px`;
  }, [overlap, size]);

  const groupLabel = `Group of ${members.length} people`;

  return (
    <div
      role="group"
      aria-label={groupLabel}
      className={cn('isolate flex items-center', className)}
      {...props}
    >
      {visibleMembers.map((member, index) => {
        // Stacking order:
        // Default (reverse=false): first member sits on top (highest z-index)
        // Reverse (reverse=true): last member sits on top
        const zIndex = reverse ? index + 1 : visibleMembers.length - index;

        const isFirst = index === 0;

        return (
          <div
            key={member.username ?? member.title ?? index}
            style={{
              zIndex,
              marginLeft: isFirst ? undefined : computedMarginLeft,
            }}
            className="transition-transform hover:z-30 hover:scale-105"
          >
            <Avatar
              size={size}
              src={member.src}
              letter={member.letter}
              username={member.username}
              title={member.title ?? member.username}
              className="ring-2 ring-white"
            />
          </div>
        );
      })}

      {overflowCount > 0 && (
        <div
          style={{
            zIndex: reverse ? visibleMembers.length + 1 : 0,
            marginLeft: computedMarginLeft,
            width: `${size}px`,
            height: `${size}px`,
            minWidth: `${size}px`,
          }}
          className={cn(
            'relative flex shrink-0 select-none items-center justify-center rounded-full font-medium',
            'border border-black/[0.08] ring-2 ring-white',
            'bg-neutral-100 text-neutral-600',
            size <= 24 ? 'text-[10px]' : 'text-xs'
          )}
          title={`+${overflowCount} more`}
          aria-label={`+${overflowCount} more members`}
        >
          +{overflowCount}
        </div>
      )}
    </div>
  );
}

AvatarGroup.displayName = 'AvatarGroup';
