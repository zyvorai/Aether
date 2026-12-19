// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! Deprecated — re-exports from assistant_os.
pub use super::assistant_os::*;

// Legacy type aliases
pub type CopilotMemoryEntry = crate::assistant::memory::AssistantMemoryEntry;
pub type CopilotMemoryReport = crate::assistant::memory::AssistantMemoryReport;
pub type CopilotAuditEntry = super::assistant_os::AssistantAuditEntry;
pub type CopilotAuditReport = super::assistant_os::AssistantAuditReport;
pub type CopilotRbacScopesReport = super::assistant_os::AssistantRbacScopesReport;
pub type CopilotToolScope = super::assistant_os::AssistantToolScope;
pub type VoiceCopilotLabReport = super::assistant_os::VoiceAssistantLabReport;

pub fn read_copilot_memory() -> super::assistant_os::AssistantMemoryReport {
    crate::assistant::memory::read_assistant_memory()
}

pub fn write_copilot_memory_entry(
    entry: CopilotMemoryEntry,
) -> anyhow::Result<CopilotMemoryReport> {
    crate::assistant::memory::write_assistant_memory_entry(entry)
}

pub fn append_copilot_audit(entry: CopilotAuditEntry) -> anyhow::Result<()> {
    super::assistant_os::append_assistant_audit(entry)
}

pub fn read_copilot_audit(limit: usize) -> CopilotAuditReport {
    super::assistant_os::read_assistant_audit(limit)
}

pub fn route_copilot_agent(message: &str) -> super::assistant_os::MultiAgentRouteReport {
    super::assistant_os::route_assistant_agent(message)
}

pub fn build_copilot_rbac_scopes(role: crate::rbac::Role) -> CopilotRbacScopesReport {
    super::assistant_os::build_assistant_rbac_scopes(role)
}

pub fn build_voice_copilot_lab() -> VoiceCopilotLabReport {
    super::assistant_os::build_voice_assistant_lab()
}
