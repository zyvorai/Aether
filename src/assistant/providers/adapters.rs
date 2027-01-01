// Copyright 2027 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! LLM provider adapters for AI.

use crate::assistant::provider::{ChatMessage, LlmProvider, LlmResponse, ToolCallRequest};
use crate::assistant::providers::models;
use anyhow::{Context, Result};
use async_trait::async_trait;

pub struct OpenAiCompatibleProvider {
    pub api_key: String,
    pub model: String,
    pub base_url: String,
    pub organization_id: Option<String>,
}

#[async_trait]
impl LlmProvider for OpenAiCompatibleProvider {
    async fn chat(
        &self,
        messages: &[ChatMessage],
        tools_json: &serde_json::Value,
    ) -> Result<LlmResponse> {
        let client = reqwest::Client::new();
        let body = openai_body(&self.model, messages, tools_json);
        let url = format!("{}/chat/completions", self.base_url.trim_end_matches('/'));
        let mut req = client.post(&url).json(&body);
        if !self.api_key.is_empty() {
            req = req.bearer_auth(&self.api_key);
        }
        if let Some(org) = &self.organization_id {
            req = req.header("OpenAI-Organization", org.as_str());
        }
        let resp: serde_json::Value = req.send().await?.error_for_status()?.json().await?;
        parse_openai_response(resp)
    }
}

pub struct AnthropicProvider {
    pub api_key: String,
    pub model: String,
    pub base_url: String,
}

#[async_trait]
impl LlmProvider for AnthropicProvider {
    async fn chat(
        &self,
        messages: &[ChatMessage],
        tools_json: &serde_json::Value,
    ) -> Result<LlmResponse> {
        let client = reqwest::Client::new();
        let mut body = anthropic_body(&self.model, messages, tools_json);
        let url = format!("{}/v1/messages", self.base_url.trim_end_matches('/'));
        let mut req = client
            .post(&url)
            .header("x-api-key", &self.api_key)
            .header("anthropic-version", "2023-06-01");
        // If the model declines a request, let the API pick another to answer.
        // Only Anthropic's own endpoint and this model are known to accept it.
        if self.base_url.trim_end_matches('/') == "https://api.anthropic.com"
            && self.model == models::ANTHROPIC_DEFAULT
        {
            body["fallbacks"] = "default".into();
            req = req.header("anthropic-beta", "server-side-fallback-2026-07-01");
        }
        let resp: serde_json::Value = req
            .json(&body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        parse_anthropic_response(&resp)
    }
}

fn openai_body(
    model: &str,
    messages: &[ChatMessage],
    tools_json: &serde_json::Value,
) -> serde_json::Value {
    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "tools": tools_json,
    });
    if let Some(effort) = models::chat_reasoning_effort(model) {
        body["reasoning_effort"] = effort.into();
    }
    body
}

fn anthropic_body(
    model: &str,
    messages: &[ChatMessage],
    tools_json: &serde_json::Value,
) -> serde_json::Value {
    let system = messages
        .iter()
        .find(|m| m.role == "system")
        .map(|m| m.content.clone())
        .unwrap_or_default();
    // Empty turns are refused.
    let mut msgs: Vec<_> = messages
        .iter()
        .filter(|m| m.role != "system" && !m.content.is_empty())
        .map(|m| {
            serde_json::json!({
                "role": if m.role == "assistant" { "assistant" } else { "user" },
                "content": m.content,
            })
        })
        .collect();
    // Current models cannot continue a turn of their own, which is how the
    // history ends after a confirmed action.
    if msgs.last().is_some_and(|m| m["role"] == "assistant") {
        msgs.push(serde_json::json!({"role": "user", "content": "Continue."}));
    }
    // Thinking counts against this limit, so leave room for it.
    let mut body = serde_json::json!({
        "model": model,
        "max_tokens": 16000,
        "messages": msgs,
    });
    if !system.is_empty() {
        body["system"] = system.into();
    }
    let tools = anthropic_tools(tools_json);
    if !tools.is_empty() {
        body["tools"] = tools.into();
    }
    body
}

/// The tools are defined in OpenAI's form; Anthropic has its own.
fn anthropic_tools(tools_json: &serde_json::Value) -> Vec<serde_json::Value> {
    tools_json
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|tool| {
            let function = tool.get("function")?;
            Some(serde_json::json!({
                "name": function.get("name")?,
                "description": function.get("description").cloned().unwrap_or_default(),
                "input_schema": function.get("parameters").cloned()
                    .unwrap_or_else(|| serde_json::json!({"type": "object"})),
            }))
        })
        .collect()
}

fn parse_anthropic_response(resp: &serde_json::Value) -> Result<LlmResponse> {
    let stop = resp.get("stop_reason").and_then(|v| v.as_str());
    if stop == Some("refusal") {
        anyhow::bail!("the model declined this request");
    }
    let blocks = resp
        .get("content")
        .and_then(|v| v.as_array())
        .context("missing LLM response content")?;
    let of_type = |kind: &'static str| {
        blocks
            .iter()
            .filter(move |b| b.get("type").and_then(|v| v.as_str()) == Some(kind))
    };
    // A thinking block usually comes first, so take the text blocks by type.
    let content: String = of_type("text")
        .filter_map(|b| b.get("text").and_then(|v| v.as_str()))
        .collect();
    let tool_calls: Vec<_> = of_type("tool_use")
        .filter_map(|block| {
            Some(ToolCallRequest {
                id: block.get("id")?.as_str()?.to_string(),
                name: block.get("name")?.as_str()?.to_string(),
                arguments: block
                    .get("input")
                    .cloned()
                    .unwrap_or_else(|| serde_json::json!({})),
            })
        })
        .collect();
    // A call cut off part way must not run.
    if stop == Some("max_tokens") && !tool_calls.is_empty() {
        anyhow::bail!("the reply was cut off in the middle of a tool call");
    }
    Ok(LlmResponse {
        content,
        tool_calls,
    })
}

pub struct GeminiProvider {
    pub api_key: String,
    pub model: String,
    pub base_url: String,
}

#[async_trait]
impl LlmProvider for GeminiProvider {
    async fn chat(
        &self,
        messages: &[ChatMessage],
        _tools_json: &serde_json::Value,
    ) -> Result<LlmResponse> {
        let client = reqwest::Client::new();
        let contents: Vec<_> = messages
            .iter()
            .filter(|m| m.role != "system")
            .map(|m| {
                serde_json::json!({
                    "role": if m.role == "assistant" { "model" } else { "user" },
                    "parts": [{"text": m.content}],
                })
            })
            .collect();
        let url = format!(
            "{}/models/{}:generateContent?key={}",
            self.base_url.trim_end_matches('/'),
            self.model,
            self.api_key
        );
        let resp: serde_json::Value = client
            .post(&url)
            .json(&serde_json::json!({ "contents": contents }))
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let content = resp
            .pointer("/candidates/0/content/parts/0/text")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        Ok(LlmResponse {
            content,
            tool_calls: Vec::new(),
        })
    }
}

pub struct OllamaProvider {
    pub base_url: String,
    pub model: String,
}

#[async_trait]
impl LlmProvider for OllamaProvider {
    async fn chat(
        &self,
        messages: &[ChatMessage],
        tools_json: &serde_json::Value,
    ) -> Result<LlmResponse> {
        let client = reqwest::Client::new();
        let url = format!("{}/api/chat", self.base_url.trim_end_matches('/'));
        let body = serde_json::json!({
            "model": self.model,
            "messages": messages,
            "stream": false,
            "tools": tools_json,
        });
        let resp: serde_json::Value = client
            .post(&url)
            .json(&body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let content = resp
            .pointer("/message/content")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        Ok(LlmResponse {
            content,
            tool_calls: Vec::new(),
        })
    }
}

fn parse_openai_response(resp: serde_json::Value) -> Result<LlmResponse> {
    let choice = resp
        .pointer("/choices/0/message")
        .context("missing LLM response message")?;
    let content = choice
        .get("content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let tool_calls = choice
        .get("tool_calls")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|tc| {
                    Some(ToolCallRequest {
                        id: tc.get("id")?.as_str()?.to_string(),
                        name: tc.pointer("/function/name")?.as_str()?.to_string(),
                        arguments: serde_json::from_str(
                            tc.pointer("/function/arguments")?.as_str().unwrap_or("{}"),
                        )
                        .unwrap_or(serde_json::json!({})),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(LlmResponse {
        content,
        tool_calls,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assistant::tools::tools_openai_schema;
    use serde_json::json;

    fn message(role: &str, content: &str) -> ChatMessage {
        ChatMessage {
            role: role.into(),
            content: content.into(),
        }
    }

    #[test]
    fn every_tool_is_sent_in_anthropic_form() {
        let ours = tools_openai_schema();
        let tools = anthropic_tools(&ours);
        assert_eq!(tools.len(), ours.as_array().unwrap().len());
        for tool in tools {
            assert!(tool["name"].is_string(), "{tool}");
            assert_eq!(tool["input_schema"]["type"], "object", "{tool}");
            assert!(tool.get("function").is_none() && tool.get("type").is_none());
        }
    }

    #[test]
    fn history_never_ends_with_the_assistant() {
        let history = [
            message("system", "s"),
            message("user", "restart it"),
            message("assistant", ""),
            message("assistant", "Executed restart_workload"),
        ];
        let body = anthropic_body("m", &history, &json!([]));
        assert_eq!(body["system"], "s");
        assert_eq!(body["messages"].as_array().unwrap().len(), 3);
        assert_eq!(body["messages"][2]["role"], "user");
    }

    #[test]
    fn text_after_thinking_is_read() {
        let reply = json!({"stop_reason": "tool_use", "content": [
            {"type": "thinking", "thinking": "", "signature": "x"},
            {"type": "text", "text": "Checking."},
            {"type": "tool_use", "id": "t1", "name": "list_workloads", "input": {}},
        ]});
        let parsed = parse_anthropic_response(&reply).unwrap();
        assert_eq!(parsed.content, "Checking.");
        assert_eq!(parsed.tool_calls[0].name, "list_workloads");
    }

    #[test]
    fn refused_and_cut_off_replies_run_nothing() {
        let refused = json!({"stop_reason": "refusal", "content": []});
        assert!(parse_anthropic_response(&refused).is_err());
        let cut = json!({"stop_reason": "max_tokens", "content": [
            {"type": "tool_use", "id": "t1", "name": "exec_command", "input": {}},
        ]});
        assert!(parse_anthropic_response(&cut).is_err());
    }

    #[test]
    fn gpt6_gets_tools_with_reasoning_off() {
        let body = openai_body("gpt-6-luna", &[], &json!([]));
        assert_eq!(body["reasoning_effort"], "none");
        let body = openai_body("llama3.2", &[], &json!([]));
        assert!(body.get("reasoning_effort").is_none());
    }

    #[test]
    fn retired_models_are_replaced() {
        assert_eq!(models::current("gpt-4o-mini"), "gpt-6-luna");
        assert_eq!(
            models::current("claude-sonnet-4-20250514"),
            "claude-sonnet-5-6"
        );
        assert_eq!(models::current("my-model"), "my-model");
    }
}
