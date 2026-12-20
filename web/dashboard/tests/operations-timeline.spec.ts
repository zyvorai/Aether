// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

const feed = (changes: unknown[]) => ({
  success: true,
  data: { changes, unavailable: [], truncated: false, total: changes.length },
  error: null,
});

test.describe('Operations: what changed', () => {
  test('plots the timeline and the by-kind bars when changes exist', async ({ page }) => {
    const now = Date.now();
    const at = (min: number) => new Date(now - min * 60_000).toISOString();
    await page.route('**/api/changes**', (route) =>
      route.fulfill({
        json: feed([
          { at: at(90), workload: 'web', kind: 'deploy', level: 'info', title: 'deploy revision 1 on podman', detail: '', actor: 'ops', revision: 1, incident: null, fields: [] },
          { at: at(40), workload: 'web', kind: 'incident', level: 'critical', title: 'web unhealthy', detail: '', actor: null, revision: null, incident: null, fields: [] },
          { at: at(10), workload: 'web', kind: 'operation', level: 'warning', title: 'stop success', detail: '', actor: null, revision: null, incident: null, fields: [] },
        ]),
      }),
    );
    await page.goto('/operations?tab=changes');
    const charts = page.getByTestId('changes-charts');
    await expect(charts).toBeVisible();
    await expect(charts.getByRole('img', { name: /Changes in this window: 3 items/ })).toBeVisible();
    const bars = charts.getByRole('list', { name: /Changes by kind: .*deploy 1/ });
    await bars.focus();
    await page.keyboard.press('ArrowDown');
    await expect(charts).toContainText(/of 3 \(\d+%\)/);
  });

  test('says why there is no timeline when nothing was recorded', async ({ page }) => {
    await page.route('**/api/changes**', (route) => route.fulfill({ json: feed([]) }));
    await page.goto('/operations?tab=changes');
    await expect(page.getByTestId('changes-timeline-empty')).toContainText('no changes were recorded');
    await expect(page.getByTestId('changes-charts')).toHaveCount(0);
  });
});
