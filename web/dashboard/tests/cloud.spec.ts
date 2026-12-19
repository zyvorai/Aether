// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

test.describe('Cloud views (from Kubernetes node metadata)', () => {
  test('demo API returns a deterministic multi-provider fleet marked as demo', async ({ request }) => {
    const a = await (await request.get('/api/cluster/cloud?demo=1')).json();
    const b = await (await request.get('/api/cluster/cloud?demo=1')).json();
    expect(a.data.source).toBe('demo');
    expect(a.data).toEqual(b.data);
    const providers = new Set(a.data.clusters.map((c: { provider: string }) => c.provider));
    for (const p of ['aws', 'gcp', 'azure', 'openstack', 'vsphere', 'onprem']) expect(providers.has(p)).toBe(true);
  });

  test('overview shows provider totals, charts with text summaries and a region table', async ({ page }) => {
    await page.goto('/cloud?demo=1');
    await expect(page.getByTestId('cloud-source')).toContainText('Demo data');
    await expect(page.getByTestId('cloud-totals')).toContainText('Allocatable vCPU');
    const charts = page.getByTestId('cloud-overview').getByRole('img');
    await expect(charts.first()).toHaveAttribute('aria-label', /Clusters per provider: .*AWS/);
    await expect(page.getByTestId('cloud-region-heat').getByRole('table')).toBeVisible();
    await expect(page.getByTestId('cloud-by-provider')).toContainText('AWS');
    await expect(page.getByTestId('cloud-source')).not.toContainText(/\$|price|cost/i);
  });

  test('cluster tab lists zone spread, flags single-zone workloads and node pools', async ({ page }) => {
    await page.goto('/cloud?demo=1&tab=cluster&cluster=eks-dr-usw2');
    await expect(page.getByTestId('cloud-cluster')).toBeVisible();
    await expect(page.getByTestId('cloud-pools')).toContainText('general');
    await expect(page.getByTestId('cloud-storage')).toContainText('ebs.csi.aws.com');
    await page.goto('/cloud?demo=1&tab=cluster&cluster=gke-prod-euw4');
    await expect(page.getByTestId('cloud-workloads')).toContainText('report-builder');
    await expect(page.getByTestId('cloud-workloads')).toContainText('single zone');
  });

  test('placement lists observations with links', async ({ page }) => {
    await page.goto('/cloud?demo=1&tab=placement');
    const list = page.getByTestId('cloud-placement');
    await expect(list).toContainText('Single-zone workload');
    await expect(list).toContainText('No region label');
    await expect(list.getByRole('link').first()).toHaveAttribute('href', /\/clusters\/browse|\/cloud/);
  });

  test('the page fits 320px without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/cloud?demo=1');
    await expect(page.getByTestId('cloud-totals')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
