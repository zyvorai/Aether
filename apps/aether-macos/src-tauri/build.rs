// Copyright 2026 Zyvor AI Labs · https://zyvor.dev
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

fn main() {
    // Listing the commands means a page can call one only when a capability allows it.
    // Keep in step with `BRIDGE_COMMANDS` in src/lib.rs.
    let manifest = tauri_build::AppManifest::new().commands(&[
        "tray_health_update",
        "tray_sparkline_update",
        "tray_critical_alert",
        "dock_badge_update",
        "native_notification_show",
        "live_activity_update",
        "confirm_action",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to run the Tauri build script")
}
