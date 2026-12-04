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

module.exports = {
  rootDir: __dirname,
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/../../jest.setup.ts'],
  transform: {
    '^.+\\.(t|j)sx?$': [
      '@swc/jest',
      {
        jsc: {
          parser: {
            syntax: 'typescript',
            tsx: true,
            decorators: true,
          },
          transform: {
            react: {
              runtime: 'automatic',
            },
          },
        },
      },
    ],
  },
  moduleNameMapper: {
    '^react$': '<rootDir>/../../../../apps/portal/node_modules/react',
    '^react/(.*)$': '<rootDir>/../../../../apps/portal/node_modules/react/$1',
    '^react-dom$': '<rootDir>/../../../../apps/portal/node_modules/react-dom',
    '^react-dom/(.*)$': '<rootDir>/../../../../apps/portal/node_modules/react-dom/$1',
    '^@repo/contract$': '<rootDir>/../../../../packages/contract/src/index.ts',
    '^@repo/contract/(.*)$': '<rootDir>/../../../../packages/contract/src/$1',
    // Workspace packages (@repo/*) resolve through pnpm workspace symlinks;
    // their sources live outside node_modules so SWC transforms them.
  },
};
