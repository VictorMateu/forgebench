#!/usr/bin/env bash
set -euo pipefail

if (( $# > 1 )); then
  echo 'Usage: local.sh [new-evidence-directory]' >&2
  exit 1
fi

keys=$(mktemp -d)
trap 'rm -f -- "$keys/ca.key" "$keys/ca.pem" "$keys/ca.srl" "$keys/server.key" "$keys/server.csr" "$keys/server.pem" "$keys/server.ext"; rmdir -- "$keys"' EXIT
umask 077

openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -noenc \
  -subj '/CN=ForgeBench EXP-003 temporary CA' -days 1 \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout "$keys/ca.key" -out "$keys/ca.pem"
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -noenc \
  -subj '/CN=ForgeBench EXP-003 loopback' -keyout "$keys/server.key" -out "$keys/server.csr"
printf '%s\n' 'subjectAltName=IP:127.0.0.1' 'basicConstraints=critical,CA:FALSE' \
  'extendedKeyUsage=serverAuth' 'keyUsage=critical,digitalSignature' > "$keys/server.ext"
openssl x509 -req -in "$keys/server.csr" -CA "$keys/ca.pem" -CAkey "$keys/ca.key" -CAcreateserial \
  -days 1 -extfile "$keys/server.ext" -out "$keys/server.pem"

export EXP003_TLS_CERT="$keys/server.pem"
export EXP003_TLS_KEY="$keys/server.key"
export EXP003_TLS_CA="$keys/ca.pem"
node experiments/exp-003/run.mjs verify
if [[ $# -eq 1 ]]; then
  node experiments/exp-003/run.mjs pilot "$1"
fi
