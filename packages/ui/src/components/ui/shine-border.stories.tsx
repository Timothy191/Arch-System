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
import { ShineBorder } from './shine-border';

const meta: Meta<typeof ShineBorder> = {
  title: 'UI/ShineBorder',
  component: ShineBorder,
  parameters: {
    layout: 'centered',
  },
  argTypes: {
    borderWidth: { control: { type: 'range', min: 1, max: 10 } },
    duration: { control: { type: 'range', min: 1, max: 30 } },
  },
};

export default meta;

type Story = StoryObj<typeof ShineBorder>;

export const Default: Story = {
  render: (args) => (
    <div className="relative flex h-[200px] w-[300px] flex-col items-center justify-center overflow-hidden rounded-xl border bg-background md:shadow-diffusion-lg">
      <span className="pointer-events-none whitespace-pre-wrap bg-gradient-to-b from-black to-gray-300/80 bg-clip-text text-center font-semibold text-4xl text-transparent leading-none">
        Shine Border
      </span>
      <ShineBorder {...args} />
    </div>
  ),
  args: {
    shineColor: ['#A0A0A0', '#FFFFFF', '#A0A0A0'],
    borderWidth: 1,
    duration: 14,
  },
};

export const CyanGlow: Story = {
  render: (args) => (
    <div className="relative flex h-[200px] w-[300px] flex-col items-center justify-center overflow-hidden rounded-xl border bg-black md:shadow-diffusion-lg">
      <span className="font-mono text-white uppercase tracking-widest">Active System</span>
      <ShineBorder {...args} />
    </div>
  ),
  args: {
    shineColor: ['#00d4aa', '#007aff', '#00d4aa'],
    borderWidth: 2,
    duration: 8,
  },
};
