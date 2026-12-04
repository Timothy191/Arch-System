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

/* cspell:ignore Tyre */

import { cn } from '@repo/ui/lib/utils';
import Image from 'next/image';

export interface TyreArtworkProps {
  readonly variant: 'worn' | 'new';
  readonly className?: string;
}

/**
 * Realistic mining OTR tyre asset used by the Tyre Off / Tyre On headers and KPI cards.
 */
export function TyreArtwork({ variant, className }: TyreArtworkProps) {
  const isWorn = variant === 'worn';

  return (
    <Image
      src={isWorn ? '/images/engineering/tyre-worn.png' : '/images/engineering/tyre-new.png'}
      alt={isWorn ? 'Worn tyre removed from machine' : 'Replacement tyre mounted to machine'}
      width={72}
      height={72}
      className={cn(
        'rounded-full bg-white object-cover shadow-xs ring-1',
        isWorn ? 'ring-red-300/80' : 'ring-emerald-300/80',
        className
      )}
    />
  );
}
