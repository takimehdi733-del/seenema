#!/bin/sh
set -eu

# Generate runtime config for the static frontend.
# This runs as part of the nginx image entrypoint.

: "${RAPIDAPI_IMDB_KEY:=}"
: "${RAPIDAPI_IMDB_HOST:=imdb236.p.rapidapi.com}"
: "${IMDB_API_BASE:=https://imdb236.p.rapidapi.com/api/imdb}"
: "${BINGEAPI_BASE:=https://bingeapi.st}"
: "${APP_PUBLIC_URL:=}"

cat > /usr/share/nginx/html/config.js <<EOF
// Generated at container startup. Do not commit secrets.
window.APP_CONFIG = {
  RAPIDAPI_IMDB_KEY: $(printf '%s' "$RAPIDAPI_IMDB_KEY" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))'),
  RAPIDAPI_IMDB_HOST: $(printf '%s' "$RAPIDAPI_IMDB_HOST" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))'),
  IMDB_API_BASE: $(printf '%s' "$IMDB_API_BASE" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))'),
  BINGEAPI_BASE: $(printf '%s' "$BINGEAPI_BASE" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))'),
  APP_PUBLIC_URL: $(printf '%s' "$APP_PUBLIC_URL" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))')
};
EOF

echo "[seenema] Generated /usr/share/nginx/html/config.js"
