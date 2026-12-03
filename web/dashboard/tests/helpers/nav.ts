// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { expect, type Page } from '@playwright/test';

/** Open a page the way a user does from anywhere: filter the sidebar and follow its link. */
export async function openFromSidebar(page: Page, label: string) {
  const sidebar = page.getByRole('complementary', { name: 'Aether navigation' });
  await sidebar.getByRole('searchbox', { name: 'Filter navigation' }).fill(label);
  const link = sidebar.getByRole('link', { name: new RegExp(`^${label}`) }).first();
  await expect(link).toBeVisible({ timeout: 10_000 });
  await link.click();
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
