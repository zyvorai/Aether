// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

const ok = (data: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, error: null }) });

const event = { id: 1, timestamp: '2026-01-01T00:00:00+00:00', action: 'Deploy', workload: 'web', runtime: null, result: 'Success', message: 'ok' };
const summary = { total_events: 1, successes: 1, failures: 0, unique_workloads: 1, events_by_action: { DEPLOY: 1 } };

test.describe('audit entries from another build', () => {
  test('states how many entries could not be read and does not claim VERIFIED', async ({ page }) => {
    await page.route(/\/api\/audit\/verify/, (r) =>
      r.fulfill(ok({ total: 1, verified: 1, tampered: 0, unreadable_entries: 2, integrity: 'INCOMPLETE', tampered_events: [] })),
    );
    await page.route(/\/api\/audit(\?|$)/, (r) => r.fulfill(ok({ summary, recent_events: [event], unreadable_entries: 2 })));
    await page.goto('/audit');
    await expect(page.getByTestId('audit-unreadable-notice')).toContainText(
      '2 entries written by a newer or different build could not be read',
    );
    const panel = page.getByTestId('audit-verify-panel');
    await expect(panel).toContainText('INCOMPLETE');
    await expect(panel).toContainText('2 unreadable entries were not checked');
    await expect(panel.getByText('VERIFIED', { exact: true })).toHaveCount(0);
  });

  test('no notice when every entry was readable', async ({ page }) => {
    await page.route(/\/api\/audit\/verify/, (r) =>
      r.fulfill(ok({ total: 1, verified: 1, tampered: 0, unreadable_entries: 0, integrity: 'VERIFIED', tampered_events: [] })),
    );
    await page.route(/\/api\/audit(\?|$)/, (r) => r.fulfill(ok({ summary, recent_events: [event], unreadable_entries: 0 })));
    await page.goto('/audit');
    await expect(page.getByTestId('audit-verify-panel')).toContainText('VERIFIED');
    await expect(page.getByTestId('audit-unreadable-notice')).toHaveCount(0);
  });
});
