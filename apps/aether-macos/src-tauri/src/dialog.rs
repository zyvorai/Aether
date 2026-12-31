// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! Native dialogs and notifications through `osascript`.
//!
//! The scripts are constants. Text from a page or a server is passed as arguments,
//! so it is shown as text and is never part of a script.

use std::process::{Command, Stdio};

const NOTIFY: &str = r#"on run argv
display notification (item 2 of argv) with title (item 1 of argv)
end run"#;

const CONFIRM: &str = r#"on run argv
display dialog (item 1 of argv) with title "Aether" buttons {"Cancel", "Continue"} default button "Cancel" cancel button "Cancel" with icon caution
end run"#;

const ASK: &str = r#"on run argv
set reply to display dialog (item 1 of argv) with title "Aether" default answer (item 2 of argv) buttons {"Cancel", "Connect"} default button "Connect" cancel button "Cancel"
return text returned of reply
end run"#;

const ALERT: &str = r#"on run argv
display dialog (item 1 of argv) with title "Aether" buttons {"OK"} default button "OK"
end run"#;

fn osascript(script: &str, args: &[&str]) -> Command {
    let mut command = Command::new("/usr/bin/osascript");
    command
        .arg("-e")
        .arg(script)
        .args(args)
        .stdin(Stdio::null());
    command
}

pub fn notify(title: &str, body: &str) {
    if let Ok(mut child) = osascript(NOTIFY, &[title, body]).spawn() {
        std::thread::spawn(move || child.wait());
    }
}

/// True only when the person chooses Continue.
pub fn confirm(message: &str) -> bool {
    osascript(CONFIRM, &[message])
        .output()
        .is_ok_and(|o| o.status.success())
}

/// The typed text, or `None` when the person cancels.
pub fn ask(prompt: &str, current: &str) -> Option<String> {
    let output = osascript(ASK, &[prompt, current]).output().ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn alert(message: &str) {
    let _ = osascript(ALERT, &[message]).output();
}
