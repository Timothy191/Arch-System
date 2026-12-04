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

export interface ServiceHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  latencyMs: number;
  error?: string;
}

export interface ApiResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  latencyMs: number;
  services: Record<string, ServiceHealth>;
}

/**
 * Creates a standardized API response with fallback logic.
 *
 * @param serviceHealth - Health status of each service
 * @param options - Configuration options
 * @returns Standardized API response
 */
export function createApiResponse(
  serviceHealth: Record<string, ServiceHealth>,
  options: {
    defaultStatus?: 'healthy' | 'degraded' | 'unhealthy';
    defaultLatency?: number;
    httpStatus?: number;
  } = {}
): ApiResponse {
  const {
    defaultStatus = 'healthy',
    defaultLatency = 100,
    httpStatus: _httpStatus = 200,
  } = options;

  const services = Object.fromEntries(
    Object.entries(serviceHealth).map(([name, health]) => [name, health])
  );

  return {
    status: defaultStatus,
    timestamp: new Date().toISOString(),
    latencyMs: defaultLatency,
    services,
  };
}
