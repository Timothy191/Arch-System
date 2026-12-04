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

// Jest 30 defaults NODE_ENV to 'production' in workers, which makes React load
// the production build where React.act is stripped. That breaks
// @testing-library/react's act-compat shim (react-dom/test-utils act delegates
// to React.act). Setting NODE_ENV=test here selects the React development build
// that exports act. Must run via setupFiles (before setupFilesAfterEnv and any
// test module requires react).
if (process.env.NODE_ENV !== 'test') {
  (process.env as { NODE_ENV?: string }).NODE_ENV = 'test';
}
