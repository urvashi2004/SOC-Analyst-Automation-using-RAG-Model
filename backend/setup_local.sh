#!/usr/bin/env bash
set -euo pipefail

VENV_DIR="${VIRTUAL_ENV:-venv}"

if [ ! -x "$VENV_DIR/bin/python" ]; then
  echo "Creating $VENV_DIR ..."
  python3 -m venv "$VENV_DIR"
fi

if ! "$VENV_DIR/bin/python" -c 'import sys; print(sys.version)' >/dev/null 2>&1; then
  echo "The Python interpreter at $VENV_DIR/bin/python is not usable."
  echo "Install or select a separate user-space Python, then run this script again."
  echo "No macOS upgrade is required by this project."
  exit 1
fi

source "$VENV_DIR/bin/activate"
python -m pip install --upgrade pip
python -m pip install -r requirement.txt
cp -n .env.example .env 2>/dev/null || true
echo "Python environment ready. Qdrant uses embedded local storage by default."
echo "Then install models with: ollama pull qwen2.5:3b && ollama pull nomic-embed-text"
