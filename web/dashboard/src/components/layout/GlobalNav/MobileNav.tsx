// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { ChevronDown, X } from 'lucide-react';
import type { AppView } from '../../../types/api';
import { buildNavTree, getSectionId, type NavSectionId } from '../../../utils/navSections';
import styles from './GlobalNav.module.css';

const TREE = buildNavTree();

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** The phone and tablet navigation: the same sections as the top bar, as a list. */
export default function MobileNav({
  currentView,
  onNavigate,
  onClose,
}: {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<NavSectionId | null>(getSectionId(currentView));
  return (
    <div className={styles.sheet}>
      <div className={styles.sheetHead}>
        <span>Navigation</span>
        <button type="button" className={styles.icon} aria-label="Close navigation" onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </div>
      <nav aria-label="Primary" className={styles.sheetBody}>
        {TREE.map((section) => (
          <div key={section.id}>
            <button
              type="button"
              className={styles.sheetSection}
              aria-expanded={open === section.id}
              onClick={() => setOpen(open === section.id ? null : section.id)}
            >
              {section.label}
              <ChevronDown size={16} aria-hidden data-open={open === section.id ? 'true' : undefined} />
            </button>
            {open === section.id ? (
              <ul className={styles.sheetList}>
                {section.items.map((item) => (
                  <li key={item.view}>
                    <Link
                      to={item.path}
                      aria-current={currentView === item.view ? 'page' : undefined}
                      onClick={(event) => {
                        if (!isPlainClick(event)) return;
                        event.preventDefault();
                        onNavigate(item.view);
                      }}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
      </nav>
    </div>
  );
}
