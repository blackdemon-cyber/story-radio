#!/usr/bin/env bash
set -euo pipefail
# The emulator already has the current debug build and a populated bookshelf.
package=io.github.blackdemoncyber.storyradio.preview
previous=$(cat VERSION)
trap 'printf "%s\n" "$previous" > VERSION' EXIT
IFS=. read -r major minor patch <<< "$previous"
next="$major.$minor.$((patch + 1))"
uid_before=$(adb shell run-as "$package" id -u)
adb shell run-as "$package" mkdir -p files
adb shell run-as "$package" touch files/update-test-marker
printf '%s\n' "$next" > VERSION
(cd launcher/android && gradle assembleDebug)
adb install -r launcher/android/build/outputs/apk/debug/*.apk
test "$uid_before" = "$(adb shell run-as "$package" id -u)"
adb shell run-as "$package" test -f files/update-test-marker
adb shell dumpsys package "$package" | grep -F "versionName=$next"
adb shell am start -W -n "$package/radio.android.Player"
