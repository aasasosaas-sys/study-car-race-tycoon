"""Work through image requests in one or more folders within a time budget, resuming where it left off.

Usage: python scripts/imagegen/queue.py <folder> [<folder> ...] [--budget 520]
Skips requests whose manifest already has an approved final. Stops at the first failure (usage limit,
timeout, ...) and does not retry. Prints "QUEUE DONE" when nothing is left.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PY = sys.executable
IG = str(ROOT / "scripts" / "imagegen" / "imagegen.py")


def approved(rid):
    m = ROOT / "assets" / "manifests" / "generated" / f"{rid}.json"
    if not m.exists():
        return False
    d = json.loads(m.read_text(encoding="utf-8-sig"))
    return bool(d.get("final"))


def main():
    args = sys.argv[1:]
    budget = 520.0
    if "--budget" in args:
        i = args.index("--budget")
        budget = float(args[i + 1])
        del args[i : i + 2]
    t0 = time.time()
    todo = [p for f in args for p in sorted(Path(f).glob("*.json"))]
    left = [p for p in todo if not approved(json.loads(p.read_text(encoding="utf-8-sig"))["id"])]
    print(f"{len(left)} of {len(todo)} left", flush=True)
    for p in left:
        if time.time() - t0 > budget - 100:
            print("budget reached; run again to continue", flush=True)
            return
        rid = json.loads(p.read_text(encoding="utf-8-sig"))["id"]
        r = subprocess.run([PY, IG, "generate", str(p)], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
        print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else r.stderr[-300:], flush=True)
        if r.returncode != 0:
            print("stopped: generation failed (not retrying)", flush=True)
            sys.exit(1)
        a = subprocess.run([PY, IG, "approve", rid], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
        print(a.stdout.strip().splitlines()[-1] if a.stdout.strip() else a.stderr[-300:], flush=True)
    print("QUEUE DONE", flush=True)


if __name__ == "__main__":
    main()
