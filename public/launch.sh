#!/usr/bin/env bash
# VECTORLINE launcher — starts the game in your browser.
# Run it from the game folder:  bash launch.sh
# (double-click works too on desktops that offer "Run in Terminal")
cd "$(dirname "$0")" || exit 1

open_url() {
  local url="$1"
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$url" >/dev/null 2>&1 & return 0; fi
  if command -v open >/dev/null 2>&1; then open "$url" >/dev/null 2>&1 & return 0; fi
  if command -v python3 >/dev/null 2>&1; then python3 -m webbrowser -t "$url" >/dev/null 2>&1 & return 0; fi
  if command -v sensible-browser >/dev/null 2>&1; then sensible-browser "$url" >/dev/null 2>&1 & return 0; fi
  return 1
}

# 1) Best experience: serve the folder locally so icons, manifest and links work.
if command -v python3 >/dev/null 2>&1; then
  port=4317
  # Reuse a server that is already running our game on the preferred port.
  if curl -fs -o /dev/null --max-time 2 "http://127.0.0.1:$port/icon-192.png" 2>/dev/null; then
    open_url "http://127.0.0.1:$port/index.html" && exit 0
  fi
  while [ "$port" -lt 4330 ] && (exec 3<>/dev/tcp/127.0.0.1/"$port") 2>/dev/null; do port=$((port + 1)); done
  # Detached server, auto-expires after two hours so nothing lingers forever.
  nohup timeout 7200 python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 &
  disown 2>/dev/null || true
  sleep 1
  url="http://127.0.0.1:$port/index.html"
  if open_url "$url"; then
    echo "VECTORLINE is running at $url"
    echo "(the local server stops by itself after two hours, or kill it early with: pkill -f 'http.server $port')"
    exit 0
  fi
  echo "VECTORLINE is being served at $url — open that address in your browser."
  exit 0
fi

# 2) Fallback: open the game file directly (the game is one self-contained file).
if open_url "index.html"; then exit 0; fi
echo "Open index.html in your browser, or serve this folder with: python3 -m http.server 4317"
exit 1
