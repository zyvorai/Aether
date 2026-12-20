// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

const ok = (data: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, error: null }) });

test.describe('UX pass 3', () => {
  test('health states its takeaway and charts restarts from reported counts', async ({ page }) => {
    await page.route(/\/api\/orchestrator\/summary/, (r) => r.fulfill(ok({ healthy: 3, degraded: 1, unhealthy: 1, unknown: 0, circuits_open: 1 })));
    await page.route(/\/api\/orchestrator\/status/, (r) =>
      r.fulfill(
        ok([
          { name: 'web-0', runtime: 'kube', health: 'healthy', circuit: 'closed', restart_count: 0 },
          { name: 'web-2', runtime: 'docker', health: 'unhealthy', circuit: 'open', restart_count: 12 },
        ]),
      ),
    );
    await page.goto('/health-monitor');
    await expect(page.getByTestId('health-takeaway')).toHaveText('3 of 5 workloads healthy; 1 degraded, 1 unhealthy, 1 circuit open.');
    await expect(page.getByTestId('health-restarts')).toContainText('web-2 has restarted 12 times');
  });

  test('audit says there is nothing to verify instead of showing VERIFIED over zero entries', async ({ page }) => {
    await page.route(/\/api\/audit\/verify/, (r) => r.fulfill(ok({ total: 0, verified: 0, tampered: 0, integrity: 'VERIFIED', tampered_events: [] })));
    await page.route(/\/api\/audit(\?|$)/, (r) =>
      r.fulfill(ok({ summary: { total_events: 0, successes: 0, failures: 0, unique_workloads: 0, events_by_action: {} }, recent_events: [] })),
    );
    await page.goto('/audit');
    const panel = page.getByTestId('audit-verify-panel');
    await expect(panel).toContainText('NOTHING TO VERIFY');
    await expect(panel).not.toContainText('VERIFIED');
  });

  test.describe('sign-in on a short phone', () => {
    test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 560 } });
    test('the Sign in button is on the first screen', async ({ page }) => {
      await page.goto('/');
      const button = page.getByTestId('login-gate').getByRole('button', { name: /^sign in/i }).first();
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y + box!.height).toBeLessThanOrEqual(560);
    });
  });
});
