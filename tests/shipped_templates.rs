// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! The files in `templates/` are documented as ready to copy, so every one has
//! to parse and validate.

use aether::spec::Workload;
use std::path::Path;

#[test]
fn every_shipped_template_validates() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("templates");
    let mut checked = 0;
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_none_or(|e| e != "yaml") {
            continue;
        }
        let spec =
            Workload::from_file(&path).unwrap_or_else(|e| panic!("{}: {e:#}", path.display()));
        spec.validate()
            .unwrap_or_else(|e| panic!("{}: {e:#}", path.display()));
        checked += 1;
    }
    assert!(checked >= 6, "only {checked} templates found");
}
