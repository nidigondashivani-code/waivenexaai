#!/bin/sh
# Renders the WaiveNexa gateway configuration from NGX_* environment variables.
#   templates/common/*.template      → /tmp/nginx/conf.d/
#   templates/${NGX_ROLE}/*.template → /tmp/nginx/conf.d/
#   listen/*.template                → /tmp/nginx/listen/
# Only NGX_* variables are substituted, so nginx's own $variables are left untouched.
# Fails start-up when a referenced NGX_* variable is unset (no silent empty values).
set -eu

ROLE=${NGX_ROLE:?NGX_ROLE must be gateway or ai-gateway}
SRC=${WAVENEXA_NGINX_SRC:-/etc/nginx/wavenexa}
OUT=${WAVENEXA_NGINX_OUT:-/tmp/nginx}
TEMPLATES="$SRC/templates/common $SRC/templates/$ROLE"

if [ ! -d "$SRC/templates/$ROLE" ]; then
  echo "wavenexa: unknown NGX_ROLE '$ROLE'" >&2
  exit 1
fi

mkdir -p "$OUT/conf.d" "$OUT/listen" "$OUT/client_body" "$OUT/proxy" "$OUT/fastcgi" "$OUT/uwsgi" "$OUT/scgi"
rm -f "$OUT/conf.d/"*.conf "$OUT/listen/"*.conf

vars=$(env | sed -n 's/^\(NGX_[A-Z0-9_]*\)=.*/${\1}/p' | tr '\n' ' ')

render() {
  src=$1 dst=$2
  missing=$(grep -o '\${NGX_[A-Z0-9_]*}' "$src" | sort -u | while read -r ref; do
    name=$(echo "$ref" | tr -d '${}')
    eval "isset=\${$name+x}"
    [ "$isset" = x ] || echo "$name"
  done)
  if [ -n "$missing" ]; then
    echo "wavenexa: $src needs unset variable(s): $missing" >&2
    exit 1
  fi
  envsubst "$vars" < "$src" > "$dst"
}

for dir in $TEMPLATES; do
  for tpl in "$dir"/*.template; do
    [ -f "$tpl" ] || continue
    render "$tpl" "$OUT/conf.d/$(basename "$tpl" .template)"
  done
done
for tpl in "$SRC"/listen/*.template; do
  render "$tpl" "$OUT/listen/$(basename "$tpl" .template)"
done

echo "wavenexa: rendered $ROLE configuration ($(ls "$OUT/conf.d" | tr '\n' ' '))"
