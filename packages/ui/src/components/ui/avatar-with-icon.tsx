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

import type * as React from 'react';
import { cn } from '../../lib/utils';
import { Avatar, type AvatarProps } from './avatar';

export interface AvatarWithIconProps extends AvatarProps {
  icon: React.ReactNode;
  iconBackground?: boolean;
  iconPosition?: 'bottom-right' | 'top-right';
}

export function AvatarWithIcon({
  icon,
  iconBackground = true,
  iconPosition = 'bottom-right',
  size = 32,
  className,
  ...avatarProps
}: AvatarWithIconProps): React.JSX.Element {
  const iconSizeClass =
    size <= 24
      ? 'w-3 h-3 text-[8px]'
      : size <= 32
        ? 'w-4 h-4 text-[10px]'
        : size <= 48
          ? 'w-5 h-5 text-xs'
          : 'w-6 h-6 text-sm';

  const positionClass =
    iconPosition === 'top-right' ? '-top-0.5 -right-0.5' : '-bottom-0.5 -right-0.5';

  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      <Avatar size={size} {...avatarProps} />
      <div
        className={cn(
          'absolute z-10 flex select-none items-center justify-center rounded-full',
          positionClass,
          iconSizeClass,
          iconBackground && 'border border-black/10 bg-white shadow-sm ring-2 ring-white'
        )}
        aria-hidden="true"
      >
        {icon}
      </div>
    </div>
  );
}

AvatarWithIcon.displayName = 'AvatarWithIcon';
