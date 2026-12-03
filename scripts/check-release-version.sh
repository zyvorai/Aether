#!/usr/bin/env bash
# Copyright 2026 ZyvorAI Labs Private Limited
# SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0
#
# Fail unless every place that carries the version agrees with the tag.
# Usage: scripts/check-release-version.sh v0.5.0-rc.1
set -euo pipefail

tag="${1:?usage: $0 <tag>}"
if [[ ! "$tag" =~ ^v([0-9]+\.[0-9]+\.[0-9]+)(-[0-9A-Za-z.]+)?$ ]]; then
  echo "tag '$tag' is not vMAJOR.MINOR.PATCH[-suffix]" >&2
  exit 1
fi
version="${BASH_REMATCH[1]}"
cd "$(dirname "$0")/.."

status=0
expect() { # file, extended regex that must match a line
  if ! grep -Eq -- "$2" "$1"; then
    echo "$1 does not carry version $version" >&2
    status=1
  fi
}
v="${version//./\\.}"
expect Cargo.toml "^version = \"$v\"$"
expect web/dashboard/package.json "\"version\": \"$v\""
expect web/dashboard/src/config/zyvorHelp.ts "version: '$v'"
expect helm/aether/Chart.yaml "^version: $v$"
expect helm/aether/Chart.yaml "^appVersion: \"$v\"$"
expect charts/aether/Chart.yaml "^version: $v$"
expect charts/aether/Chart.yaml "^appVersion: \"$v\"$"
expect debian/changelog "^aether \($v-[0-9]+\) "
expect rpm/aether.spec "^Version: +$v$"
expect apps/aether-macos/src-tauri/tauri.conf.json "\"version\": \"$v\""
expect CHANGELOG.md "^## \[$v\] - [0-9]{4}-[0-9]{2}-[0-9]{2}$"

[[ $status == 0 ]] && echo "version $version matches tag $tag"
exit $status
