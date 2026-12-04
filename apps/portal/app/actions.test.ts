/**
 * @jest-environment node
 */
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

import { generateMonthlyReport, logout, speculativeEmbedShiftLog } from './actions';

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

jest.mock('@react-pdf/renderer', () => {
  const React = require('react');
  const createMockComponent = (name: string) => {
    const MockComp = (props: any) => React.createElement(name, props, props.children);
    MockComp.displayName = name;
    return MockComp;
  };
  return {
    pdf: jest.fn().mockImplementation(() => ({
      toBuffer: jest.fn().mockResolvedValue(Buffer.from('mock-pdf-content')),
    })),
    StyleSheet: {
      create: jest.fn().mockImplementation((styles) => styles),
    },
    Document: createMockComponent('Document'),
    Page: createMockComponent('Page'),
    Text: createMockComponent('Text'),
    View: createMockComponent('View'),
  };
});

jest.mock('next/navigation', () => ({
  redirect: jest.fn().mockImplementation(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

jest.mock('@repo/utils/inngest', () => ({
  inngest: {
    send: jest.fn().mockResolvedValue({}),
  },
  aiGenerateEmbeddingEvent: 'ai/generate-embedding',
}));

const { createServerSupabaseClient } = jest.requireMock('@repo/supabase/server');

const { inngest } = jest.requireMock('@repo/utils/inngest');

describe('actions', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('logout', () => {
    it('calls signOut and redirects to /login', async () => {
      const signOut = jest.fn().mockResolvedValue({});
      createServerSupabaseClient.mockResolvedValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'emp-1', department_id: 'dept-1' },
                error: null,
              }),
            }),
          }),
        }),
        auth: { signOut },
      });

      await expect(logout()).rejects.toThrow('NEXT_REDIRECT');
      expect(signOut).toHaveBeenCalledTimes(1);
    });
  });

  describe('speculativeEmbedShiftLog', () => {
    it('returns unauthorized error result if user is not authenticated', async () => {
      createServerSupabaseClient.mockResolvedValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'emp-1', department_id: 'dept-1' },
                error: null,
              }),
            }),
          }),
        }),
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: null } }),
        },
      });

      const res = await speculativeEmbedShiftLog('test shift log note');
      expect(res.success).toBe(false);
      expect(res.error).toBe('Unauthorized');
      expect(res.code).toBe('AUTH_ERROR');
      expect(inngest.send).not.toHaveBeenCalled();
    });

    it('does not generate embedding if text is empty', async () => {
      createServerSupabaseClient.mockResolvedValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'emp-1', department_id: 'dept-1' },
                error: null,
              }),
            }),
          }),
        }),
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: { id: 'user-123' } },
          }),
        },
      });

      const res = await speculativeEmbedShiftLog('');
      expect(res.success).toBe(true);
      expect(res.data?.queued).toBe(false);
      expect(inngest.send).not.toHaveBeenCalled();
    });

    it('generates embedding for valid text when user is authenticated', async () => {
      createServerSupabaseClient.mockResolvedValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'emp-1', department_id: 'dept-1' },
                error: null,
              }),
            }),
          }),
        }),
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: { id: 'user-123' } },
          }),
        },
      });

      const res = await speculativeEmbedShiftLog('valid log entry');
      expect(res.success).toBe(true);
      expect(res.data?.queued).toBe(true);
      expect(inngest.send).toHaveBeenCalledWith({
        name: 'ai/generate-embedding',
        data: {
          text: 'valid log entry',
          userId: 'user-123',
        },
      });
    });
  });

  describe('generateMonthlyReport', () => {
    it('returns unauthorized error if user is not authenticated', async () => {
      createServerSupabaseClient.mockResolvedValue({
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { id: 'emp-1', department_id: 'dept-1' },
                error: null,
              }),
            }),
          }),
        }),
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: null } }),
        },
      });

      const res = await generateMonthlyReport({ title: 'Test' });
      expect(res.success).toBe(false);
      expect(res.error).toBe('Unauthorized');
      expect(res.code).toBe('AUTH_ERROR');
    });

    it('returns forbidden error if user is not admin or manager', async () => {
      const mockSingle = jest.fn().mockResolvedValue({
        data: { role: 'operator', department_id: 'dept-1' },
        error: null,
      });
      const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });

      createServerSupabaseClient.mockResolvedValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: { id: 'user-123' } },
          }),
        },
        from: jest.fn().mockReturnValue({ select: mockSelect }),
      } as any);

      const res = await generateMonthlyReport({ title: 'Test' });
      expect(res.success).toBe(false);
      expect(res.code).toBe('FORBIDDEN_ERROR');
    });

    it('generates report and returns signed URL for authorized users', async () => {
      const mockSingle = jest.fn().mockResolvedValue({
        data: { role: 'admin', department_id: 'dept-1' },
        error: null,
      });
      const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });

      const mockUpload = jest.fn().mockResolvedValue({ data: {}, error: null });
      const mockCreateSignedUrl = jest.fn().mockResolvedValue({
        data: { signedUrl: 'http://signed-url' },
        error: null,
      });

      const mockStorage = {
        from: jest.fn().mockReturnValue({
          upload: mockUpload,
          createSignedUrl: mockCreateSignedUrl,
        }),
      };

      createServerSupabaseClient.mockResolvedValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: { id: 'user-123' } },
          }),
        },
        from: jest.fn().mockReturnValue({ select: mockSelect }),
        storage: mockStorage,
      } as any);

      const res = await generateMonthlyReport({ title: 'Test' }, 'dept-1');

      expect(res.success).toBe(true);
      expect(res.url).toBe('http://signed-url');
      expect(mockUpload).toHaveBeenCalled();
      expect(mockCreateSignedUrl).toHaveBeenCalled();
    });
  });
});
