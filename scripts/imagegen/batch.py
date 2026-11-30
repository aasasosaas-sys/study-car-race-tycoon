"""
Generate + approve every request in a folder, one at a time. Stops at the first failure (usage limit,
login problem…) instead of retrying. Already generated requests are skipped by imagegen.py.
After each approval the list of part images used by the shop is refreshed.

  tools/.venv-triposr/Scripts/python.exe scripts/imagegen/batch.py assets/requests/parts
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PY = sys.executable
IG = str(ROOT / "scripts" / "imagegen" / "imagegen.py")


def sync_part_images():
    ids = sorted(p.stem for p in (ROOT / "public" / "images" / "parts").glob("*.webp"))
    body = ", ".join(json.dumps(i) for i in ids)
    (ROOT / "game" / "parts" / "partImages.ts").write_text(
        "/** Parts that have an approved shop image at /public/images/parts/<id>.webp (updated by scripts/imagegen/batch.py). */\n"
        f"export const PART_IMAGES = new Set<string>([{body}]);\n",
        encoding="utf-8",
    )
    return len(ids)


def main():
    folder = Path(sys.argv[1])
    reqs = sorted(folder.glob("*.json"))
    for i, r in enumerate(reqs, 1):
        req = json.loads(r.read_text(encoding="utf-8-sig"))
        man = ROOT / "assets" / "manifests" / "generated" / f"{req['id']}.json"
        if man.exists() and json.loads(man.read_text(encoding="utf-8")).get("final"):
            continue
        print(f"--- [{i}/{len(reqs)}] {req['id']}", flush=True)
        g = subprocess.run([PY, IG, "generate", str(r)], cwd=ROOT)
        if g.returncode != 0:
            print("stopped: generation failed (see the log next to the image). Not retrying.", flush=True)
            sys.exit(1)
        a = subprocess.run([PY, IG, "approve", req["id"]], cwd=ROOT)
        if a.returncode != 0:
            sys.exit(1)
        print(f"part images: {sync_part_images()}", flush=True)
    print("done", flush=True)


if __name__ == "__main__":
    main()
