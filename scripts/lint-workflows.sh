#!/usr/bin/env bash
# Local mirror of workflow-lint CI (actionlint + optional zizmor).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ACTIONLINT_VERSION="1.7.12"
ACTIONLINT_IMAGE="docker.io/rhysd/actionlint:${ACTIONLINT_VERSION}@sha256:9d36088643581e728c969f35141f88139fec77280b2be23c1f66f8e40e1025e7"
ACTIONLINT_BIN="${ROOT}/.cache/actionlint"

actionlint_asset_key() {
	local os arch
	os="$(uname -s | tr '[:upper:]' '[:lower:]')"
	arch="$(uname -m)"
	case "$os" in
		linux | darwin) ;;
		*)
			echo "lint-workflows: unsupported OS $os (use Docker or install actionlint)" >&2
			return 1
			;;
	esac
	case "$arch" in
		x86_64 | amd64) arch="amd64" ;;
		aarch64 | arm64) arch="arm64" ;;
		*)
			echo "lint-workflows: unsupported CPU $arch" >&2
			return 1
			;;
	esac
	echo "${os}_${arch}"
}

actionlint_checksum() {
	case "$1" in
		linux_amd64) echo "8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8" ;;
		linux_arm64) echo "325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6" ;;
		darwin_amd64) echo "5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644" ;;
		darwin_arm64) echo "aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f" ;;
		*) return 1 ;;
	esac
}

run_actionlint() {
	if command -v docker >/dev/null 2>&1; then
		docker run --rm -v "$ROOT:/repo" -w /repo "$ACTIONLINT_IMAGE" -color
		return
	fi

	local key asset expected got tmp tarball
	key="$(actionlint_asset_key)" || exit 1
	expected="$(actionlint_checksum "$key")" || {
		echo "lint-workflows: no checksum for $key" >&2
		exit 1
	}
	asset="actionlint_${ACTIONLINT_VERSION}_${key}.tar.gz"

	if [[ ! -x "$ACTIONLINT_BIN" ]]; then
		mkdir -p "${ROOT}/.cache"
		tmp="$(mktemp -d)"
		tarball="$tmp/actionlint.tgz"
		curl -fsSL -o "$tarball" \
			"https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/${asset}"
		got="$(sha256sum "$tarball" | awk '{print $1}')"
		if [[ "$got" != "$expected" ]]; then
			echo "lint-workflows: checksum mismatch for $asset" >&2
			rm -rf "$tmp"
			exit 1
		fi
		tar -xzf "$tarball" -C "$tmp" actionlint
		install -m 755 "$tmp/actionlint" "$ACTIONLINT_BIN"
		rm -rf "$tmp"
	fi
	"$ACTIONLINT_BIN" -color
}

run_actionlint

if command -v zizmor >/dev/null 2>&1; then
	zizmor --min-severity high .github/workflows
else
	echo "lint-workflows: zizmor CLI not installed — skipping (CI runs zizmor-action)"
fi

echo "lint-workflows: ok"
