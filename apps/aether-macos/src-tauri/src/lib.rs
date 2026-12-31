// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod dialog;
mod logic;

use std::sync::Mutex;
use tauri::{
    ipc::CapabilityBuilder,
    menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{DownloadEvent, NewWindowResponse},
    AppHandle, Manager, RunEvent, Url, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

/// Every command a page can call. `build.rs` declares the same list.
pub(crate) const BRIDGE_COMMANDS: [&str; 7] = [
    "tray_health_update",
    "tray_sparkline_update",
    "tray_critical_alert",
    "dock_badge_update",
    "native_notification_show",
    "live_activity_update",
    "confirm_action",
];

const TRAY_ID: &str = "aether-tray";
const SERVER_FILE: &str = "server-url";
/// Where Tauri serves the bundled dashboard on macOS.
const BUNDLED_PAGES: &str = "tauri://localhost";

#[derive(Default)]
struct Shell {
    server: Option<Url>,
    zoom: f64,
    granted: u32,
}

type ShellState = Mutex<Shell>;

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn set_tooltip(app: &AppHandle, text: String) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(text));
    }
}

#[tauri::command(rename_all = "snake_case")]
fn tray_health_update(
    app: AppHandle,
    fleet_health_pct: f64,
    issues: u32,
    sparkline: Option<String>,
) {
    set_tooltip(
        &app,
        logic::tray_tooltip(fleet_health_pct, issues, sparkline.as_deref()),
    );
}

#[tauri::command(rename_all = "snake_case")]
fn tray_sparkline_update(app: AppHandle, sparkline: String, health: f64) {
    set_tooltip(&app, logic::tray_tooltip(health, 0, Some(&sparkline)));
}

#[tauri::command(rename_all = "snake_case")]
fn tray_critical_alert(app: AppHandle, title: String, detail: String, count: u32) {
    let title = logic::clip(&title, 120);
    let detail = logic::clip(&detail, 300);
    set_tooltip(
        &app,
        format!("Aether — {count} critical: {title} ({detail})"),
    );
    dialog::notify(&format!("Aether — {title}"), &detail);
}

#[tauri::command(rename_all = "snake_case")]
fn dock_badge_update(app: AppHandle, issue_count: u32) {
    if let Some(window) = main_window(&app) {
        let count = (issue_count > 0).then_some(i64::from(issue_count));
        let _ = window.set_badge_count(count);
    }
}

#[tauri::command(rename_all = "snake_case")]
fn native_notification_show(title: String, body: String) {
    dialog::notify(
        &format!("Aether — {}", logic::clip(&title, 120)),
        &logic::clip(&body, 300),
    );
}

#[tauri::command(rename_all = "snake_case")]
fn live_activity_update(app: AppHandle, workload: String, progress_pct: f64, detail: String) {
    set_tooltip(
        &app,
        format!(
            "Migration {} — {progress_pct:.0}% · {}",
            logic::clip(&workload, 80),
            logic::clip(&detail, 120)
        ),
    );
}

/// `window.confirm` shows nothing in this web view, so the dashboard asks here.
#[tauri::command]
async fn confirm_action(message: String) -> bool {
    let message = logic::clip(&message, 600);
    tauri::async_runtime::spawn_blocking(move || dialog::confirm(&message))
        .await
        .unwrap_or(false)
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn run_script(app: &AppHandle, script: &str) {
    if let Some(window) = main_window(app) {
        let _ = window.eval(script);
    }
}

fn dispatch(app: &AppHandle, event: &str, detail: serde_json::Value) {
    show_main_window(app);
    let name = serde_json::Value::from(event);
    run_script(
        app,
        &format!("window.dispatchEvent(new CustomEvent({name}, {{ detail: {detail} }}));"),
    );
}

fn navigate_dashboard(app: &AppHandle, path: &str) {
    dispatch(app, "aether-navigate", serde_json::json!({ "path": path }));
}

fn zoom(app: &AppHandle, step: Option<f64>) {
    let level = {
        let state = app.state::<ShellState>();
        let mut shell = state.lock().unwrap();
        shell.zoom = match step {
            Some(step) => (shell.zoom + step).clamp(0.5, 2.0),
            None => 1.0,
        };
        shell.zoom
    };
    if let Some(window) = main_window(app) {
        let _ = window.set_zoom(level);
    }
}

fn server_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join(SERVER_FILE))
}

fn saved_server(app: &AppHandle) -> Option<Url> {
    let text = std::fs::read_to_string(server_file(app)?).ok()?;
    logic::parse_server_url(&text).ok()
}

fn save_server(app: &AppHandle, url: Option<&Url>) -> std::io::Result<()> {
    let Some(file) = server_file(app) else {
        return Ok(());
    };
    match url {
        Some(url) => {
            if let Some(dir) = file.parent() {
                std::fs::create_dir_all(dir)?;
            }
            std::fs::write(file, logic::storable_url(url).as_str())
        }
        None => match std::fs::remove_file(file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        },
    }
}

/// Lets pages from the origin of `url`, and no other, call the native commands.
#[doc(hidden)]
pub fn server_capability(identifier: &str, url: &Url) -> CapabilityBuilder {
    BRIDGE_COMMANDS.iter().fold(
        CapabilityBuilder::new(identifier)
            .local(false)
            .remote(logic::origin_pattern(url))
            .window("main"),
        |capability, command| capability.permission(format!("allow-{}", command.replace('_', "-"))),
    )
}

/// Shows the dashboard of `url` and lets that one origin use the native commands.
fn open_server(app: &AppHandle, url: &Url) {
    let state = app.state::<ShellState>();
    let number = {
        let mut shell = state.lock().unwrap();
        shell.server = Some(url.clone());
        shell.granted += 1;
        shell.granted
    };
    let capability = server_capability(&format!("server-{number}"), url);
    if let Err(e) = app.add_capability(capability) {
        eprintln!("native features are off for this server: {e}");
    }
    if let Some(window) = main_window(app) {
        let _ = window.navigate(url.clone());
    }
}

fn disconnect(app: &AppHandle) {
    app.state::<ShellState>().lock().unwrap().server = None;
    if let (Some(window), Ok(home)) = (main_window(app), Url::parse(BUNDLED_PAGES)) {
        let _ = window.navigate(home);
    }
}

fn connect_to_server(app: &AppHandle) {
    let app = app.clone();
    // The dialog waits for the person, so it must not hold the main thread.
    std::thread::spawn(move || {
        let current = app
            .state::<ShellState>()
            .lock()
            .unwrap()
            .server
            .as_ref()
            .map(|u| logic::storable_url(u).to_string())
            .unwrap_or_default();
        let prompt = "Aether server address, for example http://127.0.0.1:5090\n\
                      Leave it empty to disconnect.";
        let Some(answer) = dialog::ask(prompt, &current) else {
            return;
        };
        if answer.is_empty() {
            if let Err(e) = save_server(&app, None) {
                dialog::alert(&format!("Could not forget the server: {e}"));
                return;
            }
            disconnect(&app);
            return;
        }
        match logic::parse_server_url(&answer) {
            Ok(url) => {
                if let Err(e) = save_server(&app, Some(&url)) {
                    dialog::alert(&format!("Connected, but the address was not saved: {e}"));
                }
                show_main_window(&app);
                open_server(&app, &logic::storable_url(&url));
            }
            Err(message) => dialog::alert(message),
        }
    });
}

fn open_externally(url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        if let Ok(mut child) = std::process::Command::new("/usr/bin/open")
            .arg(url.as_str())
            .spawn()
        {
            std::thread::spawn(move || child.wait());
        }
    }
}

fn open_in_browser(app: &AppHandle) {
    let Some(url) = main_window(app).and_then(|w| w.url().ok()) else {
        return;
    };
    let server = app.state::<ShellState>().lock().unwrap().server.clone();
    // The bundled pages have no web address; fall back to the server's.
    let target =
        if matches!(url.scheme(), "http" | "https") && url.host_str() != Some("tauri.localhost") {
            Some(url)
        } else {
            server
        };
    match target {
        Some(url) => open_externally(&logic::without_credentials(&url)),
        None => connect_to_server(app),
    }
}

fn handle_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show_main_window(app),
        "connect" => connect_to_server(app),
        "browser" => open_in_browser(app),
        "reload" => run_script(app, "window.location.reload();"),
        "back" => run_script(app, "window.history.back();"),
        "forward" => run_script(app, "window.history.forward();"),
        "zoom-in" => zoom(app, Some(0.1)),
        "zoom-out" => zoom(app, Some(-0.1)),
        "zoom-reset" => zoom(app, None),
        "palette" => dispatch(app, "aether-open-command-palette", serde_json::Value::Null),
        "search" => dispatch(app, "aether-open-spotlight", serde_json::Value::Null),
        "go-overview" => navigate_dashboard(app, "/"),
        "go-workloads" => navigate_dashboard(app, "/workloads"),
        "go-fabric" => navigate_dashboard(app, "/fabric"),
        "go-fleet" => navigate_dashboard(app, "/fleet"),
        "go-observability" => navigate_dashboard(app, "/observability"),
        "go-settings" => navigate_dashboard(app, "/settings"),
        _ => {}
    }
}

fn item(
    app: &AppHandle,
    id: &str,
    text: &str,
    keys: Option<&str>,
) -> tauri::Result<MenuItem<tauri::Wry>> {
    MenuItem::with_id(app, id, text, true, keys)
}

/// Shortcuts live in the app menu, so they act only while Aether is the front app.
fn app_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let aether = Submenu::with_items(
        app,
        "Aether",
        true,
        &[
            &PredefinedMenuItem::about(app, None, Some(AboutMetadata::default()))?,
            &PredefinedMenuItem::separator(app)?,
            &item(
                app,
                "connect",
                "Connect to Server…",
                Some("CmdOrCtrl+Shift+K"),
            )?,
            &item(app, "browser", "Open in Browser", Some("CmdOrCtrl+Shift+O"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &item(app, "reload", "Reload", Some("CmdOrCtrl+R"))?,
            &item(app, "back", "Back", Some("CmdOrCtrl+["))?,
            &item(app, "forward", "Forward", Some("CmdOrCtrl+]"))?,
            &PredefinedMenuItem::separator(app)?,
            &item(app, "zoom-reset", "Actual Size", Some("CmdOrCtrl+0"))?,
            &item(app, "zoom-in", "Zoom In", Some("CmdOrCtrl+="))?,
            &item(app, "zoom-out", "Zoom Out", Some("CmdOrCtrl+-"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;
    let go = Submenu::with_items(
        app,
        "Go",
        true,
        &[
            &item(app, "palette", "Command Palette", Some("CmdOrCtrl+K"))?,
            &item(app, "search", "Search", Some("CmdOrCtrl+Shift+Space"))?,
            &PredefinedMenuItem::separator(app)?,
            &item(app, "go-overview", "Command Center", Some("CmdOrCtrl+1"))?,
            &item(app, "go-workloads", "Workloads", Some("CmdOrCtrl+2"))?,
            &item(app, "go-fabric", "Runtime Fabric", Some("CmdOrCtrl+3"))?,
            &item(app, "go-fleet", "Fleet Intelligence", Some("CmdOrCtrl+4"))?,
            &item(
                app,
                "go-observability",
                "Observability",
                Some("CmdOrCtrl+5"),
            )?,
            &item(app, "go-settings", "Settings", Some("CmdOrCtrl+,"))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    Menu::with_items(app, &[&aether, &edit, &view, &go, &window])
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::with_items(
        app,
        &[
            &item(app, "open", "Open Aether", None)?,
            &item(app, "go-overview", "Command Center", None)?,
            &item(app, "go-fleet", "Fleet Intelligence", None)?,
            &item(app, "go-fabric", "Runtime Fabric", None)?,
            &item(app, "palette", "Command Palette", None)?,
            &item(app, "go-settings", "Settings", None)?,
            &item(app, "connect", "Connect to Server…", None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some("Quit Aether"))?,
        ],
    )?;
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("Aether — AI Infrastructure OS")
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn create_main_window(app: &AppHandle) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .ok_or(tauri::Error::WindowNotFound)?;
    let downloads = app.path().download_dir().ok();
    WebviewWindowBuilder::from_config(app, &config)?
        // Links that ask for a new window open in the default browser.
        .on_new_window(|url, _| {
            open_externally(&url);
            NewWindowResponse::Deny
        })
        .on_download(move |_, event| {
            if let DownloadEvent::Requested { destination, .. } = event {
                let Some(dir) = downloads.as_deref() else {
                    return false;
                };
                *destination = logic::download_path(dir, destination);
            }
            true
        })
        .build()?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Mutex::new(Shell {
            zoom: 1.0,
            ..Shell::default()
        }))
        .invoke_handler(tauri::generate_handler![
            tray_health_update,
            tray_sparkline_update,
            tray_critical_alert,
            dock_badge_update,
            native_notification_show,
            live_activity_update,
            confirm_action,
        ])
        .menu(app_menu)
        .on_menu_event(|app, event| handle_menu(app, event.id.as_ref()))
        // Closing the window keeps the app in the menu bar.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(|app| {
            let handle = app.handle();
            create_main_window(handle)?;
            build_tray(handle)?;

            match std::env::var("AETHER_DASHBOARD_URL") {
                Ok(value) if !value.trim().is_empty() => match logic::parse_server_url(&value) {
                    Ok(url) => open_server(handle, &url),
                    Err(message) => eprintln!("AETHER_DASHBOARD_URL ignored: {message}"),
                },
                _ => match saved_server(handle) {
                    Some(url) => open_server(handle, &url),
                    None => connect_to_server(handle),
                },
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Aether macOS shell")
        .run(|app_handle, event| match event {
            RunEvent::Reopen { .. } => show_main_window(app_handle),
            RunEvent::Opened { urls } => {
                for url in urls {
                    if let Some(link) = logic::sanitize_deep_link(&url) {
                        dispatch(
                            app_handle,
                            "aether-deep-link",
                            serde_json::json!({ "url": link }),
                        );
                    }
                }
            }
            _ => {}
        });
}
