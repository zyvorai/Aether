// Copyright 2027 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! The parts of the shell that need no window, so they can be tested on their own.

use std::path::{Path, PathBuf};
use tauri::Url;
use url::Host;

/// Query parameters that carry a credential.
const CREDENTIAL_PARAMS: [&str; 2] = ["token", "api_key"];

/// The `aether://` pages a link may open.
const LINK_PAGES: [&str; 9] = [
    "command",
    "fleet",
    "observability",
    "sre",
    "workloads",
    "workload",
    "settings",
    "labs",
    "overview",
];

/// An `http` or `https` address with a host and no embedded user name or password.
/// A bare `host:port` is read as `http`.
pub fn parse_server_url(input: &str) -> Result<Url, &'static str> {
    let input = input.trim();
    if input.is_empty() {
        return Err("The address is empty.");
    }
    let full = if input.contains("://") {
        input.to_string()
    } else {
        format!("http://{input}")
    };
    let url = Url::parse(&full).map_err(|_| "That is not a valid address.")?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("The address must start with http:// or https://.");
    }
    if url.host_str().is_none_or(str::is_empty) {
        return Err("The address has no host name.");
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Leave the user name and password out of the address.");
    }
    Ok(url)
}

/// What is written to disk: never the query or the fragment.
pub fn storable_url(url: &Url) -> Url {
    let mut url = url.clone();
    url.set_query(None);
    url.set_fragment(None);
    url
}

/// The pattern that limits the native commands to one server.
pub fn origin_pattern(url: &Url) -> String {
    let origin = url.origin().ascii_serialization();
    // The colons of an IPv6 address would be read as pattern parameters.
    match (origin.split_once('['), url.host()) {
        (Some((scheme, rest)), Some(Host::Ipv6(_))) => {
            let (address, port) = rest.split_once(']').unwrap_or((rest, ""));
            format!("{scheme}[{}]{port}/*", address.replace(':', "\\:"))
        }
        _ => format!("{origin}/*"),
    }
}

pub fn without_credentials(url: &Url) -> Url {
    let kept: Vec<(String, String)> = url
        .query_pairs()
        .filter(|(k, _)| !CREDENTIAL_PARAMS.contains(&k.to_ascii_lowercase().as_str()))
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    let mut out = url.clone();
    if kept.is_empty() {
        out.set_query(None);
    } else {
        out.query_pairs_mut().clear().extend_pairs(kept);
    }
    out
}

/// An `aether://` link that is safe to hand to the page, or `None`.
pub fn sanitize_deep_link(url: &Url) -> Option<String> {
    if url.scheme() != "aether" {
        return None;
    }
    let page = url
        .host_str()
        .filter(|h| !h.is_empty())
        .or_else(|| url.path().split('/').find(|s| !s.is_empty()))?;
    LINK_PAGES
        .contains(&page)
        .then(|| without_credentials(url).to_string())
}

/// A path in `dir` for a download, keeping only the file name and never replacing a file.
pub fn download_path(dir: &Path, suggested: &Path) -> PathBuf {
    let name = suggested
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.trim_start_matches('.'))
        .filter(|n| !n.is_empty())
        .unwrap_or("download");
    let as_path = Path::new(name);
    let stem = as_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("download");
    let ext = as_path.extension().and_then(|s| s.to_str());
    let mut candidate = dir.join(name);
    let mut n = 1;
    // symlink_metadata also sees a link whose target is missing.
    while candidate.symlink_metadata().is_ok() {
        n += 1;
        candidate = dir.join(match ext {
            Some(ext) => format!("{stem} {n}.{ext}"),
            None => format!("{stem} {n}"),
        });
    }
    candidate
}

/// At most `max` characters, so server text cannot make a huge dialog or notification.
pub fn clip(text: &str, max: usize) -> String {
    let mut chars = text.chars();
    let mut out: String = chars.by_ref().take(max).filter(|c| *c != '\0').collect();
    if chars.next().is_some() {
        out.push('…');
    }
    out
}

pub fn tray_tooltip(health: f64, issues: u32, sparkline: Option<&str>) -> String {
    let plural = if issues == 1 { "" } else { "s" };
    match sparkline.filter(|s| !s.is_empty()) {
        Some(spark) => format!(
            "Aether {} · {health:.0}% · {issues} issue{plural}",
            clip(spark, 32)
        ),
        None => format!("Aether — Fleet {health:.0}% healthy · {issues} issue{plural}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(s: &str) -> Url {
        Url::parse(s).unwrap()
    }

    #[test]
    fn server_addresses() {
        assert_eq!(
            parse_server_url(" 127.0.0.1:5090 ").unwrap().as_str(),
            "http://127.0.0.1:5090/"
        );
        assert_eq!(
            parse_server_url("https://aether.example/ui")
                .unwrap()
                .as_str(),
            "https://aether.example/ui"
        );
        for bad in [
            "",
            "file:///etc/hosts",
            "javascript://x",
            "http://",
            "http://user:pw@host",
            "not a url",
        ] {
            assert!(parse_server_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn saved_address_has_no_query() {
        let u = url("http://h:1/a?token=abc#x");
        assert_eq!(storable_url(&u).as_str(), "http://h:1/a");
        assert_eq!(origin_pattern(&u), "http://h:1/*");
    }

    #[test]
    fn server_pattern_covers_only_that_origin() {
        // The type capabilities are parsed with.
        #[allow(deprecated)]
        type Pattern = tauri::utils::acl::RemoteUrlPattern;
        for address in [
            "http://127.0.0.1:5090/",
            "https://aether.example/ui",
            "http://[::1]:5090/",
        ] {
            let pattern: Pattern = origin_pattern(&url(address)).parse().unwrap();
            assert!(pattern.test(&url(address)), "{address}");
            assert!(!pattern.test(&url("http://other.example/")), "{address}");
        }
    }

    #[test]
    fn credentials_are_removed() {
        assert_eq!(
            without_credentials(&url("http://h/w?token=a&tab=logs&API_KEY=b")).as_str(),
            "http://h/w?tab=logs"
        );
        assert_eq!(
            without_credentials(&url("http://h/w?token=a")).as_str(),
            "http://h/w"
        );
    }

    #[test]
    fn deep_links() {
        assert_eq!(
            sanitize_deep_link(&url("aether://fleet?tab=a&token=b")).as_deref(),
            Some("aether://fleet?tab=a")
        );
        assert!(sanitize_deep_link(&url("aether://settings")).is_some());
        assert!(sanitize_deep_link(&url("aether://unknown")).is_none());
        assert!(sanitize_deep_link(&url("https://fleet")).is_none());
    }

    #[test]
    fn downloads_stay_in_the_folder_and_keep_old_files() {
        let dir = std::env::temp_dir().join(format!("aether-dl-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(
            download_path(&dir, Path::new("/x/../w.csv")),
            dir.join("w.csv")
        );
        assert_eq!(
            download_path(&dir, Path::new(".profile")),
            dir.join("profile")
        );
        assert_eq!(download_path(&dir, Path::new("..")), dir.join("download"));
        std::fs::write(dir.join("w.csv"), "old").unwrap();
        assert_eq!(download_path(&dir, Path::new("w.csv")), dir.join("w 2.csv"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn long_text_is_clipped() {
        assert_eq!(clip("abc", 3), "abc");
        assert_eq!(clip("abcd", 3), "abc…");
    }

    #[test]
    fn tooltips() {
        assert_eq!(
            tray_tooltip(99.6, 1, None),
            "Aether — Fleet 100% healthy · 1 issue"
        );
        assert_eq!(
            tray_tooltip(50.0, 2, Some("▁▂")),
            "Aether ▁▂ · 50% · 2 issues"
        );
    }

    #[test]
    fn config_has_no_settings_for_removed_plugins() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert!(conf.get("plugins").is_none());
        assert_eq!(conf["app"]["withGlobalTauri"], true);
    }

    #[test]
    fn page_may_only_call_the_listed_commands() {
        let cap: serde_json::Value =
            serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
        let granted: Vec<String> = cap["permissions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p.as_str().unwrap().to_string())
            .collect();
        let expected: Vec<String> = crate::BRIDGE_COMMANDS
            .iter()
            .map(|c| format!("allow-{}", c.replace('_', "-")))
            .collect();
        assert_eq!(granted, expected);
    }
}
