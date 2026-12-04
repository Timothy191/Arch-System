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
import { Terminal } from 'lucide-react';
import { CyberButton } from './cyber-button';

const meta: Meta<typeof CyberButton> = {
  title: 'UI/CyberButton',
  component: CyberButton,
  parameters: {
    layout: 'centered',
  },
  argTypes: {
    variant: {
      control: 'select',
      options: ['cyan', 'blue', 'alert'],
    },
    size: {
      control: 'select',
      options: ['default', 'sm', 'lg'],
    },
  },
};

export default meta;

type Story = StoryObj<typeof CyberButton>;

export const Cyan: Story = {
  args: {
    children: (
      <>
        <Terminal className="h-4 w-4" />
        <span>Initialize Core</span>
      </>
    ),
    variant: 'cyan',
  },
};

export const Blue: Story = {
  args: {
    children: 'Network Scan',
    variant: 'blue',
  },
};

export const Alert: Story = {
  args: {
    children: 'Emergency Stop',
    variant: 'alert',
  },
};

export const Large: Story = {
  args: {
    children: 'Override Protocol',
    size: 'lg',
    variant: 'cyan',
  },
};
