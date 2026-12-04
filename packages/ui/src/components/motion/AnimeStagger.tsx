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

import { cn } from '@repo/ui/lib/utils';
import { m } from 'framer-motion';
import type React from 'react';

interface AnimeStaggerProps {
  children: React.ReactNode;
  className?: string;
  childClassName?: string;
  staggerDelay?: number;
  delayChildren?: number;
  duration?: number;
  ease?: string;
  axis?: 'x' | 'y';
  distance?: number;
}

export function AnimeStagger({
  children,
  className,
  childClassName,
  staggerDelay = 60,
  delayChildren = 0,
  duration = 600,
  axis = 'y',
  distance = 24,
}: AnimeStaggerProps) {
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: staggerDelay / 1000,
        delayChildren: delayChildren / 1000,
      },
    },
  };

  const itemVariants = {
    hidden: {
      opacity: 0,
      x: axis === 'x' ? distance : 0,
      y: axis === 'y' ? distance : 0,
    },
    visible: {
      opacity: 1,
      x: 0,
      y: 0,
      transition: {
        duration: duration / 1000,
        ease: [0.16, 1, 0.3, 1] as [number, number, number, number],
      },
    },
  };

  return (
    <m.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className={cn(className)}
    >
      {Array.isArray(children)
        ? children.map((child, i) => (
            <m.div key={i} variants={itemVariants} className={childClassName}>
              {child}
            </m.div>
          ))
        : children}
    </m.div>
  );
}
