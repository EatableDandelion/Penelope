import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent
IMPORT_RE = re.compile(r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]""")

errors = []

# 1. Scan all JS files for broken relative imports
# 1. Scan all JS files for broken relative imports
js_files = [
    ROOT / "Penelope.js",
    *ROOT.glob("src/**/*.js"),
    *ROOT.glob("examples/**/*.js"),
    *ROOT.glob("template/**/*.js"),
    *ROOT.glob("tests/**/*.js")
]

for js_file in js_files:
    if not js_file.exists():
        continue
    text = js_file.read_text(encoding="utf-8")

    # Optional: verify syntax if Node.js is installed
    try:
        res = subprocess.run(["node", "--check", str(js_file)], capture_output=True, text=True)
        if res.returncode != 0:
            errors.append(f"[SYNTAX] {js_file.relative_to(ROOT)}:\n{res.stderr.strip()}")
    except FileNotFoundError:
        pass  # Node not installed; skip syntax subprocess

    for match in IMPORT_RE.finditer(text):
        spec = match.group(1)
        if spec.startswith("."):
            target = (js_file.parent / spec).resolve()
            if not target.exists():
                errors.append(f"[BROKEN IMPORT] {js_file.relative_to(ROOT)} -> '{spec}'")

# 2. Verify every ShaderID path in Constants.js exists in Shaders/
constants_file = ROOT / "src/core/Constants.js"
if constants_file.exists():
    c_text = constants_file.read_text(encoding="utf-8")
    for s_path in re.findall(r"""['"](Shaders/[^'"]+)['"]""", c_text):
        vs = ROOT / f"{s_path}.vs"
        fs = ROOT / f"{s_path}.fs"
        if not vs.exists() or not fs.exists():
            errors.append(f"[MISSING SHADER] Constants.js references '{s_path}' (.vs/.fs missing)")

if errors:
    print(f"Found {len(errors)} issue(s):\n" + "\n".join(errors))
    raise SystemExit(1)
else:
    print("All module imports and shader paths verified OK.")

