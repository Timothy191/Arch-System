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

import { connection } from 'next/server';
import {
  getDepartmentsForCardStudio,
  getEmployeeCardProfiles,
  getFleetAndVehicleBadgeProfiles,
  getNeo300PrinterStatus,
  getRecentNeo300Jobs,
} from './actions';
import { Neo300PrintStudio } from './Neo300PrintStudio';

const RECENT_PRINT_JOB_LIMIT = 15;

export default async function PrintCardsPage() {
  await connection();
  const [printer, employees, jobs, departments, fleetBadges] = await Promise.all([
    getNeo300PrinterStatus(),
    getEmployeeCardProfiles(),
    getRecentNeo300Jobs(RECENT_PRINT_JOB_LIMIT),
    getDepartmentsForCardStudio(),
    getFleetAndVehicleBadgeProfiles(),
  ]);

  return (
    <Neo300PrintStudio
      initialPrinter={printer}
      initialEmployees={employees}
      initialJobs={jobs}
      departments={departments}
      initialFleetBadges={fleetBadges}
    />
  );
}
