// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! The models used when none is chosen, and replacements for those a vendor
//! has retired or is about to.

pub const OPENAI_DEFAULT: &str = "gpt-6-luna";
pub const ANTHROPIC_DEFAULT: &str = "claude-sonnet-5-6";
pub const GEMINI_DEFAULT: &str = "gemini-3.6-flash";
pub const XAI_DEFAULT: &str = "grok-4.7";

/// The model to ask a vendor's own API for. A saved configuration may still
/// name one that no longer answers. Do not use it for other endpoints, which
/// serve whatever names they like.
pub fn current(model: &str) -> &str {
    match model {
        // Shuts down on 2027-01-14.
        "gpt-4o-mini" | "gpt-4o-mini-2024-07-18" => OPENAI_DEFAULT,
        // Retired on 2026-06-15.
        "claude-sonnet-4-20250514" => ANTHROPIC_DEFAULT,
        // Shut down on 2026-06-01.
        "gemini-2.0-flash" => GEMINI_DEFAULT,
        other => other,
    }
}

/// GPT-6 takes function tools on Chat Completions only with reasoning off.
pub fn chat_reasoning_effort(model: &str) -> Option<&'static str> {
    model.starts_with("gpt-6").then_some("none")
}
