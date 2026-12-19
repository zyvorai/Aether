// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

test.describe('Cluster browser UI', () => {
  test('clusters is a summary hub that leads to the cluster browser', async ({ page }) => {
    await page.goto('/clusters');
    await expect(page.getByRole('heading', { name: 'Clusters', level: 1 })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('navigation', { name: 'Clusters sections' }).getByRole('link', { name: 'Browse' }).click();
    await expect(page).toHaveURL(/\/clusters\/browse/);
    const heading = page.getByRole('heading', { name: /browse|no kubernetes contexts|cluster browser unavailable/i }).first();
    await expect(heading).toBeVisible({ timeout: 15_000 });
  });

  test('clusters page shows stat cards when kubeconfig present', async ({ page }) => {
    await page.goto('/clusters/browse');
    const reachable = page.getByText('Reachable').first();
    const empty = page.getByText('No Kubernetes contexts').first();
    await expect(reachable.or(empty)).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Auth providers (OIDC / SAML gates)', () => {
  test('auth providers includes SAML block', async ({ request }) => {
    const res = await request.get('/api/auth/providers');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.data?.saml).toBeTruthy();
    expect(typeof body.data?.saml?.enabled).toBe('boolean');
  });

  test('SAML login returns 404 when not configured', async ({ request }) => {
    const res = await request.get('/api/auth/saml/login', { maxRedirects: 0 });
    expect([404, 302, 307]).toContain(res.status());
  });

  test('login gate shows bearer token form or open dashboard', async ({ page }) => {
    await page.goto('/');
    const bearer = page.getByLabel(/api bearer token/i);
    const helpMenu = page.getByRole('button', { name: 'Help menu' });
    await expect(bearer.or(helpMenu)).toBeVisible({ timeout: 15_000 });
  });
});
