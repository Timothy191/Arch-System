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
 * PostgREST schema-cache reload helper.
 *
 * Reloads the PostgREST schema cache (after schema changes made outside
 * migrations) and inspects table columns. Target the local Supabase stack
 * by default; override with SUPABASE_DB_URL for other environments.
 *
 * Usage: node scripts/seeds/pgrst-reload.js
 */
const { Client } = require('pg');

const run = async () => {
  const connectionString = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('Missing SUPABASE_DB_URL or DATABASE_URL');
    process.exitCode = 1;
    return;
  }
  const client = new Client(connectionString);
  try {
    await client.connect();
    console.log('Connected to Supabase DB');

    // Check columns
    const res = await client.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'hourly_loads'
    `);
    console.log('hourly_loads columns:', res.rows.map((r) => r.column_name).join(', '));

    // Reload PostgREST schema cache
    await client.query("NOTIFY pgrst, 'reload schema'");
    console.log('PostgREST schema cache reloaded');
  } catch (err) {
    console.error('Error:', err);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
};

run();
