#!/usr/bin/env bash
# The app only reaches a clock on port 443, which needs root: Docker opens it, only on 127.0.0.1
set -e
root="$(cd "$(dirname "$0")/../../.." && pwd)"
output="$root/.ux-review"
mkdir -p "$output"
if [ ! -f "$output/clock-key.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=clock" \
    -keyout "$output/clock-key.pem" -out "$output/clock-cert.pem" 2>/dev/null
fi
# The container runs the Node of the host in the image the database already uses
exec docker run --rm --init --name easy-ponto-clock -p 127.0.0.1:443:443 --entrypoint /node \
  -v "$(readlink -f "$(node -p process.execPath)")":/node:ro \
  -v "$output/clock-key.pem":/app/.ux-review/clock-key.pem:ro \
  -v "$output/clock-cert.pem":/app/.ux-review/clock-cert.pem:ro \
  -v "$root/src/tests":/app/src/tests:ro \
  postgres:18 /app/src/tests/review/clock.mjs
