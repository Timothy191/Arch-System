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

import type { Meta, StoryObj } from '@storybook/react';
import { MoreHorizontal, Search } from 'lucide-react';
import { MacTitleBar } from './MacTitleBar';

const meta: Meta<typeof MacTitleBar> = {
  title: 'Components/MacTitleBar',
  component: MacTitleBar,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;

type Story = StoryObj<typeof MacTitleBar>;

export const Default: Story = {
  args: {
    title: 'System Status',
  },
};

export const WithControls: Story = {
  args: {
    title: 'Finder',
    onClose: () => alert('Close clicked'),
    onMinimize: () => alert('Minimize clicked'),
    onMaximize: () => alert('Maximize clicked'),
  },
};

export const WithRightSlot: Story = {
  args: {
    title: 'Operations Log',
    rightSlot: (
      <>
        <button type="button" aria-label="Search" className="rounded p-1 hover:bg-black/5">
          <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
        </button>
        <button type="button" aria-label="More options" className="rounded p-1 hover:bg-black/5">
          <MoreHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
        </button>
      </>
    ),
  },
};
