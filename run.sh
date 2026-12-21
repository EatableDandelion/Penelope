#!/usr/bin/env bash
set -e

PORT=8000
TARGET_HTML="${1:-examples/showcase.html}"

# 1. Static check: verify all relative ES imports & ShaderID .vs/.fs pairs exist
python3 -c '
import pathlib, re, subprocess

ROOT = pathlib.Path(".")
IMPORT_RE = re.compile(r"""(?:import|export)\s+(?:[^'\''"]*?\s+from\s+)?['\''"]([^'\''"]+)['\''"]""")
errors = []

js_files = [ROOT / "Penelope.js", *ROOT.glob("src/**/*.js"), *ROOT.glob("examples/**/*.js")]
for js_file in js_files:
    if not js_file.exists():
        continue
    text = js_file.read_text(encoding="utf-8")

    try:
        res = subprocess.run(["node", "--check", str(js_file)], capture_output=True, text=True)
        if res.returncode != 0:
            errors.append(f"[SYNTAX] {js_file}:\n{res.stderr.strip()}")
    except FileNotFoundError:
        pass

    for match in IMPORT_RE.finditer(text):
        spec = match.group(1)
        if spec.startswith("."):
            target = (js_file.parent / spec).resolve()
            if not target.exists():
                errors.append(f"[BROKEN IMPORT] {js_file} -> {spec}")

constants_file = ROOT / "src/core/Constants.js"
if constants_file.exists():
    c_text = constants_file.read_text(encoding="utf-8")
    for s_path in re.findall(r"""['\''"](Shaders/[^'\''"]+)['\''"]""", c_text):
        if not (ROOT / f"{s_path}.vs").exists() or not (ROOT / f"{s_path}.fs").exists():
            errors.append(f"[MISSING SHADER] Constants.js -> {s_path}")

if errors:
    print(f"Found {len(errors)} issue(s):\n" + "\n".join(errors))
    raise SystemExit(1)
print("Static check OK.")
'

# 2. Kill any existing server process on PORT
if command -v fuser >/dev/null 2>&1; then
  fuser -k "${PORT}/tcp" >/dev/null 2>&1 || true
else
  pkill -f "http.server ${PORT}" >/dev/null 2>&1 || true
fi

# 3. Verify target HTML exists
if [ ! -f "$TARGET_HTML" ]; then
  echo "Error: HTML file '$TARGET_HTML' not found."
  exit 1
fi

# 4. Launch server and open URL
python3 -m http.server "$PORT" >/dev/null 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" >/dev/null 2>&1 || true' EXIT

sleep 0.3
URL="http://127.0.0.1:${PORT}/${TARGET_HTML#./}"
echo "Serving at ${URL} (Ctrl+C to stop)"

if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 &
elif command -v open >/dev/null 2>&1; then
  open "$URL" >/dev/null 2>&1 &
fi

wait "$SERVER_PID"

