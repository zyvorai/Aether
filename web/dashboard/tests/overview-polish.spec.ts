// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

const ok = (data: unknown) => ({ success: true, data, error: null });
const now = Date.now();
const iso = (min: number) => new Date(now - min * 60_000).toISOString();
const wl = [
  { name: 'api', runtime: 'podman', image: 'img:1', status: 'Running', created_at: iso(60) },
  { name: 'db', runtime: 'podman', image: 'img:2', status: 'Failed', created_at: iso(60 * 30) },
  { name: 'cache', runtime: 'podman', image: 'img:3', status: 'Degraded', created_at: iso(60 * 24 * 5) },
  { name: 'zed', runtime: 'podman', image: 'img:4', status: 'Running', created_at: iso(5) },
];
const change = (min: number, kind: string) => ({ at: iso(min), workload: 'api', kind, level: 'info', title: `${kind} ${min}`, detail: '', actor: 'ops', revision: 1, incident: null, fields: [] });
const feed = (changes: unknown[]) => ok({ changes, unavailable: [], truncated: false, total: changes.length, since: '', until: '' });

test.describe('Overview and Workloads polish', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/workloads', (r) => r.fulfill({ json: ok(wl) }));
  });

  test('counts the fleet once: no state bar and no duplicate Running or attention tiles', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('overview-fleet-hero')).toBeVisible();
    await expect(page.getByTestId('overview-fleet-shape')).toHaveCount(0);
    await expect(page.getByTestId('overview-kpi-workloads')).toBeVisible();
    await expect(page.getByTestId('overview-kpi-running')).toHaveCount(0);
    await expect(page.getByTestId('overview-kpi-attention')).toHaveCount(0);
  });

  test('the briefing does not ask to connect workloads when workloads are listed', async ({ page }) => {
    await page.route('**/api/command-center/briefing', (r) =>
      r.fulfill({ json: ok({ generated_at: iso(0), greeting: 'Hello', fleet_health_pct: null, fleet: { total: 0, running: 0, unhealthy: 0, stopped: 0, unknown: 0 }, issues: [], potential_savings_usd: 0, migration_opportunities: 0, capacity_risks: [] }) }),
    );
    await page.goto('/');
    const b = page.getByTestId('command-center-briefing');
    await expect(b).toBeVisible();
    await expect(b).toContainText('4 workloads are listed, but none has a health check yet');
    await expect(b).not.toContainText('Connect workloads');
  });

  test('says what changed since the last visit, and marks deploy days on the incident chart', async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('aether_overview_last_visit', String(t)), now - 2 * 3_600_000);
    await page.route('**/api/changes**', (r) => r.fulfill({ json: feed([change(30, 'deploy'), change(20, 'incident'), change(60 * 10, 'deploy'), change(60 * 24 * 3, 'deploy')]) }));
    await page.goto('/');
    const strip = page.getByTestId('overview-since-visit');
    await expect(strip).toContainText('1 deploy, 1 incident');
    await expect(page.getByTestId('trend-incidents')).toContainText('a day with a deploy');
    await expect(page.getByTestId('overview-kbd-hint')).toContainText('all shortcuts');
  });

  test('shows no since-last-visit strip on a first visit', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('overview-fleet-hero')).toBeVisible();
    await expect(page.getByTestId('overview-since-visit')).toHaveCount(0);
  });

  test('Workloads lists problems first, has an Age column and no Image column, and the sort is in the URL', async ({ page }) => {
    await page.goto('/workloads');
    const rows = page.getByRole('row');
    await expect(rows.nth(1)).toContainText('db');
    await expect(rows.nth(2)).toContainText('cache');
    await expect(page.getByRole('columnheader', { name: /^Age/ })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Image' })).toHaveCount(0);
    await expect(rows.nth(1)).toContainText('img:2');
    await page.getByTestId('workloads-sort').selectOption('name');
    await expect(page).toHaveURL(/sort=name/);
    await expect(page.getByRole('row').nth(1)).toContainText('api');
    await page.getByTestId('workloads-sort').selectOption('newest');
    await expect(page.getByRole('row').nth(1)).toContainText('zed');
  });

  test('Copy link puts the filtered address on the clipboard', async ({ page }) => {
    await page.goto('/workloads?status=attention&sort=oldest');
    await page.getByTestId('workloads-copy-link').click();
    await expect(page.getByTestId('workloads-copy-link')).toContainText('Link copied');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain('status=attention');
    expect(text).toContain('sort=oldest');
  });

  test('reduced motion stops the entrance animations', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const tile = page.locator('.fleet-heat-tile').first();
    await expect(tile).toBeVisible();
    const dur = await tile.evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));
    expect(dur).toBeLessThan(0.01);
  });

  test('Cloud names its source once', async ({ page }) => {
    await page.goto('/cloud');
    await expect(page.getByTestId('cloud-page')).toBeVisible();
    const n = await page.getByText('From Kubernetes node metadata').count();
    const sub = await page.getByText(/read from Kubernetes node metadata/).count();
    expect(n).toBe(1);
    expect(sub).toBe(0);
  });
});
