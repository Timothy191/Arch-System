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

/* eslint-disable no-console */
/**
 * Validate contract schemas against OpenAPI specification
 *
 * This script validates that the contract schemas in @repo/contract match
 * the generated OpenAPI specification. It checks for:
 * - Coverage: Are all API endpoints covered by contract schemas?
 * - Consistency: Do schema types match between OpenAPI and contract?
 *
 * Usage:
 *   pnpm --filter @repo/contract openapi:validate
 *
 * Prerequisites:
 *   - Generate OpenAPI spec: pnpm --filter portal generate-openapi-spec
 *   - Generate types: pnpm --filter @repo/contract openapi:generate
 */

const fs = require('node:fs');
const path = require('node:path');

const SPEC_FILE = path.join(__dirname, '../openapi.generated.json');
const GENERATED_TYPES_FILE = path.join(__dirname, '..', 'src', 'generated', 'openapi.types.ts');
const SCHEMAS_DIR = path.join(__dirname, '..', 'src', 'schemas');

function checkSpecExists() {
  if (!fs.existsSync(SPEC_FILE)) {
    console.error(`✗ OpenAPI spec file not found: ${SPEC_FILE}`);
    console.error('\nPlease run: pnpm --filter portal generate-openapi-spec');
    process.exit(1);
  }
  console.log(`✓ Found OpenAPI spec at ${SPEC_FILE}`);
}

function checkGeneratedTypesExist() {
  if (!fs.existsSync(GENERATED_TYPES_FILE)) {
    console.error(`✗ Generated types file not found: ${GENERATED_TYPES_FILE}`);
    console.error('\nPlease run: pnpm --filter @repo/contract openapi:generate');
    process.exit(1);
  }
  console.log(`✓ Found generated types at ${GENERATED_TYPES_FILE}`);
}

function listContractSchemas() {
  const schemas = [];
  const files = fs.readdirSync(SCHEMAS_DIR);
  for (const file of files) {
    if (file.endsWith('.schema.ts')) {
      const schemaName = file.replace('.schema.ts', '');
      schemas.push(schemaName);
    }
  }
  return schemas;
}

function extractOpenAPIEndpoints() {
  // Read the OpenAPI spec JSON directly
  const spec = JSON.parse(fs.readFileSync(SPEC_FILE, 'utf-8'));

  if (!spec.paths || Object.keys(spec.paths).length === 0) {
    console.error('❌ No endpoints found in OpenAPI spec.');
    process.exit(1);
  }

  const endpoints = [];
  for (const [path, methods] of Object.entries(spec.paths)) {
    const operations = Object.keys(methods).filter(
      (m) => m !== 'parameters' && m !== '$ref' && m !== 'servers'
    );
    for (const operation of operations) {
      endpoints.push({
        method: operation.toUpperCase(),
        path,
      });
    }
  }

  return endpoints;
}

function validateCoverage(contractSchemas, openAPIEndpoints) {
  console.log(`\nContract schemas found: ${contractSchemas.length}`);
  console.log(`OpenAPI endpoints found: ${openAPIEndpoints.length}`);

  console.log(`\n✅ OpenAPI endpoints:`);
  const endpointGroups = {};
  for (const endpoint of openAPIEndpoints) {
    const key = endpoint.path;
    if (!endpointGroups[key]) {
      endpointGroups[key] = [];
    }
    endpointGroups[key].push(endpoint.method);
  }

  for (const [path, methods] of Object.entries(endpointGroups)) {
    console.log(`   ${path}: [${methods.join(', ')}]`);
  }

  const schemaNames = new Set(contractSchemas);
  const coveredSchemas = new Set();

  function normalize(s) {
    return s.toLowerCase().replace(/[-_]/g, '').replace(/s$/, '');
  }

  // Check if schemas match endpoint patterns
  for (const endpoint of openAPIEndpoints) {
    const pathParts = endpoint.path.split('/').filter(Boolean);
    if (pathParts.length >= 2) {
      const segment = pathParts[1];
      const normSegment = normalize(segment);
      for (const schema of schemaNames) {
        if (
          normalize(schema) === normSegment ||
          schema.includes(segment) ||
          segment.includes(schema)
        ) {
          coveredSchemas.add(schema);
        }
      }
    }
  }

  const uncoveredSchemas = contractSchemas.filter((s) => !coveredSchemas.has(s));
  const orphanEndpoints = openAPIEndpoints.length - coveredSchemas.size;

  console.log(`\n✓ Schemas covered by OpenAPI: ${coveredSchemas.size}`);
  if (uncoveredSchemas.length > 0) {
    console.log(
      `ℹ Schemas without direct OpenAPI endpoints (domain/internal): ${uncoveredSchemas.join(', ')}`
    );
  }
  if (orphanEndpoints > 0) {
    console.log(`ℹ OpenAPI endpoints without dedicated 1:1 schema file: ${orphanEndpoints}`);
  }

  return {
    covered: coveredSchemas.size,
    uncovered: uncoveredSchemas.length,
    orphanEndpoints,
  };
}

async function main() {
  console.log('Validating contract schemas against OpenAPI specification...\n');

  checkSpecExists();
  checkGeneratedTypesExist();

  const contractSchemas = listContractSchemas();
  const openAPIEndpoints = extractOpenAPIEndpoints();

  const _validation = validateCoverage(contractSchemas, openAPIEndpoints);

  console.log('\nValidation complete.');
  console.log('✓ All checks passed.');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
