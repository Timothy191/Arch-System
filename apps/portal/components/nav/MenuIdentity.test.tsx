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

import '@testing-library/jest-dom';
import { createServerSupabaseClient, getUserSafely } from '@repo/supabase/server';
import { render, screen } from '@testing-library/react';
import { connection } from 'next/server';
import { getEmployeeIdentity } from '@/lib/hub-departments';
import { MenuIdentity } from './MenuIdentity';

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
  getUserSafely: jest.fn(),
}));

jest.mock('@/lib/hub-departments', () => ({
  getEmployeeIdentity: jest.fn(),
}));

describe('MenuIdentity', () => {
  const mockConnection = connection as jest.Mock;
  const mockCreateServerSupabaseClient = createServerSupabaseClient as jest.Mock;
  const mockGetUserSafely = getUserSafely as jest.Mock;
  const mockGetEmployeeIdentity = getEmployeeIdentity as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('awaits connection() before creating Supabase client and renders signed-out link when unauthenticated', async () => {
    const callOrder: string[] = [];
    mockConnection.mockImplementation(async () => {
      callOrder.push('connection');
    });
    mockCreateServerSupabaseClient.mockImplementation(async () => {
      callOrder.push('createServerSupabaseClient');
      return { mock: true };
    });
    mockGetUserSafely.mockResolvedValue(null);

    const element = await MenuIdentity();
    render(element);

    expect(callOrder).toEqual(['connection', 'createServerSupabaseClient']);
    expect(mockGetEmployeeIdentity).not.toHaveBeenCalled();
    expect(screen.getByText('Not signed in')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/login');
  });

  it('awaits connection() and renders employee identity when authenticated', async () => {
    const callOrder: string[] = [];
    mockConnection.mockImplementation(async () => {
      callOrder.push('connection');
    });
    mockCreateServerSupabaseClient.mockImplementation(async () => {
      callOrder.push('createServerSupabaseClient');
      return { mock: true };
    });
    mockGetUserSafely.mockResolvedValue({
      id: 'user-1',
      email: 'ops@arch.co',
    });
    mockGetEmployeeIdentity.mockResolvedValue({
      fullName: 'Jane Smith',
      role: 'admin',
    });

    const element = await MenuIdentity();
    render(element);

    expect(callOrder).toEqual(['connection', 'createServerSupabaseClient']);
    expect(mockGetEmployeeIdentity).toHaveBeenCalledWith('user-1');
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.getByText('Administrator')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/profile');
  });
});
