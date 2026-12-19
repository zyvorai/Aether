// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { expect, type Page } from '@playwright/test';

/**
 * Open a page the way a user does from anywhere: open the top-bar section tabs
 * one by one and follow the page's link in the panel that lists it.
 * `label` is the page's name in the menu (the link text before its description).
 */
export async function openFromNav(page: Page, label: string) {
  const tabs = page.getByRole('list', { name: 'Sections' }).getByRole('button');
  const panel = page.locator('#section-panel');
  const name = new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const count = await tabs.count();
  for (let i = 0; i < count; i++) {
    await tabs.nth(i).click();
    await expect(panel).toBeVisible();
    // Top-level pages only: a page's sub-pages are nested lists and would match "Platform" for "Platform summary".
    const link = panel.locator('li:not(li li) > a').filter({ hasText: name }).first();
    if ((await link.count()) > 0) {
      await link.click();
      return;
    }
  }
  throw new Error(`No page named "${label}" in the top navigation`);
}

/** Follow a link in a page's workload context banner, expanding "+N more" if it is folded away. */
export async function followContextLink(page: Page, prefix: string, testId: string) {
  const link = page.getByTestId(testId);
  const more = page.getByTestId(`${prefix}-links-more`);
  await expect(link.or(more).first()).toBeVisible({ timeout: 10_000 });
  if (!(await link.isVisible())) {
    await more.click();
  }
  await link.click();
}
