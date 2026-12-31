// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import { askConfirm, refreshMacOSOfflineCache, syncMacOSTray } from './macosBridge';

describe('macOS offline cache', () => {
  afterEach(() => vi.unstubAllGlobals());

  const browser = (tauri: boolean) => {
    const posted = vi.fn(async () => new Response('{"success":true,"data":null,"error":null}'));
    vi.stubGlobal('fetch', posted);
    vi.stubGlobal('sessionStorage', { getItem: () => null });
    vi.stubGlobal('localStorage', { getItem: () => null });
    vi.stubGlobal('window', tauri ? { __TAURI__: { core: { invoke: async () => {} } } } : {});
    return posted;
  };

  it('writes nothing when a browser only looks at the Overview', async () => {
    const posted = browser(false);
    await refreshMacOSOfflineCache();
    expect(posted).not.toHaveBeenCalled();
  });

  it('is still refreshed by the macOS app', async () => {
    const posted = browser(true);
    await refreshMacOSOfflineCache();
    expect(posted).toHaveBeenCalledTimes(1);
  });
});

describe('macOS confirmations', () => {
  afterEach(() => vi.unstubAllGlobals());

  const shell = (invoke: (cmd: string, args?: object) => Promise<unknown>) =>
    vi.stubGlobal('window', { __TAURI__: { core: { invoke } }, confirm: () => true });

  it('uses the browser dialog outside the app', async () => {
    vi.stubGlobal('window', { confirm: () => false });
    expect(await askConfirm('Delete?')).toBe(false);
  });

  it('proceeds only on an explicit yes from the shell', async () => {
    shell(async () => true);
    expect(await askConfirm('Delete?')).toBe(true);
    shell(async () => undefined);
    expect(await askConfirm('Delete?')).toBe(false);
    shell(async () => {
      throw new Error('not allowed');
    });
    expect(await askConfirm('Delete?')).toBe(false);
  });

  it('sends the tray one update that keeps the issue count', async () => {
    const invoke = vi.fn(async () => undefined);
    shell(invoke);
    await syncMacOSTray(90, 3, '▁▂');
    expect(invoke.mock.calls).toEqual([
      ['tray_health_update', { fleet_health_pct: 90, issues: 3, sparkline: '▁▂' }],
    ]);
  });
});
