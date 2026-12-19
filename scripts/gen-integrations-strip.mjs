#!/usr/bin/env node
// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

// Writes docs/assets/readme/integrations-{light,dark}.svg: the "Works with" strip for the README.
// Marks come from web/dashboard/src/config/integrationIcons.ts (simple-icons, CC0). Names are
// drawn as text so the picture reads without the logos. Run: node scripts/gen-integrations-strip.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const icons = Object.fromEntries(
  [...readFileSync(join(root, 'web/dashboard/src/config/integrationIcons.ts'), 'utf8').matchAll(/^\s+(\w+): "([^"]+)",$/gm)].map((m) => [m[1], m[2]]),
);
const ids = [...readFileSync(join(root, 'web/dashboard/src/config/integrations.ts'), 'utf8').matchAll(/\{ id: '(\w+)', name: '([^']+)', kind: '\w+'(?:, icon: '(\w+)')?/g)].map((m) => ({ id: m[1], name: m[2], icon: m[3] }));

const COLS = 6;
const CELL_W = 150;
const ROW_H = 40;
const W = COLS * CELL_W;
const rows = Math.ceil(ids.length / COLS);
const H = rows * ROW_H + 8;

function svg(ink, muted) {
  const cells = ids
    .map((it, i) => {
      const x = (i % COLS) * CELL_W + 8;
      const y = Math.floor(i / COLS) * ROW_H + 8;
      const mark = it.icon
        ? `<g transform="translate(${x} ${y + 4}) scale(0.75)" fill="${ink}"><path d="${icons[it.icon]}"/></g>`
        : `<rect x="${x}" y="${y + 4}" width="18" height="18" rx="4" fill="none" stroke="${muted}" stroke-width="1.5"/><text x="${x + 9}" y="${y + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="${muted}">${it.name[0]}</text>`;
      const name = it.name.length > 17 ? it.name.replace('Model Context Protocol', 'MCP') : it.name;
      return `${mark}<text x="${x + 26}" y="${y + 18}" font-size="12.5" fill="${ink}">${name}</text>`;
    })
    .join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Works with: ${ids.map((i) => i.name).join(', ')}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  ${cells}
</svg>
`;
}

writeFileSync(join(root, 'docs/assets/readme/integrations-light.svg'), svg('#1d1d1f', '#6e6e73'));
writeFileSync(join(root, 'docs/assets/readme/integrations-dark.svg'), svg('#f5f5f7', '#a1a1a6'));
console.log(`wrote ${ids.length} entries`);
