// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useCallback, useState, type KeyboardEvent } from 'react';
import { nextCursor } from '../../utils/viz';

/**
 * One tab stop per chart: the arrow keys move a cursor over its marks and the
 * chart prints the active mark as text. Hover moves the same cursor, so mouse
 * and keyboard users read the same tooltip.
 */
export function useCursor(count: number) {
  const [active, setActive] = useState<number | null>(null);
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const next = nextCursor(e.key, active ?? -1, count);
      if (next === null) {
        if (e.key === 'Escape') setActive(null);
        return;
      }
      e.preventDefault();
      setActive(next);
    },
    [active, count],
  );
  return {
    active: active !== null && active < count ? active : null,
    set: setActive,
    clear: () => setActive(null),
    onKeyDown,
  };
}
