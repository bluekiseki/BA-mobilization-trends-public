#!/bin/bash
# Copy mock data to the correct locations for local development.
# Run this after cloning: bash scripts/setup-mock-data.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$SCRIPT_DIR/.."
MOCK_DIR="$ROOT/app/data/mock"
DATA_DIR="$ROOT/app/data"

cp -r "$MOCK_DIR/jp/." "$DATA_DIR/jp/"
cp "$MOCK_DIR/livedataServer.json" "$DATA_DIR/livedataServer.json"
cp "$MOCK_DIR/birthdays.json" "$DATA_DIR/birthdays.json"
cp "$MOCK_DIR/engraveStudents.json" "$DATA_DIR/engraveStudents.json"
cp "$MOCK_DIR/story/notice_images.json" "$DATA_DIR/story/notice_images.json"

# Worker configs — copy only if not already present
[ -f "$ROOT/cloudflare.config.ts" ] || cp "$ROOT/cloudflare.config.example.ts" "$ROOT/cloudflare.config.ts"
[ -f "$ROOT/auth.config.ts" ] || cp "$ROOT/auth.config.example.ts" "$ROOT/auth.config.ts"

echo "Mock data copied. The app will run with minimal placeholder data."
echo "Edit app/data/livedataServer.json to set your real domain/CDN values."
echo "Edit cloudflare.config.ts and auth.config.ts to set your Cloudflare resource IDs."
