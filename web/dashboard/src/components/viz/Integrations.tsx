// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';
import { ExternalLink } from 'lucide-react';
import { DOCS_BASE, INTEGRATION_NOTE, pick, type Integration } from '../../config/integrations';
import { ICON_PATHS } from '../../config/integrationIcons';

function Mark({ item }: { item: Integration }) {
  const d = item.icon ? ICON_PATHS[item.icon] : undefined;
  if (!d) {
    // No mark available: a neutral monogram, never a stand-in for someone's logo.
    return (
      <span className="integration-mono" aria-hidden>
        {item.name.slice(0, 1)}
      </span>
    );
  }
  return (
    <svg className="integration-mark" viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d={d} fill="currentColor" />
    </svg>
  );
}

/**
 * "Works with" strip. Each chip carries the product name as text, so the logo is
 * decoration. Chips link to the repository doc that covers them when there is one.
 */
export default function Integrations({ ids, title = 'Works with', testId = 'integrations' }: { ids?: readonly string[]; title?: string; testId?: string }) {
  const items = pick(ids);
  return (
    <section className="glass p-5 integrations" aria-labelledby={`${testId}-title`} data-testid={testId}>
      <h2 id={`${testId}-title`} className="text-base font-semibold text-foreground">
        {title}
      </h2>
      <ul className="integration-list">
        {items.map((it) => {
          const inner = (
            <>
              <Mark item={it} />
              <span>{it.name}</span>
              {it.doc ? <ExternalLink className="integration-ext" aria-hidden /> : null}
            </>
          );
          return (
            <li key={it.id}>
              {it.doc ? (
                <a className="integration-chip viz-focus" href={`${DOCS_BASE}${it.doc}`} target="_blank" rel="noopener noreferrer" aria-label={`${it.name}, opens the documentation`}>
                  {inner}
                </a>
              ) : (
                <span className="integration-chip">{inner}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="viz-note">{INTEGRATION_NOTE}</p>
    </section>
  );
}
