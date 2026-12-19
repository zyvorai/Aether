// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { test, expect } from './fixtures';

test.describe('AI smoke', () => {
  test('assistant agents API', async ({ request }) => {
    const res = await request.get('/api/assistant/agents');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });

  test('assistant providers status', async ({ request }) => {
    const res = await request.get('/api/assistant/providers/status');
    expect(res.ok()).toBeTruthy();
  });

  test('assistant insights', async ({ request }) => {
    const res = await request.get('/api/assistant/insights');
    expect(res.ok()).toBeTruthy();
  });

  test('deprecated copilot chat alias', async ({ request }) => {
    const res = await request.post('/api/copilot/chat', {
      data: { message: 'list workloads' },
      failOnStatusCode: false,
    });
    expect(res.headers()['deprecation']).toBeDefined();
    // 200 when LLM reachable; 5xx when provider rate-limits or is offline
    expect([200, 500, 502, 503, 504]).toContain(res.status());
  });

  test('assistant marketplace', async ({ request }) => {
    const res = await request.get('/api/assistant/marketplace');
    expect(res.ok()).toBeTruthy();
  });
});
