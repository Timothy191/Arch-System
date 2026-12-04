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

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJsdoc from 'swagger-jsdoc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Arch-Systems Portal API',
      version: '1.0.0',
      description:
        'API for industrial operations portal - control room, drilling, engineering, access control, and production management',
    },
    servers: [
      {
        url: 'http://localhost:3000',
        description: 'Development server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Supabase JWT authentication token',
        },
      },
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
  },
  apis: [join(__dirname, '../app/api/**/*.ts'), join(__dirname, '../app/api/**/*.js')],
};

try {
  const spec = swaggerJsdoc(options);

  // Write spec to the contract package
  const outputPath = join(__dirname, '../../../packages/contract/openapi.generated.json');
  const formattedJson = `${JSON.stringify(spec, null, 2)}\n`;

  if (!existsSync(outputPath) || readFileSync(outputPath, 'utf8') !== formattedJson) {
    writeFileSync(outputPath, formattedJson);
  }
  console.log(`✅ OpenAPI spec generated at ${outputPath}`);
  console.log(`Total paths: ${Object.keys(spec.paths).length}`);
  console.log(`Total tags: ${spec.tags?.length || 0}`);
} catch (error) {
  console.error('❌ Failed to generate OpenAPI spec:', error);
  process.exit(1);
}
