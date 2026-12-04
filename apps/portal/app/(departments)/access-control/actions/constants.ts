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

/**
 * Canonical Emergency Muster Stations for the Access Control department.
 * Kept in a dedicated constants module so Server Action tests that mock
 * `./shared` do not accidentally erase station metadata.
 */
export const CANONICAL_MUSTER_STATIONS = [
  {
    id: 'STA-ENG',
    name: 'Engineering Department',
    location: 'Engineering Office & Workshop Plaza',
    targetZone: 'Engineering & Maintenance Yard',
  },
  {
    id: 'STA-OFF',
    name: 'Office Department',
    location: 'Administration Complex',
    targetZone: 'Administration Offices',
  },
  {
    id: 'STA-PROD',
    name: 'Production & Logistics Department',
    location: 'Main Gate & Pit Surface',
    targetZone: 'Production & Logistics Assembly',
  },
] as const;
