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
import { AcknowledgeButton } from './AcknowledgeButton';

const meta: Meta<typeof AcknowledgeButton> = {
  title: 'Industrial/AcknowledgeButton',
  component: AcknowledgeButton,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
  },
};

export default meta;
type Story = StoryObj<typeof AcknowledgeButton>;

export const Default: Story = {
  args: {
    onAcknowledge: () => alert('Acknowledged!'),
    confirmTitle: 'Confirm System Reset',
    confirmDescription: 'Are you sure you want to acknowledge this critical system alert?',
  },
};
