#!/bin/bash
# Starts an Android phone in the emulator with Firefox on it, on GitHub's Ubuntu runners (they have Android's SDK, and KVM):
# scripts/android-emulator.sh
# For the journeys of the app without a server there (standalone/e2e/*.android.spec.ts). Firefox comes from Mozilla's
# own archive, as one version by its SHA-256; for a newer one change both.
set -euo pipefail
firefox=162.0.2
sha256=a7f496ad3bef9f7be8affc843010ce5ff9c1ba64161637116ab0b40b3bbda3d7
image="system-images;android-35;google_apis;x86_64" # (not google_apis_playstore: geckodriver needs adb's root)
sdk=${ANDROID_HOME:?where the Android SDK is}
export ANDROID_AVD_HOME=${RUNNER_TEMP:-/tmp}/avd
PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:$PATH"
apk=${RUNNER_TEMP:-/tmp}/firefox.apk
if [ -n "${GITHUB_PATH:-}" ]; then echo "$sdk/platform-tools" >>"$GITHUB_PATH"; fi # (adb, for the steps after this one)

# (The runner's user may not use KVM as it is, and without it a start takes many minutes.)
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm

curl --fail --silent --show-error --location --retry 3 --output "$apk" \
  "https://archive.mozilla.org/pub/fenix/releases/$firefox/android/fenix-$firefox-android-x86_64/fenix-$firefox.multi.android-x86_64.apk"
echo "$sha256  $apk" | sha256sum --check
sdkmanager --install emulator platform-tools "$image" >/dev/null
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd --force --name phone --package "$image" --device pixel_7

# (swangle: with swiftshader_indirect the whole phone stood still, for good, once Firefox drew a page.)
nohup emulator -avd phone -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swangle_indirect -memory 4096 \
  >"${RUNNER_TEMP:-/tmp}/emulator.log" 2>&1 &
timeout 300 adb wait-for-device shell 'until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 1; done'
adb root
adb wait-for-device
adb install "$apk"
adb shell dumpsys package org.mozilla.firefox | grep versionName
