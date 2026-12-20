// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useEffect, useState } from 'react';
import { Check, Link2 } from 'lucide-react';

/** Copies the current address, which already carries the page's filters and sort in its query string. */
export default function CopyLinkButton({ testId = 'copy-link', label = 'Copy link' }: { testId?: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const t = window.setTimeout(() => setState('idle'), 2000);
    return () => window.clearTimeout(t);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setState('copied');
    } catch {
      setState('failed');
    }
  }

  return (
    <button type="button" className="btn-quiet" onClick={() => void copy()} title="Copy a link to this view, with its filters" data-testid={testId}>
      {state === 'copied' ? <Check size={14} aria-hidden /> : <Link2 size={14} aria-hidden />}
      {state === 'copied' ? 'Link copied' : state === 'failed' ? 'Copy failed' : label}
      <span className="sr-only" role="status" aria-live="polite">{state === 'copied' ? 'Link copied' : ''}</span>
    </button>
  );
}
