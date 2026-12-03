// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { expect, type Page } from '@playwright/test';

/** A platform that already manages one workload, so the Overview shows more than onboarding. */
export const managedWorkload = {
  name: 'web',
  status: 'running',
  runtime: 'Kubernetes',
  image: 'nginx:latest',
  source: 'aether',
  created_at: '2026-01-02T03:04:05Z',
};

function ok(data: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) };
}

/** The CI server starts empty, where the Overview offers onboarding only. */
export async function mockPopulatedOverview(page: Page) {
  await page.route('**/api/workloads', (route) =>
    route.request().method() === 'GET' ? route.fulfill(ok([managedWorkload])) : route.continue(),
  );
}

/** Minimal overview API mocks so the page renders the same under parallel load. */
export async function mockOverviewApis(page: Page) {
  const handlers: Array<[string, unknown]> = [
    ['**/api/workloads', [managedWorkload]],
    ['**/api/events/summary', { total_events: 0, unacknowledged: 0, critical_unacked: 0 }],
    ['**/api/orchestrator/summary', { healthy: 0, degraded: 0, unhealthy: 0 }],
    ['**/api/backups', []],
    ['**/api/secrets', []],
    ['**/api/events', []],
    ['**/api/cluster/summary', { enabled: false, connected: false, cluster_count: 0, clusters: [] }],
    ['**/api/plugins', []],
    ['**/api/environments', []],
    ['**/api/rbac/keys', []],
  ];

  for (const [pattern, data] of handlers) {
    await page.route(pattern, (route) => route.fulfill(ok(data)));
  }
}

/** Open the Overview's collapsed "More from this fleet" section. */
export async function openExplore(page: Page) {
  const toggle = page.getByTestId('overview-legacy-details-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** Wait until the overview is past its loading and error states, with Explore open. */
export async function waitForOverviewReady(page: Page) {
  await mockOverviewApis(page);
  await page.goto('/');
  await expect(page.getByTestId('command-center-briefing')).toBeVisible({ timeout: 25_000 });
  await openExplore(page);
  await expect(page.getByTestId('overview-platform-quick-link')).toBeVisible({ timeout: 15_000 });
}

/** Click a test id after scrolling it into view (handles duplicate ids via .first()). */
export async function clickTestId(page: Page, id: string) {
  const target = page.getByTestId(id).first();
  await target.scrollIntoViewIfNeeded();
  await target.click();
}

/** Scroll overview quick link into view before visibility/click assertions. */
export async function scrollOverviewQuickLink(page: Page, id: string) {
  const target = page.getByTestId(id).first();
  await target.scrollIntoViewIfNeeded();
  return target;
}
