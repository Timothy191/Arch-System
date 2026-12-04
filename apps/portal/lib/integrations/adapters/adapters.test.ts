/**
 * @jest-environment node
 */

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
import { checkGrafanaHealth, listApprovedDashboards } from './grafana';
import { checkPrometheusHealth, queryPrometheus } from './prometheus';

describe('Grafana & Prometheus bounded read-only adapters', () => {
  it('blocks SSRF against private/loopback URLs in Grafana adapter', async () => {
    await expect(checkGrafanaHealth('http://127.0.0.1:3000', 'token')).rejects.toThrow();
    await expect(
      listApprovedDashboards({ baseUrl: 'http://169.254.169.254', apiKey: 'token' })
    ).rejects.toThrow();
  });

  it('blocks SSRF and non-allowlisted metrics in Prometheus adapter', async () => {
    await expect(checkPrometheusHealth('http://localhost:9090')).rejects.toThrow();
    await expect(
      queryPrometheus({ baseUrl: 'https://prometheus.example.com', metric: 'arbitrary_promql{}' })
    ).rejects.toThrow('Metric is not allowlisted');
  });
});
