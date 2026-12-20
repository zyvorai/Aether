# Dashboard UX review

Scope: Overview, Workloads, Events, Operations, AI > MCP, Cloud, Cost, Health, Audit and Clusters, each at 1440 and 390 px wide, light and dark (40 full-page screenshots), against a debug build on loopback. The API was answered with a mocked fleet (26 workloads on three runtimes, 40 events, 25 changes, 3 incidents) so charts have something to draw, and with an empty server for the empty states. Only the Overview, Workloads, MCP and Cloud screenshots were looked at closely; the rest were swept for horizontal overflow only (none found). Not reviewed: Security, Platform, Settings, Editor, the wall-mode board. Comparisons with apple.com and with other ops dashboards are from general knowledge of those products, not from a fresh side-by-side.

## What is already strong

- One idea per band on the Overview: verdict ring and tiles, then the attention list, then counts, then trends.
- Charts are token-only, have a text summary, read with the arrow keys and refuse to draw zeros for missing data.
- Empty states carry an illustration and say what would fill them (MCP, Cloud, Operations timeline).
- No page scrolls sideways at 390 px.

## What is still weak against apple.com polish

Ranked by value for effort. "Built" means this change.

| # | Finding | Why it matters | Status |
|---|---------|----------------|--------|
| 1 | The Overview hero says "Something is failing" but not what. The reader must find the red tile or scroll to the attention list. | apple.com pages lead with the one thing to do next. | Built: "Start with" chips name the worst workloads and open them. |
| 2 | Trend tiles had a number and a line but no sentence and no axis: you could not tell the period, the scale or whether it is getting better. | A chart should have a takeaway title (state the conclusion), units and scale. | Built: takeaway sentence, first and last date and scale under each sparkline; the severity chart has a takeaway and a "tallest bar" scale. |
| 3 | Heat tiles differed only by colour (running, degraded, failing, stopped). | Colour-only state fails for colour-blind users and in greyscale. | Built: failing tiles carry a cross, degraded an exclamation mark, stopped is an outline. |
| 4 | The Overview is about 2,800 px tall on desktop and 5,700 px on a phone. Ring, "Workloads by state" bar and KPI tiles repeat the same count three times. | Density and hierarchy: the second half (briefing, next actions, works-with) is below the fold on every device. | Built: the state bar and the Running and Needs-attention tiles are gone; the hero ring and chips carry the fleet count once (the Workloads, Events and Clusters tiles stay). |
| 5 | The "Command Center" briefing says "Connect workloads to activate fleet intelligence ... Not checked" while 26 workloads are listed just above. | Contradicts the hero. | Built: the briefing is computed on the server and can know of fewer workloads than the page lists. When the page lists workloads and the briefing has none with a check, it says so instead of "Connect workloads". |
| 6 | Cloud: the same sentence ("From Kubernetes node metadata") appears in the header, in a chip and in a paragraph. | Repetition reads as filler. | Built: the subtitle no longer repeats the source; the chip names it once. |
| 7 | Workloads table: no age or uptime column, an image column that is mostly empty width, problems are not sorted first, no restarts. | Portainer, Rancher and Lens sort by health and show age and restarts. | Built: sort control (problems first by default, name, newest, oldest, kept in the URL), an Age column, and the image moved under the name. Restarts are still not in the workload API. |
| 8 | Motion: tiles animate in on load, but numbers do not count, charts do not draw, and `prefers-reduced-motion` is only checked for the hero. | Apple-style polish is mostly restrained motion. | Built: one reduced-motion rule covers every CSS animation and transition, and scripted smooth scrolling now checks the setting. |
| 9 | Keyboard: charts and tables are reachable, but nothing on the Overview hints that `j`/`k`/`/` exist except the closable welcome card. | Discoverability. | Built: a standing shortcut hint line on the Overview (hidden on touch devices). |
| 10 | Mobile: the KPI grid leaves one tile alone on the last row (5 tiles in 2 columns). | Looks unfinished. | Built: with the state bar and two tiles removed, three tiles remain and the last one spans the row. |
| 11 | The MCP page lists 24 tools; the CHANGELOG entry says 19. | Documentation drift. | Built: the changelog now says 20 read-only tools (24 in all, 4 of them propose-only). |
| 12 | Sign-in at 1440 px: the app icon is clipped at the top edge of the left panel. | First impression. | Built: confirmed at 1440x900 (icon 3 px above the viewport, content 905 px in a 900 px panel); the compact layout now starts at 1020 px height and the panel no longer centres into negative space. |

## What comparable ops dashboards offer that Aether lacks, and is feasible with data it already has

| Idea | Seen in | Data already in Aether | Verdict |
|------|---------|------------------------|---------|
| Sort the workload list by health, with age | Portainer, Rancher, Lens | `status`, `created_at` | Built (no grouping). |
| "Since you last looked" strip (new failures, recoveries) | Datadog, Grafana home | `/changes`, `/events` with timestamps; last visit in localStorage | Feasible, no backend. Built (only counts changes and events that carry a time; first visit shows nothing). |
| Annotations on charts (deploy markers on the incident line) | Grafana, Datadog | `/changes` has deploy times | Built on the incidents chart. |
| Shareable filtered links ("copy link to this view") | Grafana, Linear | URL query already carries filters | Built on Workloads and Events. |
| Per-workload status history | Status pages | Not recorded: only point-in-time status | Needs a history store (backend). |
| CPU and memory history per node | Lens, Grafana | Only point-in-time | Needs a history endpoint (backend). |
| Deploy success rate | Argo CD, Spinnaker | Failed deploys are not recorded | Needs backend. |

## Method and limits

Screenshots were taken with Playwright's bundled Chromium against `aether serve` on 127.0.0.1; theme was forced through the stored preference and the colour-scheme media feature. Mocked data is not real fleet data: the heat grid and counts in the screenshots are fabricated. No user testing, no screen-reader pass beyond reading accessible names in tests, and no performance measurement was done.
