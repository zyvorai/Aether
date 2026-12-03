// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';
import { openFromSidebar } from './helpers/nav';
import { mockPopulatedOverview } from './helpers/overview';
import { ensureAuthenticated } from './helpers/auth';

test.describe('Phases 181–280 features', () => {
  test.beforeEach(async ({ page }) => {
    await ensureAuthenticated(page);
  });

  test('phase 181: clusters network tab deep link', async ({ page }) => {
    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { authenticated: true, role: 'operator', username: 'admin' } }),
      }),
    );
    await page.route('**/api/cluster/summary', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            enabled: true,
            connected: true,
            cluster_count: 1,
            healthy_clusters: 1,
            clusters: [{ name: 'local', reachable: true }],
          },
        }),
      }),
    );
    await page.route('**/api/cluster/namespaces**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) }),
    );
    await page.route('**/api/cluster/browse**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) }),
    );
    await page.route('**/api/cluster/metrics**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: null }) }),
    );
    await page.route('**/api/server', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {} }) }),
    );
    await page.goto('/clusters?tab=network');
    await expect(page).toHaveURL(/tab=network/, { timeout: 10_000 });
    await expect(page.getByTestId('section-tabs')).toBeVisible({ timeout: 10_000 });
  });

  test('phase 182: overview health monitor quick link', async ({ page }) => {
    await mockPopulatedOverview(page);
    await page.goto('/');
    await openFromSidebar(page, 'Health Monitor');
    await expect(page).toHaveURL(/\/health-monitor/, { timeout: 10_000 });
  });

  test('phase 183: command palette opens policy check', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByPlaceholder('Search pages, workloads, and actions…').fill('policy');
    await page.getByRole('button', { name: 'Open policy check' }).click();
    await expect(page).toHaveURL(/\/policy/, { timeout: 10_000 });
  });








  test('phase 191: metrics cost estimator link', async ({ page }) => {
    await page.route('**/api/metrics', (route) => route.fulfill({ status: 200, body: '# HELP test\n' }));
    await page.route('**/api/server', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { integrations: {} } }) }),
    );
    await page.route('**/api/observability/summary', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            prometheus_configured: false,
            api_http_requests_total: 0,
            migrations_total: 0,
            migration_rollbacks_total: 0,
            workloads_running: {},
          },
        }),
      }),
    );
    await page.route('**/api/cost/chargeback**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            totalMonthlyUsd: 10,
            totalSpotMonthlyUsd: 2,
            tco36MonthsUsd: 360,
            pricingSource: 'aws',
            region: 'us-east-1',
            lines: [],
          },
        }),
      }),
    );
    await page.goto('/metrics/chargeback');
    await page.getByTestId('metrics-cost-estimator-link').click();
    await expect(page).toHaveURL(/\/cost/, { timeout: 10_000 });
  });

  test('phase 192: events critical stat filter', async ({ page }) => {
    await page.route('**/api/events**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [{ title: 'T', message: 'm', severity: 'critical', category: 'health', timestamp: new Date().toISOString() }],
        }),
      }),
    );
    await page.route('**/api/events/summary', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { total_events: 1, unacknowledged: 0, critical_unacked: 1 } }),
      }),
    );
    await page.goto('/events');
    await page.getByRole('button', { name: 'Critical' }).click();
    await expect(page).toHaveURL(/severity=critical/, { timeout: 10_000 });
  });

  test('phase 193: fleet workloads opens cluster source filter', async ({ page }) => {
    await page.route('**/api/cluster/summary', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { enabled: true, connected: true, cluster_count: 1, healthy_clusters: 1, workload_count: 3, clusters: [] },
        }),
      }),
    );
    await page.route('**/api/server', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { integrations: {} } }) }),
    );
    await page.goto('/fleet/overview');
    await page.getByTestId('fleet-workloads-stat').click();
    await expect(page).toHaveURL(/source=cluster/, { timeout: 10_000 });
  });

  test('phase 194: sla health monitor link', async ({ page }) => {
    await page.route('**/api/workloads', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) }),
    );
    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { authenticated: true, role: 'operator', username: 'admin' } }),
      }),
    );
    await page.goto('/sla');
    await page.getByRole('link', { name: 'Open health monitor →' }).click();
    await expect(page).toHaveURL(/\/health-monitor/, { timeout: 10_000 });
  });

  test('phase 195: openapi route search input', async ({ page }) => {
    await page.route('**/api/openapi.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          openapi: '3.0.0',
          info: { title: 'Aether', version: '0.3.0' },
          paths: { '/api/workloads': { get: { summary: 'List workloads' } } },
        }),
      }),
    );
    await page.goto('/openapi');
    await expect(page.getByTestId('openapi-route-search')).toBeVisible({ timeout: 10_000 });
  });

  test('phase 196: overview policy check quick link', async ({ page }) => {
    await mockPopulatedOverview(page);
    await page.goto('/');
    await openFromSidebar(page, 'Policy Check');
    await expect(page).toHaveURL(/\/policy/, { timeout: 10_000 });
  });

  test('phase 197: workloads validate modal testid', async ({ page }) => {
    await page.route('**/api/workloads', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) }),
    );
    await page.goto('/workloads?validate=1');
    await expect(page.getByTestId('workloads-validate-modal')).toBeVisible({ timeout: 10_000 });
  });

  test('phase 198: command palette opens dependencies', async ({ page }) => {
    await page.route('**/api/dependencies', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            nodes: [],
            edges: [],
            startup_order: [],
            issues: [],
            stats: { total_workloads: 0, total_edges: 0, root_workloads: 0, leaf_workloads: 0, max_depth: 0, has_cycles: false },
          },
        }),
      }),
    );
    await page.goto('/');
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByPlaceholder('Search pages, workloads, and actions…').fill('deps');
    await page.getByRole('button', { name: 'Open dependencies graph' }).click();
    await expect(page).toHaveURL(/\/deps/, { timeout: 10_000 });
  });
});
