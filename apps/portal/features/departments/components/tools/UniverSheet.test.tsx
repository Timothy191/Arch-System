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

import { render, waitFor } from '@testing-library/react';
import UniverSheet from './UniverSheet';

jest.mock('@univerjs/presets', () => ({
  createUniver: jest.fn(() => ({
    univerAPI: {
      createWorkbook: jest.fn(() => ({ id: 'mock-workbook' })),
      dispose: jest.fn(),
    },
  })),
  LocaleType: { EN_US: 'en-US' },
  mergeLocales: jest.fn((locales) => locales),
}));

jest.mock('@univerjs/preset-sheets-core', () => ({
  UniverSheetsCorePreset: jest.fn((config) => ({
    name: 'sheets-core',
    ...config,
  })),
}));

jest.mock(
  '@univerjs/preset-sheets-core/locales/en-US',
  () => ({
    __esModule: true,
    default: { enUS: true },
  }),
  { virtual: true }
);

jest.mock('@univerjs/preset-sheets-core/lib/index.css', () => ({}), {
  virtual: true,
});

describe('UniverSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders a container div', () => {
    const { container } = render(<UniverSheet id="test-sheet" />);
    const div = container.querySelector('#test-sheet');
    expect(div).toBeInTheDocument();
  });

  it('calls onReady with the workbook when ready', async () => {
    const onReady = jest.fn();
    const { createUniver } = jest.requireMock('@univerjs/presets');
    const mockWorkbook = { id: 'test-workbook' };

    createUniver.mockReturnValue({
      univerAPI: {
        createWorkbook: jest.fn(() => mockWorkbook),
        dispose: jest.fn(),
      },
    });

    render(<UniverSheet onReady={onReady} />);

    await waitFor(() => {
      expect(onReady).toHaveBeenCalledWith(mockWorkbook);
    });
  });

  it('disposes the univerAPI on unmount', async () => {
    const { createUniver } = jest.requireMock('@univerjs/presets');
    const dispose = jest.fn();

    createUniver.mockReturnValue({
      univerAPI: {
        createWorkbook: jest.fn(),
        dispose,
      },
    });

    const { unmount } = render(<UniverSheet />);

    await waitFor(() => {
      expect(createUniver).toHaveBeenCalled();
    });

    unmount();

    expect(dispose).toHaveBeenCalled();
  });

  it('does not create a Univer instance if unmounted before dynamic imports resolve', async () => {
    const { createUniver } = jest.requireMock('@univerjs/presets');
    const dispose = jest.fn();

    createUniver.mockReturnValue({
      univerAPI: {
        createWorkbook: jest.fn(),
        dispose,
      },
    });

    const { unmount } = render(<UniverSheet />);
    unmount();

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(createUniver).not.toHaveBeenCalled();
    expect(dispose).not.toHaveBeenCalled();
  });
});
