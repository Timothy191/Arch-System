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
