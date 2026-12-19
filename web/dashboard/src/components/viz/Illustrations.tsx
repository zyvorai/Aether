// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';

type ArtName = 'deploy' | 'quiet' | 'connect' | 'graph';

/** Decorative inline art for empty states. Drawn with theme tokens, so it follows light and dark. */
export default function Illustration({ name }: { name: ArtName }) {
  return (
    <svg className="illo" viewBox="0 0 160 110" width="160" height="110" aria-hidden focusable="false" data-art={name}>
      <ellipse cx="80" cy="98" rx="52" ry="6" className="illo-ground" />
      {name === 'deploy' && (
        <g>
          <rect x="30" y="52" width="100" height="14" rx="5" className="illo-card" />
          <rect x="30" y="70" width="100" height="14" rx="5" className="illo-card" />
          <circle cx="42" cy="59" r="3" className="illo-ok" />
          <circle cx="42" cy="77" r="3" className="illo-ok" />
          <rect x="52" y="57" width="44" height="4" rx="2" className="illo-line" />
          <rect x="52" y="75" width="32" height="4" rx="2" className="illo-line" />
          <path d="M80 8 C92 20 94 34 90 44 H70 C66 34 68 20 80 8 Z" className="illo-accent" />
          <circle cx="80" cy="27" r="5" className="illo-card" />
          <path d="M72 44 L66 54 L74 50 Z M88 44 L94 54 L86 50 Z" className="illo-accent-soft" />
        </g>
      )}
      {name === 'quiet' && (
        <g>
          <path d="M20 62 Q40 40 60 62 T100 62 T140 62" className="illo-wave" />
          <path d="M20 74 Q40 54 60 74 T100 74 T140 74" className="illo-wave illo-wave-soft" />
          <circle cx="80" cy="34" r="18" className="illo-card" />
          <path d="M71 34 l7 7 l12 -14" className="illo-tick" />
        </g>
      )}
      {name === 'connect' && (
        <g>
          <circle cx="36" cy="55" r="16" className="illo-card" />
          <rect x="108" y="38" width="32" height="34" rx="8" className="illo-card" />
          <path d="M52 55 H72 M92 55 H108" className="illo-wire" />
          <rect x="72" y="47" width="20" height="16" rx="5" className="illo-accent" />
          <circle cx="36" cy="55" r="5" className="illo-accent-soft" />
          <rect x="116" y="46" width="16" height="4" rx="2" className="illo-line" />
          <rect x="116" y="56" width="10" height="4" rx="2" className="illo-line" />
        </g>
      )}
      {name === 'graph' && (
        <g>
          <path d="M42 30 L80 58 M42 80 L80 58 M80 58 L120 40 M80 58 L120 78" className="illo-wire" />
          <circle cx="42" cy="30" r="10" className="illo-card" />
          <circle cx="42" cy="80" r="10" className="illo-card" />
          <circle cx="80" cy="58" r="13" className="illo-accent" />
          <circle cx="120" cy="40" r="10" className="illo-card" />
          <circle cx="120" cy="78" r="10" className="illo-card" />
        </g>
      )}
    </svg>
  );
}
