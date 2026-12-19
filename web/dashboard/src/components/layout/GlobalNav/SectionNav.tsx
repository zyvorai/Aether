// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation } from 'react-router';
import type { AppView } from '../../../types/api';
import { usePreferences } from '../../../hooks/usePreferences';
import { getViewMeta } from '../../../utils/dashboardNav';
import { buildNavTree, getChildViews, getSectionId, type NavSectionId } from '../../../utils/navSections';
import styles from './GlobalNav.module.css';

const TREE = buildNavTree();

/** Modified clicks keep the browser behaviour (open in a new tab or window). */
function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

interface SectionNavProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
}

/**
 * The section tabs in the top bar. Each opens a full-width panel of its pages,
 * the way apple.com's global navigation does: open on hover or on click, close
 * on Escape, on a click outside, on leaving the bar, or when you pick a page.
 */
export default function SectionNav({ currentView, onNavigate }: SectionNavProps) {
  const [open, setOpen] = useState<NavSectionId | null>(null);
  const { pathname } = useLocation();
  const closeTimer = useRef<number | undefined>(undefined);
  // The section opened by a click (as opposed to hover): only a second click closes that one.
  const clicked = useRef<NavSectionId | null>(null);
  const buttons = useRef(new Map<NavSectionId, HTMLButtonElement>());
  const activeSection = getSectionId(currentView);
  const { pinnedViews } = usePreferences();
  // A stored pin can name a page this build no longer has.
  const pinned = pinnedViews.flatMap((view) => {
    try {
      return [getViewMeta(view)];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setOpen(null);
    clicked.current = null;
  }, [pathname]);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      buttons.current.get(open)?.focus();
      clicked.current = null;
      setOpen(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const openNow = (id: NavSectionId) => {
    window.clearTimeout(closeTimer.current);
    setOpen(id);
  };
  const closeSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(null), 140);
  };

  const section = TREE.find((s) => s.id === open) ?? null;

  return (
    <div className={styles.sectionNav} onMouseLeave={closeSoon} onMouseEnter={() => window.clearTimeout(closeTimer.current)}>
      <ul className={styles.sections} aria-label="Sections">
        {TREE.map((s) => (
          <li key={s.id}>
            <button
              ref={(node) => {
                if (node) buttons.current.set(s.id, node);
                else buttons.current.delete(s.id);
              }}
              type="button"
              className={styles.sectionBtn}
              data-active={activeSection === s.id ? 'true' : undefined}
              data-open={open === s.id ? 'true' : undefined}
              aria-expanded={open === s.id}
              aria-controls="section-panel"
              onMouseEnter={() => openNow(s.id)}
              onClick={() => {
                if (open === s.id && clicked.current === s.id) {
                  clicked.current = null;
                  setOpen(null);
                } else {
                  clicked.current = s.id;
                  openNow(s.id);
                }
              }}
            >
              {s.label}
            </button>
          </li>
        ))}
      </ul>

      {section ? (
        <>
          <div className={styles.scrim} aria-hidden onClick={() => { clicked.current = null; setOpen(null); }} />
          <div id="section-panel" className={styles.mega} role="region" aria-label={`${section.label} pages`}>
            <div className={styles.megaInner}>
              {pinned.length > 0 ? (
                <ul className={styles.pinned} aria-label="Pinned pages">
                  {pinned.map((meta) => (
                    <li key={meta.view}>
                      <Link
                        to={meta.path}
                        onClick={(event) => {
                          if (!isPlainClick(event)) return;
                          event.preventDefault();
                          onNavigate(meta.view);
                        }}
                      >
                        {meta.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className={styles.megaTitle}>{section.label}</p>
              <ul className={styles.megaGrid}>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const children = getChildViews(item.view).slice(0, 4);
                  return (
                    <li key={item.view} className={styles.megaItem}>
                      <Link
                        to={item.path}
                        className={styles.megaLink}
                        aria-current={currentView === item.view ? 'page' : undefined}
                        onClick={(event) => {
                          if (!isPlainClick(event)) return;
                          event.preventDefault();
                          onNavigate(item.view);
                        }}
                      >
                        <span className={styles.megaIcon} aria-hidden><Icon size={18} strokeWidth={1.6} /></span>
                        <span>
                          <span className={styles.megaLabel}>{item.label}</span>
                          <span className={styles.megaHint}>{item.subtitle}</span>
                        </span>
                      </Link>
                      {children.length > 0 ? (
                        <ul className={styles.megaChildren} aria-label={`${item.label} pages`}>
                          {children.map((child) => (
                            <li key={child.view}>
                              <Link
                                to={child.path}
                                aria-current={currentView === child.view ? 'page' : undefined}
                                onClick={(event) => {
                                  if (!isPlainClick(event)) return;
                                  event.preventDefault();
                                  onNavigate(child.view);
                                }}
                              >
                                {child.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
