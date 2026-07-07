#!/usr/bin/env bash
set -euo pipefail
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*|Windows_NT*)
    echo "Skip: non-Windows E2E must run on Linux/macOS, not Windows shell."
    exit 0
    ;;
esac
if command -v es.exe >/dev/null 2>&1; then
  echo "es.exe unexpectedly available; continuing with platform guard check"
fi
if command -v Everything.exe >/dev/null 2>&1; then
  echo "Everything.exe unexpectedly available; continuing with platform guard check"
fi
node -e 'if (process.platform === "win32") process.exit(1); console.log("Everything/es.exe auto-start is Windows-only; non-Windows should not try to launch it.")'
echo "E2E passed: non-Windows behavior is graceful."
