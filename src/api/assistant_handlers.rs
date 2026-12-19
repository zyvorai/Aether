// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! AI API handlers.

use super::handlers::{err_bad_request, ok_json};
use super::types::{ApiResponse, AppState};
use crate::assistant::agent::{tool_context, AssistantAgent};
use crate::assistant::diagnose::{DiagnoseRequest, DiagnoseResponse};
use crate::assistant::marketplace::{build_marketplace, install_agent, uninstall_agent};
use crate::assistant::memory::{
    purge_memory, read_assistant_memory, read_memory_settings, save_memory_settings,
    AssistantMemorySettings,
};
use crate::assistant::prompts::{
    delete_prompt, export_yaml, import_yaml, list_prompts, upsert_prompt, AssistantPrompt,
};
use crate::assistant::providers::{
    build_provider_status, delete_provider, list_providers_public, test_provider, upsert_provider,
    AssistantProviderConfig, AssistantProviderRegistry,
};
use axum::extract::{Path, State as AxumState};
use axum::http::{HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Deserialize;
use std::sync::LazyLock;

static ASSISTANT: LazyLock<AssistantAgent> = LazyLock::new(AssistantAgent::new);

fn with_deprecation(resp: Response) -> Response {
    let mut resp = resp;
    if let Ok(v) = HeaderValue::from_str("use /api/assistant/*") {
        resp.headers_mut().insert("Deprecation", v);
    }
    resp
}

#[derive(Debug, Deserialize)]
pub(crate) struct AssistantChatRequest {
    pub message: String,
    pub session_id: Option<String>,
    pub confirm_action_id: Option<String>,
    pub agent_focus: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct AssistantBatchConfirmRequest {
    pub session_id: String,
    pub action_ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct AssistantRouteRequest {
    pub message: String,
    pub agent_focus: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RunbookAuthorBody {
    pub prompt: String,
    pub workload: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PolicyExplainerBody {
    pub workload: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct TroubleshootRequest {
    pub workload: String,
    pub cluster: Option<String>,
    pub namespace: Option<String>,
    pub kind: Option<String>,
    pub include_assistant_summary: Option<bool>,
    #[serde(alias = "include_copilot_summary")]
    pub include_copilot_summary: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ProviderUpsertBody {
    #[serde(flatten)]
    pub config: AssistantProviderConfig,
    pub api_key: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PromptImportBody {
    pub yaml: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct MarketplaceInstallBody {
    pub agent_id: String,
}

pub(crate) async fn api_assistant_troubleshoot(
    AxumState(app_state): AxumState<AppState>,
    Json(req): Json<TroubleshootRequest>,
) -> impl IntoResponse {
    if req.workload.trim().is_empty() {
        return err_bad_request::<DiagnoseResponse>("workload is required").into_response();
    }
    let store = app_state.state.read().await;
    let diagnose_req = DiagnoseRequest {
        workload: req.workload.clone(),
        cluster: req.cluster.clone(),
        namespace: req.namespace.clone(),
        kind: req.kind.clone(),
    };
    let mut report =
        match crate::assistant::diagnose::diagnose_workload(&diagnose_req, &store).await {
            Ok(r) => r,
            Err(e) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(ApiResponse::<DiagnoseResponse> {
                        success: false,
                        data: None,
                        error: Some(e.to_string()),
                    }),
                )
                    .into_response();
            }
        };
    drop(store);

    let include = req
        .include_assistant_summary
        .or(req.include_copilot_summary)
        .unwrap_or(true);
    if include {
        let ctx = tool_context(
            app_state.state.clone(),
            app_state.state_path.clone(),
            crate::rbac::Role::Admin,
        );
        let prompt = format!(
            "Summarize this workload diagnosis in 2-3 sentences with root cause and recommended fix:\n{}",
            serde_json::to_string_pretty(&report).unwrap_or_default()
        );
        if let Ok(resp) = ASSISTANT.chat(&prompt, None, None, None, &ctx).await {
            report
                .evidence
                .insert(0, format!("AI summary: {}", resp.reply));
        }
    }
    ok_json(report).into_response()
}

pub(crate) async fn api_assistant_troubleshoot_fleet(
    AxumState(app_state): AxumState<AppState>,
) -> impl IntoResponse {
    let store = app_state.state.read().await;
    ok_json(crate::assistant::diagnose::diagnose_fleet(&store, 12).await).into_response()
}

pub(crate) async fn api_assistant_chat(
    AxumState(app_state): AxumState<AppState>,
    Json(req): Json<AssistantChatRequest>,
) -> impl IntoResponse {
    if req.message.trim().is_empty() {
        return err_bad_request::<serde_json::Value>("message is required").into_response();
    }
    let ctx = tool_context(
        app_state.state.clone(),
        app_state.state_path.clone(),
        crate::rbac::Role::Admin,
    );
    match ASSISTANT
        .chat(
            &req.message,
            req.session_id.as_deref(),
            req.confirm_action_id.as_deref(),
            req.agent_focus.as_deref(),
            &ctx,
        )
        .await
    {
        Ok(resp) => ok_json(resp).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ApiResponse::<serde_json::Value> {
                success: false,
                data: None,
                error: Some(e.to_string()),
            }),
        )
            .into_response(),
    }
}

pub(crate) async fn api_assistant_session(Path(id): Path<String>) -> impl IntoResponse {
    match ASSISTANT.get_session(&id) {
        Some(s) => ok_json(s).into_response(),
        None => err_bad_request::<serde_json::Value>("session not found").into_response(),
    }
}

pub(crate) async fn api_assistant_confirm(
    AxumState(app_state): AxumState<AppState>,
    Path(action_id): Path<String>,
    Json(req): Json<AssistantChatRequest>,
) -> impl IntoResponse {
    let ctx = tool_context(
        app_state.state.clone(),
        app_state.state_path.clone(),
        crate::rbac::Role::Operator,
    );
    match ASSISTANT
        .chat(
            "confirm action",
            req.session_id.as_deref(),
            Some(&action_id),
            req.agent_focus.as_deref(),
            &ctx,
        )
        .await
    {
        Ok(resp) => ok_json(resp).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ApiResponse::<serde_json::Value> {
                success: false,
                data: None,
                error: Some(e.to_string()),
            }),
        )
            .into_response(),
    }
}

pub(crate) async fn api_assistant_confirm_batch(
    AxumState(app_state): AxumState<AppState>,
    Json(req): Json<AssistantBatchConfirmRequest>,
) -> impl IntoResponse {
    if req.session_id.trim().is_empty() || req.action_ids.is_empty() {
        return err_bad_request::<serde_json::Value>("session_id and action_ids required")
            .into_response();
    }
    let ctx = tool_context(
        app_state.state.clone(),
        app_state.state_path.clone(),
        crate::rbac::Role::Operator,
    );
    match ASSISTANT
        .confirm_batch(&req.session_id, &req.action_ids, &ctx)
        .await
    {
        Ok(resp) => ok_json(resp).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(ApiResponse::<serde_json::Value> {
                success: false,
                data: None,
                error: Some(e.to_string()),
            }),
        )
            .into_response(),
    }
}

pub(crate) async fn api_assistant_insights(
    AxumState(app_state): AxumState<AppState>,
) -> impl IntoResponse {
    match crate::intelligence::assistant_os::build_assistant_insights(&app_state.state_path).await {
        Ok(r) => ok_json(r).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_intelligence_assistant_memory() -> impl IntoResponse {
    ok_json(read_assistant_memory()).into_response()
}

pub(crate) async fn api_intelligence_assistant_memory_settings(
    Json(settings): Json<AssistantMemorySettings>,
) -> impl IntoResponse {
    match save_memory_settings(&settings) {
        Ok(()) => ok_json(read_memory_settings()).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_intelligence_assistant_memory_purge() -> impl IntoResponse {
    match purge_memory() {
        Ok(()) => ok_json(serde_json::json!({"purged": true})).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_intelligence_assistant_route(
    Json(req): Json<AssistantRouteRequest>,
) -> impl IntoResponse {
    ok_json(crate::assistant::routing::route_message(
        &req.message,
        req.agent_focus.as_deref(),
    ))
    .into_response()
}

pub(crate) async fn api_intelligence_assistant_llm_status() -> impl IntoResponse {
    ok_json(build_provider_status()).into_response()
}

pub(crate) async fn api_intelligence_assistant_voice_lab() -> impl IntoResponse {
    ok_json(crate::intelligence::assistant_os::build_voice_assistant_lab()).into_response()
}

pub(crate) async fn api_intelligence_assistant_runbook(
    Json(req): Json<RunbookAuthorBody>,
) -> impl IntoResponse {
    if req.prompt.trim().is_empty() {
        return err_bad_request::<serde_json::Value>("prompt is required").into_response();
    }
    ok_json(crate::intelligence::assistant_os::author_runbook(
        &crate::intelligence::assistant_os::RunbookAuthorRequest {
            prompt: req.prompt,
            workload: req.workload,
        },
    ))
    .into_response()
}

pub(crate) async fn api_intelligence_assistant_policy_explain(
    AxumState(app_state): AxumState<AppState>,
    Json(req): Json<PolicyExplainerBody>,
) -> impl IntoResponse {
    match crate::intelligence::assistant_os::explain_policy_violations(
        &app_state.state_path,
        &crate::intelligence::assistant_os::PolicyExplainerRequest {
            workload: req.workload,
        },
    ) {
        Ok(report) => ok_json(report).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_intelligence_assistant_audit() -> impl IntoResponse {
    ok_json(crate::intelligence::assistant_os::read_assistant_audit(50)).into_response()
}

pub(crate) async fn api_intelligence_assistant_rbac_scopes() -> impl IntoResponse {
    ok_json(
        crate::intelligence::assistant_os::build_assistant_rbac_scopes(crate::rbac::Role::Admin),
    )
    .into_response()
}

pub(crate) async fn api_assistant_providers_list() -> impl IntoResponse {
    ok_json(list_providers_public()).into_response()
}

pub(crate) async fn api_assistant_providers_upsert(
    Json(body): Json<ProviderUpsertBody>,
) -> impl IntoResponse {
    match upsert_provider(body.config, body.api_key.as_deref()) {
        Ok(p) => ok_json(p).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_providers_delete(Path(id): Path<String>) -> impl IntoResponse {
    match delete_provider(&id) {
        Ok(deleted) => ok_json(serde_json::json!({"deleted": deleted})).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_providers_test(Path(id): Path<String>) -> impl IntoResponse {
    match test_provider(&id).await {
        Ok(r) => ok_json(r).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_providers_status() -> impl IntoResponse {
    ok_json(build_provider_status()).into_response()
}

pub(crate) async fn api_assistant_providers_save_registry(
    Json(reg): Json<AssistantProviderRegistry>,
) -> impl IntoResponse {
    match crate::assistant::providers::registry::save_registry(&reg) {
        Ok(()) => ok_json(list_providers_public()).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_prompts_list() -> impl IntoResponse {
    ok_json(list_prompts()).into_response()
}

pub(crate) async fn api_assistant_prompts_upsert(
    Json(prompt): Json<AssistantPrompt>,
) -> impl IntoResponse {
    match upsert_prompt(prompt) {
        Ok(p) => ok_json(p).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_prompts_delete(Path(id): Path<String>) -> impl IntoResponse {
    match delete_prompt(&id) {
        Ok(deleted) => ok_json(serde_json::json!({"deleted": deleted})).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_prompts_export() -> impl IntoResponse {
    match export_yaml() {
        Ok(yaml) => ok_json(serde_json::json!({"yaml": yaml})).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_prompts_import(
    Json(body): Json<PromptImportBody>,
) -> impl IntoResponse {
    match import_yaml(&body.yaml) {
        Ok(lib) => ok_json(lib).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_marketplace() -> impl IntoResponse {
    ok_json(build_marketplace()).into_response()
}

pub(crate) async fn api_assistant_marketplace_install(
    Json(body): Json<MarketplaceInstallBody>,
) -> impl IntoResponse {
    match install_agent(&body.agent_id) {
        Ok(r) => ok_json(r).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_marketplace_uninstall(
    Json(body): Json<MarketplaceInstallBody>,
) -> impl IntoResponse {
    match uninstall_agent(&body.agent_id) {
        Ok(r) => ok_json(r).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e.to_string()).into_response(),
    }
}

pub(crate) async fn api_assistant_agents_list() -> impl IntoResponse {
    ok_json(crate::assistant::agents::all_agents()).into_response()
}

// Deprecated /api/copilot/* aliases
pub(crate) async fn api_copilot_chat(
    state: AxumState<AppState>,
    req: Json<AssistantChatRequest>,
) -> impl IntoResponse {
    with_deprecation(api_assistant_chat(state, req).await.into_response())
}

pub(crate) async fn api_copilot_troubleshoot(
    state: AxumState<AppState>,
    req: Json<TroubleshootRequest>,
) -> impl IntoResponse {
    with_deprecation(api_assistant_troubleshoot(state, req).await.into_response())
}

pub(crate) async fn api_copilot_troubleshoot_fleet(
    state: AxumState<AppState>,
) -> impl IntoResponse {
    with_deprecation(
        api_assistant_troubleshoot_fleet(state)
            .await
            .into_response(),
    )
}

pub(crate) async fn api_copilot_session(id: Path<String>) -> impl IntoResponse {
    with_deprecation(api_assistant_session(id).await.into_response())
}

pub(crate) async fn api_copilot_confirm(
    state: AxumState<AppState>,
    action_id: Path<String>,
    req: Json<AssistantChatRequest>,
) -> impl IntoResponse {
    with_deprecation(
        api_assistant_confirm(state, action_id, req)
            .await
            .into_response(),
    )
}

pub(crate) async fn api_copilot_confirm_batch(
    state: AxumState<AppState>,
    req: Json<AssistantBatchConfirmRequest>,
) -> impl IntoResponse {
    with_deprecation(
        api_assistant_confirm_batch(state, req)
            .await
            .into_response(),
    )
}

pub(crate) async fn api_intelligence_copilot_memory() -> impl IntoResponse {
    with_deprecation(api_intelligence_assistant_memory().await.into_response())
}

pub(crate) async fn api_intelligence_copilot_route(
    req: Json<AssistantRouteRequest>,
) -> impl IntoResponse {
    with_deprecation(api_intelligence_assistant_route(req).await.into_response())
}

pub(crate) async fn api_intelligence_copilot_llm_status() -> impl IntoResponse {
    with_deprecation(
        api_intelligence_assistant_llm_status()
            .await
            .into_response(),
    )
}

pub(crate) async fn api_intelligence_copilot_voice_lab() -> impl IntoResponse {
    with_deprecation(api_intelligence_assistant_voice_lab().await.into_response())
}

pub(crate) async fn api_intelligence_copilot_runbook(
    req: Json<RunbookAuthorBody>,
) -> impl IntoResponse {
    with_deprecation(
        api_intelligence_assistant_runbook(req)
            .await
            .into_response(),
    )
}

pub(crate) async fn api_intelligence_copilot_policy_explain(
    state: AxumState<AppState>,
    req: Json<PolicyExplainerBody>,
) -> impl IntoResponse {
    with_deprecation(
        api_intelligence_assistant_policy_explain(state, req)
            .await
            .into_response(),
    )
}

pub(crate) async fn api_intelligence_copilot_audit() -> impl IntoResponse {
    with_deprecation(api_intelligence_assistant_audit().await.into_response())
}

pub(crate) async fn api_intelligence_copilot_rbac_scopes() -> impl IntoResponse {
    with_deprecation(
        api_intelligence_assistant_rbac_scopes()
            .await
            .into_response(),
    )
}

/// MCP endpoint: one JSON-RPC message (or a batch) per POST.
pub(crate) async fn api_mcp(
    AxumState(app_state): AxumState<AppState>,
    Json(body): Json<serde_json::Value>,
) -> Response {
    use crate::assistant::mcp;
    let ctx = tool_context(
        app_state.state.clone(),
        app_state.state_path.clone(),
        crate::rbac::Role::Viewer,
    );
    if let Some(batch) = body.as_array() {
        let mut out = Vec::new();
        for msg in batch {
            if let Some(r) = mcp::handle(&ctx, msg).await {
                out.push(r);
            }
        }
        return if out.is_empty() {
            StatusCode::ACCEPTED.into_response()
        } else {
            Json(out).into_response()
        };
    }
    match mcp::handle(&ctx, &body).await {
        Some(r) => Json(r).into_response(),
        None => StatusCode::ACCEPTED.into_response(),
    }
}

/// What the dashboard shows: how to connect, what is offered, what was called.
pub(crate) async fn api_mcp_status() -> impl IntoResponse {
    use crate::assistant::mcp;
    ok_json(serde_json::json!({
        "protocol": mcp::PROTOCOL_VERSION,
        "transport": "http",
        "path": "/api/mcp",
        "tools": mcp::mcp_tools(),
        "calls": mcp::recent_calls(),
        "proposals": mcp::proposals(),
    }))
}

pub(crate) async fn api_mcp_approve(
    AxumState(app_state): AxumState<AppState>,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let ctx = tool_context(
        app_state.state.clone(),
        app_state.state_path.clone(),
        crate::rbac::Role::Operator,
    );
    match crate::assistant::mcp::approve(&id, &ctx).await {
        Ok(p) => ok_json(p).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e).into_response(),
    }
}

pub(crate) async fn api_mcp_reject(Path(id): Path<String>) -> impl IntoResponse {
    match crate::assistant::mcp::reject(&id) {
        Ok(p) => ok_json(p).into_response(),
        Err(e) => err_bad_request::<serde_json::Value>(&e).into_response(),
    }
}
