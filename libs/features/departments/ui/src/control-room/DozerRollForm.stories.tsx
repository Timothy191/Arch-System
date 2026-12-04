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
import { DozerRollForm } from './DozerRollForm';

const mockDozers = [
  {
    id: 'd001-uuid',
    name: 'CAT D11 #01',
    serial_number: 'CAT-D11-9012',
    site_id: 'site-01',
    sites: [{ name: 'North Pit' }],
  },
  {
    id: 'd002-uuid',
    name: 'Komatsu D375 #02',
    serial_number: 'KOM-375-4410',
    site_id: 'site-01',
    sites: [{ name: 'North Pit' }],
  },
  {
    id: 'd003-uuid',
    name: 'CAT D10T #05',
    serial_number: 'CAT-D10T-8819',
    site_id: 'site-02',
    sites: [{ name: 'South Ramp' }],
  },
];

const meta: Meta<typeof DozerRollForm> = {
  title: 'Control Room / DozerRollForm',
  component: DozerRollForm,
  parameters: {
    layout: 'padded',
  },
  argTypes: {
    departmentId: { control: 'text' },
    today: { control: 'text' },
  },
};

export default meta;

type Story = StoryObj<typeof DozerRollForm>;

export const Default: Story = {
  args: {
    departmentId: 'dept-control-room-uuid',
    dozers: mockDozers,
    today: '2026-08-18',
  },
};

export const EmptyDozers: Story = {
  args: {
    departmentId: 'dept-control-room-uuid',
    dozers: [],
    today: '2026-08-18',
  },
};
