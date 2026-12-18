#!/bin/sh
# Собирает два образа: песочницу студента и отдельный узел-цель.
set -e

DIR="$(cd "$(dirname "$0")" && pwd)"
SANDBOX_IMAGE="${SANDBOX_IMAGE:-securelab/sandbox:latest}"
TARGET_IMAGE="${TARGET_IMAGE:-securelab/target:latest}"

docker build -t "$SANDBOX_IMAGE" "$DIR"
docker build -f "$DIR/Dockerfile.target" -t "$TARGET_IMAGE" "$DIR"
