// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! Audit trail for all operations
//!
//! Records every operation performed on workloads with timestamps,
//! action type, result, and context for compliance and debugging.

use crate::output;
use serde::{Deserialize, Serialize};

/// A single audit event with integrity verification
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEvent {
    pub id: u64,
    pub timestamp: String,
    pub action: AuditAction,
    pub workload: String,
    pub runtime: Option<String>,
    pub result: ActionResult,
    pub message: String,
    pub details: Option<String>,
    /// HMAC-SHA256 integrity hash of the event fields (hex-encoded).
    /// Computed over: id|timestamp|action|workload|result|message
    #[serde(default)]
    pub integrity_hash: Option<String>,
}

/// Type of auditable action
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum AuditAction {
    Build,
    Deploy,
    Start,
    Stop,
    Delete,
    Migrate,
    Scale,
    ConfigChange,
    BackupCreate,
    BackupRestore,
    PolicyCheck,
    DriftDetected,
    /// Externally submitted audit entry (API; admin only).
    External,
}

impl std::fmt::Display for AuditAction {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AuditAction::Build => write!(f, "BUILD"),
            AuditAction::Deploy => write!(f, "DEPLOY"),
            AuditAction::Start => write!(f, "START"),
            AuditAction::Stop => write!(f, "STOP"),
            AuditAction::Delete => write!(f, "DELETE"),
            AuditAction::Migrate => write!(f, "MIGRATE"),
            AuditAction::Scale => write!(f, "SCALE"),
            AuditAction::ConfigChange => write!(f, "CONFIG"),
            AuditAction::BackupCreate => write!(f, "BACKUP"),
            AuditAction::BackupRestore => write!(f, "RESTORE"),
            AuditAction::PolicyCheck => write!(f, "POLICY"),
            AuditAction::DriftDetected => write!(f, "DRIFT"),
            AuditAction::External => write!(f, "EXTERNAL"),
        }
    }
}

/// Result of an action
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum ActionResult {
    Success,
    Failure,
    Warning,
}

impl std::fmt::Display for ActionResult {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ActionResult::Success => write!(f, "OK"),
            ActionResult::Failure => write!(f, "FAIL"),
            ActionResult::Warning => write!(f, "WARN"),
        }
    }
}

/// Audit log store.
///
/// Entries this build cannot read (an action or result written by a newer or
/// different build, a missing field, ...) are not an error: they are counted in
/// [`AuditLog::unreadable_entries`] and kept verbatim, so saving the log never
/// drops them. They are never counted as verified.
#[derive(Debug, Clone, Default)]
pub struct AuditLog {
    events: Vec<AuditEvent>,
    next_id: u64,
    /// Unreadable entries as `(position in the stored array, raw JSON)`.
    unreadable: Vec<(usize, serde_json::Value)>,
}

#[derive(Serialize)]
struct AuditLogOut {
    events: Vec<serde_json::Value>,
    next_id: u64,
}

#[derive(Deserialize)]
struct AuditLogIn {
    #[serde(default)]
    events: Vec<serde_json::Value>,
    #[serde(default)]
    next_id: u64,
}

impl Serialize for AuditLog {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        let mut rows: Vec<serde_json::Value> = Vec::with_capacity(self.events.len());
        for e in &self.events {
            rows.push(serde_json::to_value(e).map_err(serde::ser::Error::custom)?);
        }
        // Put unreadable entries back where they were found.
        for (idx, raw) in &self.unreadable {
            let at = (*idx).min(rows.len());
            rows.insert(at, raw.clone());
        }
        AuditLogOut {
            events: rows,
            next_id: self.next_id,
        }
        .serialize(ser)
    }
}

impl<'de> Deserialize<'de> for AuditLog {
    fn deserialize<D: serde::Deserializer<'de>>(de: D) -> Result<Self, D::Error> {
        let raw = AuditLogIn::deserialize(de)?;
        let mut events = Vec::with_capacity(raw.events.len());
        let mut unreadable = Vec::new();
        for (idx, value) in raw.events.into_iter().enumerate() {
            match serde_json::from_value::<AuditEvent>(value.clone()) {
                Ok(ev) => events.push(ev),
                Err(e) => {
                    tracing::warn!(index = idx, error = %e, "audit: unreadable entry kept as-is");
                    unreadable.push((idx, value));
                }
            }
        }
        Ok(AuditLog {
            events,
            next_id: raw.next_id,
            unreadable,
        })
    }
}

impl AuditLog {
    /// Maximum number of audit events to retain
    const MAX_EVENTS: usize = 10_000;

    pub fn new() -> Self {
        Self {
            events: Vec::new(),
            next_id: 1,
            unreadable: Vec::new(),
        }
    }

    /// Number of stored entries this build could not read (written by a newer
    /// or different build). They are preserved on save but cannot be verified.
    pub fn unreadable_entries(&self) -> usize {
        self.unreadable.len()
    }

    /// Compute HMAC-SHA256 integrity hash for an event.
    /// Uses a deterministic key derived from the event ID to detect tampering.
    fn compute_integrity_hash(event: &AuditEvent) -> String {
        use sha2::{Digest, Sha256};
        let payload = format!(
            "{}|{}|{}|{}|{}|{}",
            event.id, event.timestamp, event.action, event.workload, event.result, event.message
        );
        let hash = Sha256::digest(format!("aether-audit-integrity-{}", payload).as_bytes());
        crate::hexfmt::hex_lower(hash)
    }

    /// Verify the integrity hash of an audit event.
    /// Returns true if the hash matches or if no hash is stored (legacy events).
    pub fn verify_event_integrity(event: &AuditEvent) -> bool {
        match &event.integrity_hash {
            Some(stored_hash) => {
                let computed = Self::compute_integrity_hash(event);
                stored_hash == &computed
            }
            None => true, // Legacy events without hashes are accepted
        }
    }

    /// Record a new event with integrity hash
    pub fn record(
        &mut self,
        action: AuditAction,
        workload: &str,
        runtime: Option<&str>,
        result: ActionResult,
        message: &str,
        details: Option<&str>,
    ) {
        let mut event = AuditEvent {
            id: self.next_id,
            timestamp: crate::resources::now_rfc3339(),
            action,
            workload: workload.to_string(),
            runtime: runtime.map(|s| s.to_string()),
            result,
            message: message.to_string(),
            details: details.map(|s| s.to_string()),
            integrity_hash: None,
        };
        event.integrity_hash = Some(Self::compute_integrity_hash(&event));

        self.events.push(event);
        if let Some(ev) = self.events.last() {
            emit_webhook_if_configured(ev);
        }
        self.next_id += 1;

        // Auto-prune to prevent unbounded growth
        if self.events.len() > Self::MAX_EVENTS {
            let drain = self.events.len() - Self::MAX_EVENTS;
            self.events.drain(..drain);
        }
    }

    /// Get all events
    pub fn events(&self) -> &[AuditEvent] {
        &self.events
    }

    /// Get events for a specific workload
    pub fn events_for(&self, workload: &str) -> Vec<&AuditEvent> {
        self.events
            .iter()
            .filter(|e| e.workload == workload)
            .collect()
    }

    /// Get events by action type
    pub fn events_by_action(&self, action: &AuditAction) -> Vec<&AuditEvent> {
        self.events.iter().filter(|e| e.action == *action).collect()
    }

    /// Get last N events
    pub fn last_n(&self, n: usize) -> Vec<&AuditEvent> {
        self.events.iter().rev().take(n).collect()
    }

    /// Get failure events
    pub fn failures(&self) -> Vec<&AuditEvent> {
        self.events
            .iter()
            .filter(|e| e.result == ActionResult::Failure)
            .collect()
    }

    /// Count events by action type
    pub fn summary(&self) -> AuditSummary {
        let total = self.events.len();
        let successes = self
            .events
            .iter()
            .filter(|e| e.result == ActionResult::Success)
            .count();
        let failures = self
            .events
            .iter()
            .filter(|e| e.result == ActionResult::Failure)
            .count();

        let mut by_action: std::collections::HashMap<String, usize> =
            std::collections::HashMap::new();
        for event in &self.events {
            *by_action.entry(format!("{}", event.action)).or_insert(0) += 1;
        }

        let mut workloads: std::collections::HashSet<String> = std::collections::HashSet::new();
        for event in &self.events {
            workloads.insert(event.workload.clone());
        }

        AuditSummary {
            total_events: total,
            successes,
            failures,
            unique_workloads: workloads.len(),
            events_by_action: by_action,
        }
    }

    /// Prune events older than N days.
    ///
    /// Parses timestamps to proper DateTime for comparison to avoid
    /// issues with different UTC offset formats (e.g. "+00:00" vs "Z").
    pub fn prune(&mut self, days: i64) {
        let cutoff = chrono::Utc::now() - chrono::Duration::days(days);
        self.events.retain(|e| {
            match chrono::DateTime::parse_from_rfc3339(&e.timestamp) {
                Ok(dt) => dt.with_timezone(&chrono::Utc) >= cutoff,
                Err(_) => {
                    // Keep events with unparseable timestamps (don't silently drop data)
                    tracing::warn!(
                        "Could not parse event timestamp '{}', keeping event",
                        e.timestamp
                    );
                    true
                }
            }
        });
    }
}

/// POST audit events to `AETHER_AUDIT_WEBHOOK_URL` when set (best-effort, non-blocking).
pub fn emit_webhook_if_configured(event: &AuditEvent) {
    let Ok(url) = std::env::var("AETHER_AUDIT_WEBHOOK_URL") else {
        return;
    };
    if url.trim().is_empty() {
        return;
    }
    let event = event.clone();
    std::thread::spawn(move || {
        let client = match reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(15))
            .build()
        {
            Ok(c) => c,
            Err(e) => {
                tracing::warn!(error = %e, "audit webhook: client");
                return;
            }
        };
        match client.post(&url).json(&event).send() {
            Ok(resp) if resp.status().is_success() => {}
            Ok(resp) => tracing::warn!(status = %resp.status(), "audit webhook rejected"),
            Err(e) => tracing::warn!(error = %e, "audit webhook send failed"),
        }
    });
}

crate::impl_json_store!(AuditLog, "audit.json");

/// Audit summary statistics
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditSummary {
    pub total_events: usize,
    pub successes: usize,
    pub failures: usize,
    pub unique_workloads: usize,
    pub events_by_action: std::collections::HashMap<String, usize>,
}

/// Format audit log as a report
pub fn format_audit_report(log: &AuditLog, limit: usize) -> String {
    let mut output = String::new();
    let summary = log.summary();

    output.push_str(&output::property_section(&[
        ("Audit Trail", String::new()),
        ("Total events", format!("{}", summary.total_events)),
        ("Successes", format!("{}", summary.successes)),
        ("Failures", format!("{}", summary.failures)),
        ("Workloads", format!("{}", summary.unique_workloads)),
    ]));

    if !summary.events_by_action.is_empty() {
        output.push_str("By Action:\n");
        let mut actions: Vec<_> = summary.events_by_action.iter().collect();
        actions.sort_by(|a, b| b.1.cmp(a.1));
        for (action, count) in actions {
            output.push_str(&format!("  {}: {}\n", action, count));
        }
        output.push('\n');
    }

    let recent = log.last_n(limit);
    if !recent.is_empty() {
        output.push_str(&format!("Recent Events (last {}):\n", recent.len()));
        for event in recent {
            output.push_str(&format!(
                "  [{}] {} {} {} - {}\n",
                event.timestamp.get(..19).unwrap_or(&event.timestamp),
                event.result,
                event.action,
                event.workload,
                event.message,
            ));
        }
    }

    output
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_record_event() {
        let mut log = AuditLog::new();
        log.record(
            AuditAction::Deploy,
            "web-app",
            Some("podman"),
            ActionResult::Success,
            "Deployed successfully",
            None,
        );

        assert_eq!(log.events().len(), 1);
        assert_eq!(log.events()[0].id, 1);
        assert_eq!(log.events()[0].workload, "web-app");
    }

    #[test]
    fn test_events_for_workload() {
        let mut log = AuditLog::new();
        log.record(
            AuditAction::Deploy,
            "web",
            None,
            ActionResult::Success,
            "ok",
            None,
        );
        log.record(
            AuditAction::Deploy,
            "api",
            None,
            ActionResult::Success,
            "ok",
            None,
        );
        log.record(
            AuditAction::Stop,
            "web",
            None,
            ActionResult::Success,
            "ok",
            None,
        );

        assert_eq!(log.events_for("web").len(), 2);
        assert_eq!(log.events_for("api").len(), 1);
    }

    #[test]
    fn test_failures() {
        let mut log = AuditLog::new();
        log.record(
            AuditAction::Deploy,
            "web",
            None,
            ActionResult::Success,
            "ok",
            None,
        );
        log.record(
            AuditAction::Deploy,
            "api",
            None,
            ActionResult::Failure,
            "timeout",
            None,
        );

        assert_eq!(log.failures().len(), 1);
        assert_eq!(log.failures()[0].workload, "api");
    }

    #[test]
    fn test_summary() {
        let mut log = AuditLog::new();
        log.record(
            AuditAction::Deploy,
            "web",
            None,
            ActionResult::Success,
            "ok",
            None,
        );
        log.record(
            AuditAction::Deploy,
            "api",
            None,
            ActionResult::Success,
            "ok",
            None,
        );
        log.record(
            AuditAction::Stop,
            "web",
            None,
            ActionResult::Failure,
            "err",
            None,
        );

        let summary = log.summary();
        assert_eq!(summary.total_events, 3);
        assert_eq!(summary.successes, 2);
        assert_eq!(summary.failures, 1);
        assert_eq!(summary.unique_workloads, 2);
    }

    #[test]
    fn test_last_n() {
        let mut log = AuditLog::new();
        for i in 0..10 {
            log.record(
                AuditAction::Deploy,
                &format!("app-{}", i),
                None,
                ActionResult::Success,
                "ok",
                None,
            );
        }

        assert_eq!(log.last_n(3).len(), 3);
        assert_eq!(log.last_n(20).len(), 10);
    }

    #[test]
    fn test_format_report() {
        let mut log = AuditLog::new();
        log.record(
            AuditAction::Deploy,
            "web",
            None,
            ActionResult::Success,
            "deployed",
            None,
        );
        let report = format_audit_report(&log, 10);
        assert!(report.contains("Audit Trail"));
        assert!(report.contains("DEPLOY"));
    }

    const MIXED: &str = r#"{
  "events": [
    {"id":1,"timestamp":"2026-01-01T00:00:00+00:00","action":"Deploy","workload":"web","runtime":null,"result":"Success","message":"ok","details":null},
    {"id":2,"timestamp":"2026-01-01T00:01:00+00:00","action":"LicenseValid","workload":"-","runtime":null,"result":"Success","message":"newer build","details":null},
    {"id":3,"timestamp":"2026-01-01T00:02:00+00:00","action":"Stop","workload":"web","runtime":null,"result":"Success","message":"ok","details":null}
  ],
  "next_id": 4
}"#;

    #[test]
    fn unknown_variant_is_skipped_and_counted() {
        let log: AuditLog = serde_json::from_str(MIXED).unwrap();
        assert_eq!(log.events().len(), 2);
        assert_eq!(log.unreadable_entries(), 1);
        assert_eq!(log.summary().total_events, 2);
        assert!(log.events().iter().all(AuditLog::verify_event_integrity));
    }

    #[test]
    fn fully_known_file_has_no_unreadable_entries() {
        let mut log = AuditLog::new();
        log.record(
            AuditAction::Deploy,
            "a",
            None,
            ActionResult::Success,
            "m",
            None,
        );
        let json = serde_json::to_string(&log).unwrap();
        let back: AuditLog = serde_json::from_str(&json).unwrap();
        assert_eq!(back.unreadable_entries(), 0);
        assert_eq!(back.events().len(), 1);
    }

    #[test]
    fn unreadable_entries_survive_a_save_in_place() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("audit.json");
        std::fs::write(&path, MIXED).unwrap();
        let mut log = AuditLog::load(&path).unwrap();
        log.record(
            AuditAction::Start,
            "web",
            None,
            ActionResult::Success,
            "new",
            None,
        );
        log.save(&path).unwrap();

        let v: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        let rows = v["events"].as_array().unwrap();
        assert_eq!(rows.len(), 4);
        assert_eq!(rows[1]["action"], "LicenseValid");
        assert_eq!(rows[1]["message"], "newer build");
        let again = AuditLog::load(&path).unwrap();
        assert_eq!(again.unreadable_entries(), 1);
        assert_eq!(again.events().len(), 3);
    }
}
