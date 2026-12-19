// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! Model Context Protocol server: the AI tool registry, offered to any MCP client
//! (Claude Desktop, Claude Code, IDE agents) over JSON-RPC 2.0 on HTTP.
//!
//! Only read-only tools are offered, and they run as the lowest role. Anything that
//! changes a workload stays behind the assistant's approval flow, so an external
//! agent can look at the fleet but cannot change it.

use crate::assistant::policy::{tool_risk, ToolRisk};
use crate::assistant::tools::{execute_tool, tools_openai_schema, ToolContext};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::sync::{LazyLock, Mutex};
use std::time::Instant;

pub const PROTOCOL_VERSION: &str = "2025-06-18";
const LOG_CAP: usize = 50;

#[derive(Debug, Clone, Serialize)]
pub struct McpCall {
    pub at: String,
    pub tool: String,
    pub ok: bool,
    pub millis: u64,
}

static CALLS: LazyLock<Mutex<VecDeque<McpCall>>> = LazyLock::new(|| Mutex::new(VecDeque::new()));

fn record(tool: &str, ok: bool, millis: u64) {
    let mut log = CALLS.lock().unwrap_or_else(|e| e.into_inner());
    if log.len() == LOG_CAP {
        log.pop_back();
    }
    log.push_front(McpCall {
        at: chrono::Utc::now().to_rfc3339(),
        tool: tool.to_string(),
        ok,
        millis,
    });
}

/// The most recent tool calls, newest first.
pub fn recent_calls() -> Vec<McpCall> {
    CALLS
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .iter()
        .cloned()
        .collect()
}

/// Read-only tools in MCP's shape (`name`, `description`, `inputSchema`).
pub fn mcp_tools() -> Vec<Value> {
    tools_openai_schema()
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|t| {
            let f = t.get("function")?;
            let name = f.get("name")?.as_str()?;
            if tool_risk(name) != ToolRisk::Read {
                return None;
            }
            Some(json!({
                "name": name,
                "description": f.get("description").cloned().unwrap_or(json!("")),
                "inputSchema": f.get("parameters").cloned().unwrap_or(json!({"type":"object"})),
                "annotations": {"readOnlyHint": true, "openWorldHint": false},
            }))
        })
        .collect()
}

fn ok(id: Value, result: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

fn fail(id: Value, code: i32, message: &str) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

/// Handle one JSON-RPC message. `None` means a notification: nothing to send back.
pub async fn handle(ctx: &ToolContext, msg: &Value) -> Option<Value> {
    let id = msg.get("id").cloned();
    let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
    let Some(id) = id else {
        return None; // notifications (initialized, cancelled, ...) get no reply
    };
    Some(match method {
        "initialize" => ok(
            id,
            json!({
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {"listChanged": false}},
                "serverInfo": {"name": "aether", "version": env!("CARGO_PKG_VERSION")},
                "instructions": "Aether manages workloads across Podman, Docker, Kubernetes and KubeVirt. These tools are read-only: use them to inspect health, drift, cost, security and placement.",
            }),
        ),
        "ping" => ok(id, json!({})),
        "tools/list" => ok(id, json!({"tools": mcp_tools()})),
        "tools/call" => {
            let params = msg.get("params").cloned().unwrap_or(json!({}));
            let Some(name) = params.get("name").and_then(Value::as_str) else {
                return Some(fail(id, -32602, "params.name is required"));
            };
            if tool_risk(name) != ToolRisk::Read || !mcp_tools().iter().any(|t| t["name"] == name) {
                return Some(fail(id, -32602, &format!("unknown or not offered: {name}")));
            }
            let args = params.get("arguments").cloned().unwrap_or(json!({}));
            let started = Instant::now();
            let out = execute_tool(ctx, name, &args).await;
            let millis = started.elapsed().as_millis() as u64;
            record(name, out.is_ok(), millis);
            match out {
                Ok(v) => ok(
                    id,
                    json!({"content": [{"type": "text", "text": v.to_string()}], "isError": false}),
                ),
                // A failing tool is a result the model can read, not a protocol error.
                Err(e) => ok(
                    id,
                    json!({"content": [{"type": "text", "text": e.to_string()}], "isError": true}),
                ),
            }
        }
        _ => fail(id, -32601, "method not found"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_read_tools_are_offered() {
        let tools = mcp_tools();
        assert!(!tools.is_empty());
        for t in &tools {
            let name = t["name"].as_str().unwrap();
            assert_eq!(tool_risk(name), ToolRisk::Read, "{name} must be read-only");
            assert!(t["inputSchema"].is_object());
        }
        for banned in [
            "restart_workload",
            "deploy_spec",
            "exec_command",
            "create_pull_request",
        ] {
            assert!(tools.iter().all(|t| t["name"] != banned), "{banned} leaked");
        }
    }

    fn ctx() -> ToolContext {
        let dir = std::env::temp_dir().join(format!("aether-mcp-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("state.json");
        ToolContext {
            state: std::sync::Arc::new(tokio::sync::RwLock::new(
                crate::state::StateStore::load(&path).unwrap(),
            )),
            state_path: path,
            role: crate::rbac::Role::Viewer,
        }
    }

    #[tokio::test]
    async fn protocol_basics() {
        let c = ctx();
        let init = handle(&c, &json!({"jsonrpc":"2.0","id":1,"method":"initialize"}))
            .await
            .unwrap();
        assert_eq!(init["result"]["protocolVersion"], PROTOCOL_VERSION);
        assert!(handle(
            &c,
            &json!({"jsonrpc":"2.0","method":"notifications/initialized"})
        )
        .await
        .is_none());
        let list = handle(&c, &json!({"jsonrpc":"2.0","id":2,"method":"tools/list"}))
            .await
            .unwrap();
        assert!(list["result"]["tools"].as_array().unwrap().len() > 5);
        let unknown = handle(&c, &json!({"jsonrpc":"2.0","id":3,"method":"nope"}))
            .await
            .unwrap();
        assert_eq!(unknown["error"]["code"], -32601);
    }

    #[tokio::test]
    async fn a_mutating_tool_cannot_be_called() {
        let c = ctx();
        let r = handle(
            &c,
            &json!({"jsonrpc":"2.0","id":4,"method":"tools/call",
                    "params":{"name":"restart_workload","arguments":{"workload":"x"}}}),
        )
        .await
        .unwrap();
        assert_eq!(r["error"]["code"], -32602);
    }

    #[tokio::test]
    async fn a_read_tool_returns_content() {
        let c = ctx();
        let r = handle(
            &c,
            &json!({"jsonrpc":"2.0","id":5,"method":"tools/call",
                    "params":{"name":"list_workloads","arguments":{}}}),
        )
        .await
        .unwrap();
        assert_eq!(r["result"]["isError"], false);
        assert_eq!(r["result"]["content"][0]["type"], "text");
    }
}
