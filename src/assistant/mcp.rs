// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! Model Context Protocol server: the AI tool registry, offered to any MCP client
//! (Claude Desktop, Claude Code, IDE agents) over JSON-RPC 2.0 on HTTP.
//!
//! Read-only tools run at once, as the lowest role. A tool that changes something
//! does not run when an agent calls it: the call becomes a *proposal* that a person
//! approves or rejects in the dashboard. Only an approval runs it (as operator, with
//! an audit entry). `exec_command` is never offered: arbitrary commands are too much
//! to hand to an outside agent, even with approval.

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

/// Mutating tools an agent may propose. Never `exec_command`.
const PROPOSABLE: &[&str] = &[
    "restart_workload",
    "deploy_spec",
    "create_ticket",
    "create_pull_request",
];
const MAX_PROPOSALS: usize = 100;
const MAX_ARGS_BYTES: usize = 64 * 1024;
const PROPOSAL_TTL_SECS: i64 = 3600;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ProposalStatus {
    Pending,
    Approved,
    Rejected,
    Failed,
    Expired,
}

#[derive(Debug, Clone, Serialize)]
pub struct Proposal {
    pub id: String,
    pub tool: String,
    pub arguments: Value,
    pub status: ProposalStatus,
    pub created_at: String,
    pub decided_at: Option<String>,
    pub result: Option<String>,
}

static PROPOSALS: LazyLock<Mutex<Vec<Proposal>>> = LazyLock::new(|| Mutex::new(Vec::new()));

fn lock_proposals() -> std::sync::MutexGuard<'static, Vec<Proposal>> {
    PROPOSALS.lock().unwrap_or_else(|e| e.into_inner())
}

fn expire(list: &mut [Proposal]) {
    let now = chrono::Utc::now();
    for p in list
        .iter_mut()
        .filter(|p| p.status == ProposalStatus::Pending)
    {
        let age = chrono::DateTime::parse_from_rfc3339(&p.created_at)
            .map(|t| (now - t.with_timezone(&chrono::Utc)).num_seconds())
            .unwrap_or(0);
        if age > PROPOSAL_TTL_SECS {
            p.status = ProposalStatus::Expired;
        }
    }
}

/// Newest first.
pub fn proposals() -> Vec<Proposal> {
    let mut list = lock_proposals();
    expire(&mut list);
    list.iter().rev().cloned().collect()
}

fn propose(tool: &str, arguments: Value) -> Result<Proposal, String> {
    if serde_json::to_vec(&arguments)
        .map(|b| b.len())
        .unwrap_or(usize::MAX)
        > MAX_ARGS_BYTES
    {
        return Err("arguments are too large".into());
    }
    let mut list = lock_proposals();
    expire(&mut list);
    if list
        .iter()
        .filter(|p| p.status == ProposalStatus::Pending)
        .count()
        >= MAX_PROPOSALS
    {
        return Err("too many proposals are waiting for approval".into());
    }
    let nanos = chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default();
    let p = Proposal {
        id: format!("prop-{nanos:x}"),
        tool: tool.to_string(),
        arguments,
        status: ProposalStatus::Pending,
        created_at: chrono::Utc::now().to_rfc3339(),
        decided_at: None,
        result: None,
    };
    list.push(p.clone());
    if list.len() > 500 {
        list.remove(0);
    }
    Ok(p)
}

/// A person says no. Only a pending proposal can be rejected.
pub fn reject(id: &str) -> Result<Proposal, String> {
    let mut list = lock_proposals();
    expire(&mut list);
    let p = list
        .iter_mut()
        .find(|p| p.id == id)
        .ok_or("no such proposal")?;
    if p.status != ProposalStatus::Pending {
        return Err(format!("proposal is already {:?}", p.status).to_lowercase());
    }
    p.status = ProposalStatus::Rejected;
    p.decided_at = Some(chrono::Utc::now().to_rfc3339());
    audit("mcp_reject", &p.tool, &format!("rejected {}", p.id));
    Ok(p.clone())
}

/// A person says yes: run the tool once, record the outcome. The status flips before
/// the tool runs, so two clicks cannot run it twice.
pub async fn approve(id: &str, ctx: &ToolContext) -> Result<Proposal, String> {
    let (tool, args) = {
        let mut list = lock_proposals();
        expire(&mut list);
        let p = list
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or("no such proposal")?;
        if p.status != ProposalStatus::Pending {
            return Err(format!("proposal is already {:?}", p.status).to_lowercase());
        }
        p.status = ProposalStatus::Approved;
        p.decided_at = Some(chrono::Utc::now().to_rfc3339());
        (p.tool.clone(), p.arguments.clone())
    };
    let outcome = execute_tool(ctx, &tool, &args).await;
    let mut list = lock_proposals();
    let p = list
        .iter_mut()
        .find(|p| p.id == id)
        .ok_or("no such proposal")?;
    match outcome {
        Ok(v) => {
            p.result = Some(v.to_string());
            audit("mcp_approve", &tool, &format!("approved {}", p.id));
        }
        Err(e) => {
            p.status = ProposalStatus::Failed;
            p.result = Some(e.to_string());
            audit("mcp_approve_failed", &tool, &format!("{}: {e}", p.id));
        }
    }
    Ok(p.clone())
}

fn audit(action: &str, tool: &str, detail: &str) {
    // Tests must not write to the real audit file.
    if cfg!(test) {
        return;
    }
    use crate::intelligence::assistant_os::{append_assistant_audit, AssistantAuditEntry};
    let _ = append_assistant_audit(AssistantAuditEntry {
        timestamp: chrono::Utc::now().to_rfc3339(),
        session_id: "mcp".into(),
        action: action.into(),
        tool: Some(tool.to_string()),
        role: "Operator".into(),
        detail: detail.into(),
        agent: Some("mcp".into()),
        provider: None,
        model: None,
    });
}

fn find_tool_schema(name: &str) -> Option<Value> {
    tools_openai_schema()
        .as_array()?
        .iter()
        .find(|t| t["function"]["name"] == name)
        .cloned()
}

/// Read-only tools run now; the proposable ones are listed as proposals.
/// Tools in MCP's shape (`name`, `description`, `inputSchema`).
pub fn mcp_tools() -> Vec<Value> {
    tools_openai_schema()
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|t| {
            let f = t.get("function")?;
            let name = f.get("name")?.as_str()?;
            let read = tool_risk(name) == ToolRisk::Read;
            if !read && !PROPOSABLE.contains(&name) {
                return None;
            }
            let base = f.get("description").and_then(Value::as_str).unwrap_or("");
            let description = if read {
                base.to_string()
            } else {
                format!("{base}. Creates a proposal: nothing runs until a person approves it in Aether.")
            };
            Some(json!({
                "name": name,
                "description": description,
                "inputSchema": f.get("parameters").cloned().unwrap_or(json!({"type":"object"})),
                "annotations": {"readOnlyHint": read, "destructiveHint": !read, "openWorldHint": false},
            }))
        })
        .chain(std::iter::once(json!({
            "name": "get_proposal",
            "description": "Check a proposal made earlier: pending, approved, rejected, failed or expired, with the result once approved",
            "inputSchema": {"type":"object","properties":{"id":{"type":"string"}},"required":["id"]},
            "annotations": {"readOnlyHint": true, "openWorldHint": false},
        })))
        .collect()
}

fn missing_required(schema: &Value, args: &Value) -> Option<String> {
    schema["required"]
        .as_array()?
        .iter()
        .filter_map(Value::as_str)
        .find(|k| args.get(*k).map(|v| v.is_null()).unwrap_or(true))
        .map(str::to_string)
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
                "instructions": "Aether manages workloads across Podman, Docker, Kubernetes and KubeVirt. Read tools run at once. Tools that change something only create a proposal that a person must approve in Aether; call get_proposal with the returned id to see the outcome.",
            }),
        ),
        "ping" => ok(id, json!({})),
        "tools/list" => ok(id, json!({"tools": mcp_tools()})),
        "tools/call" => {
            let params = msg.get("params").cloned().unwrap_or(json!({}));
            let Some(name) = params.get("name").and_then(Value::as_str) else {
                return Some(fail(id, -32602, "params.name is required"));
            };
            if name == "get_proposal" {
                let pid = params["arguments"]["id"].as_str().unwrap_or("");
                let found = proposals().into_iter().find(|p| p.id == pid);
                return Some(match found {
                    Some(p) => ok(
                        id,
                        json!({"content": [{"type": "text", "text": serde_json::to_string(&p).unwrap_or_default()}], "isError": false}),
                    ),
                    None => ok(
                        id,
                        json!({"content": [{"type": "text", "text": "no such proposal"}], "isError": true}),
                    ),
                });
            }
            if PROPOSABLE.contains(&name) {
                let args = params.get("arguments").cloned().unwrap_or(json!({}));
                if let Some(schema) = find_tool_schema(name) {
                    if let Some(missing) =
                        missing_required(&schema["function"]["parameters"], &args)
                    {
                        return Some(fail(id, -32602, &format!("missing argument: {missing}")));
                    }
                }
                let started = Instant::now();
                let made = propose(name, args);
                record(name, made.is_ok(), started.elapsed().as_millis() as u64);
                return Some(match made {
                    Ok(p) => {
                        audit("mcp_propose", name, &format!("proposed {}", p.id));
                        ok(
                            id,
                            json!({"content": [{"type": "text", "text": format!(
                                "Proposal {} is waiting for approval in Aether. Nothing has run. Call get_proposal with this id to check the outcome.", p.id)}],
                                "isError": false}),
                        )
                    }
                    Err(e) => ok(
                        id,
                        json!({"content": [{"type": "text", "text": e}], "isError": true}),
                    ),
                });
            }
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
    fn writes_are_proposals_and_exec_is_never_offered() {
        let tools = mcp_tools();
        for t in &tools {
            let name = t["name"].as_str().unwrap();
            assert!(t["inputSchema"].is_object());
            if tool_risk(name) != ToolRisk::Read && name != "get_proposal" {
                assert!(
                    PROPOSABLE.contains(&name),
                    "{name} offered without being proposable"
                );
                assert_eq!(t["annotations"]["readOnlyHint"], false);
            }
        }
        assert!(tools.iter().all(|t| t["name"] != "exec_command"));
        assert!(tools.iter().any(|t| t["name"] == "restart_workload"));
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
    async fn exec_command_is_refused() {
        let c = ctx();
        let r = handle(
            &c,
            &json!({"jsonrpc":"2.0","id":4,"method":"tools/call",
                    "params":{"name":"exec_command","arguments":{"command":"id"}}}),
        )
        .await
        .unwrap();
        assert_eq!(r["error"]["code"], -32602);
    }

    #[tokio::test]
    async fn a_write_waits_for_approval_and_can_be_rejected_once() {
        let c = ctx();
        let r = handle(
            &c,
            &json!({"jsonrpc":"2.0","id":6,"method":"tools/call",
                    "params":{"name":"create_ticket","arguments":{"title":"mcp-test-ticket"}}}),
        )
        .await
        .unwrap();
        assert_eq!(r["result"]["isError"], false);
        let text = r["result"]["content"][0]["text"].as_str().unwrap();
        let id = text.split_whitespace().nth(1).unwrap().to_string();
        let p = proposals().into_iter().find(|p| p.id == id).unwrap();
        assert_eq!(p.status, ProposalStatus::Pending);
        assert!(p.result.is_none(), "nothing may run before approval");
        assert_eq!(reject(&id).unwrap().status, ProposalStatus::Rejected);
        assert!(
            reject(&id).is_err(),
            "a decided proposal cannot be decided again"
        );
        assert!(
            approve(&id, &c).await.is_err(),
            "a rejected proposal cannot run"
        );
        let got = handle(
            &c,
            &json!({"jsonrpc":"2.0","id":7,"method":"tools/call",
                    "params":{"name":"get_proposal","arguments":{"id":id}}}),
        )
        .await
        .unwrap();
        assert!(got["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("rejected"));
    }

    #[tokio::test]
    async fn a_proposal_missing_a_required_argument_is_refused() {
        let c = ctx();
        let r = handle(
            &c,
            &json!({"jsonrpc":"2.0","id":8,"method":"tools/call",
                    "params":{"name":"restart_workload","arguments":{}}}),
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
