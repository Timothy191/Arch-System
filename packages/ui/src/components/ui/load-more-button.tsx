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
import { Button, type ButtonProps } from './button';

export interface LoadMoreButtonProps extends ButtonProps {
  loading?: boolean;
}

const LoadMoreButton = React.forwardRef<HTMLButtonElement, LoadMoreButtonProps>(
  ({ className, loading, children, ...props }, ref) => {
    return (
      <div className="flex w-full justify-center py-4">
        <Button
          ref={ref}
          variant="secondary"
          className={cn('w-full min-w-[120px] sm:w-auto', className)}
          disabled={loading || props.disabled}
          {...props}
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Loading...
            </span>
          ) : (
            children || 'Load More'
          )}
        </Button>
      </div>
    );
  }
);
LoadMoreButton.displayName = 'LoadMoreButton';

export { LoadMoreButton };
