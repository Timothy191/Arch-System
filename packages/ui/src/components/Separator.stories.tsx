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
import { ArchSeparator } from './Separator';

const meta: Meta<typeof ArchSeparator> = {
  title: 'Components/Borders/ArchSeparator',
  component: ArchSeparator,
  parameters: {
    layout: 'padded',
  },
  argTypes: {
    variant: {
      control: 'select',
      options: ['hairline', 'gold', 'gold-emblem', 'pipe'],
    },
    orientation: {
      control: 'radio',
      options: ['horizontal', 'vertical'],
    },
    glow: { control: 'boolean' },
    decorative: { control: 'boolean' },
  },
};

export default meta;

type Story = StoryObj<typeof ArchSeparator>;

export const Hairline: Story = {
  args: { variant: 'hairline' },
};

export const Golden: Story = {
  args: { variant: 'gold' },
};

export const GoldenEmblem: Story = {
  args: { variant: 'gold-emblem', glow: true },
};

export const Pipe: Story = {
  args: { variant: 'pipe' },
};
