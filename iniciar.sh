#!/usr/bin/env bash
# Enciende el juego si está apagado y abre la pantalla del host.
cd "$(dirname "$(readlink -f "$0")")" || exit 1

# Sin systemd (Mac y algunos Linux) el servidor queda en esta ventana.
if ! command -v systemd-run >/dev/null || ! systemctl --user show-environment >/dev/null 2>&1; then
  exec node servidor.js --abrir
fi

# Ajustes propios de este PC, si los hay.
[ -f red.local.sh ] && . ./red.local.sh
UNO_PUERTO=${UNO_PUERTO:-2416}

if ! systemctl --user is-active --quiet uno-sin-piedad; then
  systemctl --user reset-failed uno-sin-piedad 2>/dev/null
  systemd-run --user --quiet --unit=uno-sin-piedad --property=Restart=on-failure --setenv=UNO_PUERTO="$UNO_PUERTO" ${UNO_URL:+--setenv=UNO_URL="$UNO_URL"} --working-directory="$PWD" "$(command -v node)" servidor.js
  for _ in {1..40}; do
    curl -fs -o /dev/null "http://localhost:$UNO_PUERTO/" && break
    sleep 0.1
  done
fi
[ "$1" = "--sin-abrir" ] || xdg-open "http://localhost:$UNO_PUERTO/host"
