# Aether macOS Shell (Tauri)

Native macOS wrapper for the Aether AI Infrastructure OS dashboard — **Ship** tier with notarized DMG CI (`.github/workflows/macos-dmg.yml`).

## Features

- **Connect to Server** (⇧⌘K) — enter your Aether server address once; it is remembered, and only that origin may use the native commands below
- **Menu bar tray** — open a page, the command palette or the server dialog; closing the window keeps the app there
- **Keyboard shortcuts** — ⌘K command palette, ⌘1–⌘5 and ⌘, for pages, ⌘R reload, ⌘[ / ⌘] back and forward, ⌘+ / ⌘- / ⌘0 zoom. They act only while Aether is the front app
- **Open in Browser** (⇧⌘O) — the current page, without any credential in its address
- **Downloads** go to the Downloads folder and never replace an existing file
- **Links** that open a new window go to the default browser
- **Native dialogs and notifications** for confirmations and alerts, and an issue count on the Dock icon
- **Frosted window** — transparent overlay title bar (`titleBarStyle: Overlay`)

## Prerequisites

- Rust toolchain (same as main Aether repo)
- Node.js 20+
- macOS 12+

```bash
cd apps/aether-macos
npm install
```

## Development

1. Start the Aether API + embedded dashboard:

```bash
cargo run -- serve
```

2. Run the native shell. It asks for the server address on first start; `AETHER_DASHBOARD_URL` overrides the saved one:

```bash
cd apps/aether-macos
AETHER_DASHBOARD_URL=http://127.0.0.1:5090 npm run dev
```

The web dashboard listens for `aether-open-command-palette` and exposes `window.__AETHER_OPEN_COMMAND_PALETTE__()` for native bridges.

## Tests

The dashboard must be built first, because the shell embeds it.

```bash
cd web/dashboard && npm run build && npm test
cd ../../apps/aether-macos/src-tauri && cargo test
```

## Production build

```bash
cd web/dashboard && npm run build
cd ../../apps/aether-macos
npm run build
```

Output: `src-tauri/target/release/bundle/dmg/`

## Related

- [Roadmap (AI OS phases)](../../docs/ROADMAP.md)
- [WEBUI.md](../../docs/WEBUI.md)
