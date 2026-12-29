#!/bin/bash
# Installs a browser of Playwright's (chromium, firefox or webkit) with the system packages it needs, on GitHub's Ubuntu
# runners: scripts/install-browser.sh <browser>
# The packages come from Azure's Ubuntu mirror, which some days sends so slowly that they don't arrive within the job's
# 20 minutes (221 MB for WebKit, usually there in half a minute). So a try has 3 minutes, and the next ones leave that
# mirror out of the runner's list, whose others then serve; apt goes on with what it has downloaded.
set -uo pipefail
browser=${1:?which browser}
mirrors=${APT_MIRRORS:-/etc/apt/apt-mirrors.txt}
seconds=${TRY_SECONDS:-180}

# (timeout runs as root like apt, or it couldn't stop it.)
packages() {
  sudo env "PATH=$PATH" HOME=/root timeout --kill-after=10 "$seconds" npx playwright install-deps "$browser"
}

for try in 1 2 3; do
  if packages; then
    exec npx playwright install --only-shell "$browser"
  fi
  echo "::warning::The packages for $browser did not install (try $try of 3)."
  sudo dpkg --configure -a # (what a stop in the middle of it left)
  if [ -f "$mirrors" ]; then sudo sed -i '/azure/d' "$mirrors"; fi
done
exit 1
