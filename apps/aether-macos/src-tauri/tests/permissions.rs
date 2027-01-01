// Copyright 2027 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! Which pages may call which native command, using the real capability files on
//! a mock runtime. The commands here are stand-ins: nothing native happens.

use tauri::{
    ipc::{CallbackFn, InvokeBody},
    test::{get_ipc_response, mock_builder, MockRuntime, INVOKE_KEY},
    webview::InvokeRequest,
    Manager, Url, WebviewWindow, WebviewWindowBuilder,
};

#[tauri::command]
fn confirm_action() -> bool {
    true
}

#[tauri::command]
fn unlisted_command() -> bool {
    true
}

fn allowed(window: &WebviewWindow<MockRuntime>, origin: &str, cmd: &str) -> bool {
    get_ipc_response(
        window,
        InvokeRequest {
            cmd: cmd.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: origin.parse().unwrap(),
            body: InvokeBody::default(),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    )
    .is_ok()
}

#[test]
fn only_the_bundled_pages_and_the_chosen_server_may_call() {
    let app = mock_builder()
        .invoke_handler(tauri::generate_handler![confirm_action, unlisted_command])
        .build(tauri::generate_context!(test = true))
        .unwrap();
    let window = WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let local = "tauri://localhost";
    let server = "http://127.0.0.1:5090/";
    let other = "http://127.0.0.1:5091/";

    assert!(allowed(&window, local, "confirm_action"));
    assert!(!allowed(&window, local, "unlisted_command"));
    assert!(!allowed(&window, server, "confirm_action"));

    let url = Url::parse(server).unwrap();
    app.add_capability(aether_macos_lib::server_capability("server-1", &url))
        .unwrap();
    assert!(allowed(&window, server, "confirm_action"));
    assert!(!allowed(&window, server, "unlisted_command"));
    assert!(!allowed(&window, other, "confirm_action"));
}
