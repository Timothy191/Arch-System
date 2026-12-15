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

// Integration tests talk to a real Redis instead of the fakes the unit suites
// install. They are skipped unless REDIS_INTEGRATION=1 and run separately
// (`pnpm test:integration`, CI job `redis-integration`) so the unit run never
// needs a server.
module.exports = {
  testEnvironment: 'node',
  testTimeout: 20000,
  transform: {
    '^.+\\.tsx?$': ['@swc/jest'],
  },
  testMatch: ['<rootDir>/tests/integration/**/*.test.ts'],
};
