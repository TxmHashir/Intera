#!/usr/bin/env bash
# Start the body-scan service locally (Windows Git Bash / Linux / macOS).
# Model caches live in ./.home (git-ignored) rather than the user's home drive.
set -e
cd "$(dirname "$0")"
export HOME="$PWD/.home"
export TORCH_HOME="$PWD/.home/torch"
export PYOPENGL_PLATFORM="${PYOPENGL_PLATFORM:-nt}"
# Shared secret with the app (git-ignored).
[ -f .env ] && set -a && . ./.env && set +a
PY=".venv/Scripts/python"; [ -x "$PY" ] || PY=".venv/bin/python"
exec "$PY" -W ignore -m uvicorn server:app --host 127.0.0.1 --port "${PORT:-8000}"
