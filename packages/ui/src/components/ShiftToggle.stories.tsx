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
import { useState } from 'react';
import { ShiftToggle } from './ShiftToggle';

const meta: Meta<typeof ShiftToggle> = {
  title: 'Components/ShiftToggle',
  component: ShiftToggle,
  parameters: {
    layout: 'centered',
  },
};

export default meta;

type Story = StoryObj<typeof ShiftToggle>;

const ShiftToggleWithState = () => {
  const [value, setValue] = useState<'day' | 'night'>('day');
  return (
    <div className="w-64">
      <ShiftToggle value={value} onChange={setValue} />
    </div>
  );
};

export const Default: Story = {
  render: () => <ShiftToggleWithState />,
};

export const Day: Story = {
  args: {
    value: 'day',
    onChange: () => {},
  },
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
};

export const Night: Story = {
  args: {
    value: 'night',
    onChange: () => {},
  },
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
};
