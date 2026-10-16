#!/usr/bin/env bash
# Launches the official Plane MCP server (makeplane/plane-mcp-server) over stdio,
# loading credentials from the project .env so no secret lives in opencode.json.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
source .env
set +a
exec uvx plane-mcp-server stdio
