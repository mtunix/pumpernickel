#!/bin/bash
# Starts an iPhone in Xcode's simulator (macOS) and opens Safari on it once, for the journey of the app without a server
# there (standalone/e2e/safari.iphone.spec.ts): scripts/iphone-simulator.sh
# Safari's driver would start one itself, but gives up before a new one is ready.
set -euo pipefail
phone=$(xcrun simctl list devices available --json |
  node -e 'const { devices } = JSON.parse(require("fs").readFileSync(0)); console.log(Object.entries(devices).filter(([system]) => system.includes(".iOS-")).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })).flatMap(([, phones]) => phones).filter(({ name }) => name.startsWith("iPhone")).at(-1)?.udid ?? "")')
[ -n "$phone" ] || { echo "Xcode has no iPhone simulator here." >&2; exit 1; }
sudo safaridriver --enable
xcrun simctl bootstatus "$phone" -b
xcrun simctl openurl "$phone" about:blank || xcrun simctl launch "$phone" com.apple.mobilesafari
xcrun simctl list devices booted
if [ -n "${GITHUB_ENV:-}" ]; then echo "IPHONE_UDID=$phone" >>"$GITHUB_ENV"; fi # (for the journey: this one, not another)
