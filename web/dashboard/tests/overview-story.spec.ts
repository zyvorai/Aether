// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

const ok = (data: unknown) => ({ success: true, data, error: null });

test.describe('Overview story', () => {
  test('the hero names the workloads to start with and the charts state their takeaway', async ({ page }) => {
    const now = Date.now();
    const wl = [
      { name: 'api', runtime: 'podman', image: 'i', status: 'Running', created_at: new Date(now).toISOString() },
      { name: 'db', runtime: 'podman', image: 'i', status: 'Failed', created_at: new Date(now).toISOString() },
      { name: 'cache', runtime: 'podman', image: 'i', status: 'Degraded', created_at: new Date(now).toISOString() },
    ];
    const ev = Array.from({ length: 6 }, (_, i) => ({ id: i, timestamp: new Date(now - i * 3_600_000).toISOString(), severity: i === 0 ? 'critical' : 'info', category: 'c', title: `e${i}`, message: 'm', source: 's', workload: null, acknowledged: false }));
    await page.route('**/api/workloads', (r) => r.fulfill({ json: ok(wl) }));
    await page.route('**/api/events', (r) => r.fulfill({ json: ok(ev) }));
    await page.goto('/');

    const problems = page.getByTestId('fleet-hero-problems');
    await expect(problems).toBeVisible();
    await expect(problems).toContainText('db');
    await expect(problems).toContainText('failing');
    await expect(problems).toContainText('cache');
    await problems.getByRole('button', { name: /db/ }).click();
    await expect(page).toHaveURL(/\/workloads\?.*q=db/);

    await page.goto('/');
    await expect(page.getByTestId('severity-takeaway')).toContainText('1 of 6 events (17%) were critical.');
  });
});
