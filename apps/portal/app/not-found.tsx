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

import { SecondaryButton } from '@repo/ui/SecondaryButton';
import Image from 'next/image';
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div className="flex justify-center">
          <Image
            src="/error-pages/404-error.svg"
            alt="404 Not Found"
            width={120}
            height={120}
            // AGENT-TRACE: `priority` was deprecated in Next.js 16 in favour of `preload`
            // (see next/dist/shared/lib/get-img-props.js). Behaviour is identical: emit a
            // <link rel="preload"> for this above-the-fold LCP image.
            preload
            className="opacity-80 transition-opacity duration-200 hover:opacity-100"
          />
        </div>
        <div className="space-y-2">
          <h1 className="font-medium text-4xl text-[var(--text-heading)]">404</h1>
          <p className="text-[var(--text-muted)] text-sm">
            The page you are looking for does not exist.
          </p>
        </div>
        <SecondaryButton asChild>
          <Link href="/">Return to Hub</Link>
        </SecondaryButton>
      </div>
    </div>
  );
}
