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
import { Battery, Bell, Wifi } from 'lucide-react';
import { MacMenuBar } from './MacMenuBar';

const meta: Meta<typeof MacMenuBar> = {
  title: 'Components/MacMenuBar',
  component: MacMenuBar,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;

type Story = StoryObj<typeof MacMenuBar>;

export const Default: Story = {
  args: {
    menuItems: ['Operations', 'Tools', 'View', 'Help'],
    rightSlot: (
      <div className="flex items-center gap-3 pr-2">
        <Wifi className="h-3.5 w-3.5" />
        <Battery className="h-3.5 w-3.5" />
        <div className="ml-1 flex items-center gap-1.5">
          <Bell className="h-3.5 w-3.5" />
          <span className="font-medium">10:45 AM</span>
        </div>
      </div>
    ),
  },
  decorators: [
    (Story) => (
      <div className="h-24 bg-slate-100 p-4">
        <Story />
      </div>
    ),
  ],
};

export const Minimal: Story = {
  args: {
    menuItems: ['File', 'Edit'],
  },
  decorators: [
    (Story) => (
      <div className="h-24 bg-slate-100 p-4">
        <Story />
      </div>
    ),
  ],
};
