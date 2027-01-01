// Copyright 2027 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

pub mod adapters;
pub mod models;
pub mod registry;

pub use registry::{
    build_provider_status, delete_provider, list_providers_public, load_registry,
    provider_from_registry, save_registry, test_provider, upsert_provider, AssistantProviderConfig,
    AssistantProviderKind, AssistantProviderRegistry, AssistantProviderStatusReport,
};
