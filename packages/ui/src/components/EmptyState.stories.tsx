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
import { AlertCircle, Inbox, Search } from 'lucide-react';
import { EmptyState } from './EmptyState';

const meta: Meta<typeof EmptyState> = {
  title: 'Components/EmptyState',
  component: EmptyState,
  tags: ['autodocs'],
  argTypes: {
    title: { control: 'text' },
    description: { control: 'text' },
  },
};

export default meta;
type Story = StoryObj<typeof EmptyState>;

export const Default: Story = {
  args: {
    title: 'No items found',
    description: 'There are no items to display at this time.',
  },
};

export const WithIcon: Story = {
  args: {
    icon: Inbox,
    title: 'Inbox is empty',
    description: 'You have no new messages. Check back later.',
  },
};

export const WithAction: Story = {
  args: {
    icon: Search,
    title: 'No results',
    description: 'Try adjusting your search criteria.',
    action: (
      <button
        type="button"
        className="text-[var(--text-heading)] text-sm underline-offset-2 hover:underline"
      >
        Clear filters
      </button>
    ),
  },
};

export const ErrorState: Story = {
  args: {
    icon: AlertCircle,
    title: 'Something went wrong',
    description: "We couldn't load the data. Please try again.",
    action: (
      <button
        type="button"
        className="text-[var(--text-heading)] text-sm underline-offset-2 hover:underline"
      >
        Retry
      </button>
    ),
  },
};
