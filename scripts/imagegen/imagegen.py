"""
Image generation pipeline: Codex CLI ($imagegen, built-in image_gen on the user's ChatGPT plan,
no API key) -> project folders -> manifest with prompt / time / purpose / revision history.

Run with a Python that has Pillow (for export), e.g.:
  tools/.venv-triposr/Scripts/python.exe scripts/imagegen/imagegen.py generate assets/requests/parts/motor-hyper.json
  ... generate <request.json> --revise "make the motor can darker"   # new version with a correction
  ... approve <id> [--version N]                                      # export the chosen version to its final path
  ... status [<id>]

Request file (JSON):
  { "id": "part-motor-hyper", "category": "part-icon", "purpose": "shop icon for the hyper motor",
    "prompt": "...", "style": "part-icon",            # key in assets/STYLE_GUIDE.json (appended to the prompt)
    "final": { "path": "public/images/parts/motor-hyper.webp", "size": 512, "format": "webp" } }

Rules (CLAUDE.md): never use an API key or the image_gen CLI fallback; one run at a time; no
automatic retries; an identical request is not regenerated unless --force.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import shutil
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CODEX = Path(os.environ.get("CODEX_EXE", r"C:\Users\takum\AppData\Local\Programs\OpenAI\Codex\bin\codex.exe"))
GEN_DIR = ROOT / "assets" / "source" / "generated"
MANIFEST_DIR = ROOT / "assets" / "manifests" / "generated"
STYLE_FILE = ROOT / "assets" / "STYLE_GUIDE.json"
LICENSE = "Generated with OpenAI image generation (Codex CLI $imagegen) under the user's ChatGPT subscription; usage subject to OpenAI terms"
TIMEOUT_S = 900


def now() -> str:
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def png_size(path: Path) -> tuple[int, int] | None:
    with open(path, "rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    w, h = struct.unpack(">II", head[16:24])
    return w, h


def load_json(p: Path, default=None):
    if not p.exists():
        return default
    return json.loads(p.read_text(encoding="utf-8-sig"))


def save_json(p: Path, data) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def full_prompt(req: dict, revise: str | None, prev_raw: str | None) -> str:
    styles = load_json(STYLE_FILE, {})
    style = styles.get(req.get("style", ""), "")
    parts = [req["prompt"].strip()]
    if style:
        parts.append(style.strip())
    if styles.get("common"):
        parts.append(styles["common"].strip())
    if revise:
        parts.append(f"Revision request (improve on the previous version {prev_raw}): {revise.strip()}")
    return "\n\n".join(parts)


def codex_instruction(image_prompt: str, out_rel: str) -> str:
    return (
        "Use the $imagegen skill with the BUILT-IN image_gen tool only. Do NOT use any CLI fallback, "
        "script, or API key. Generate exactly ONE image from the prompt below, then copy the resulting PNG to "
        f"'{out_rel}' (create folders if needed). Do not modify any other file in the repository. "
        "When done, reply with the saved path only.\n\nIMAGE PROMPT:\n" + image_prompt
    )


def request_hash(req: dict) -> str:
    key = json.dumps({k: req.get(k) for k in ("prompt", "style", "category", "reference")}, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


def cmd_generate(args) -> int:
    req_path = Path(args.request)
    req = load_json(req_path)
    rid = req["id"]
    man_path = MANIFEST_DIR / f"{rid}.json"
    man = load_json(man_path, None) or {
        "id": rid,
        "category": req.get("category"),
        "purpose": req.get("purpose"),
        "request": str(req_path.relative_to(ROOT)).replace("\\", "/") if req_path.is_absolute() else str(req_path).replace("\\", "/"),
        "license": LICENSE,
        "revisions": [],
        "final": None,
    }
    h = request_hash(req)
    ok_revs = [r for r in man["revisions"] if r.get("status") == "ok"]
    if not args.revise and not args.force and any(r.get("request_hash") == h and (ROOT / r["raw"]).exists() for r in ok_revs):
        print(f"[skip] {rid}: identical request already generated ({ok_revs[-1]['raw']}). Use --force or --revise.")
        return 0

    version = len(man["revisions"]) + 1
    out_rel = f"assets/source/generated/{rid}/v{version}.png"
    out_abs = ROOT / out_rel
    out_abs.parent.mkdir(parents=True, exist_ok=True)
    prev_raw = ok_revs[-1]["raw"] if ok_revs else None
    prompt = full_prompt(req, args.revise, prev_raw)
    started = now()
    print(f"[run] {rid} v{version} -> {out_rel}")
    # optional reference images (request "reference": [paths]) are attached so the design stays the same
    refs = [str(ROOT / r) for r in req.get("reference", [])]
    attach = [a for r in refs for a in ("-i", r)]
    if refs:
        prompt = "Use the attached reference image(s) as the exact design to follow. " + prompt
    try:
        proc = subprocess.run(
            [str(CODEX), "exec", "--sandbox", "workspace-write", "--color", "never", codex_instruction(prompt, out_rel), *attach],
            cwd=ROOT,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=TIMEOUT_S,
        )
        log = (proc.stdout or "") + "\n" + (proc.stderr or "")
        rc = proc.returncode
    except subprocess.TimeoutExpired:
        log, rc = "timeout", -1
    (out_abs.parent / f"v{version}.log.txt").write_text(log[-6000:], encoding="utf-8")

    size = png_size(out_abs) if out_abs.exists() else None
    status = "ok" if size else "failed"
    rev = {
        "version": version,
        "status": status,
        "created_at": started,
        "finished_at": now(),
        "tool": f"Codex CLI ({subprocess.run([str(CODEX), '--version'], capture_output=True, text=True).stdout.strip()}) $imagegen built-in image_gen",
        "request_hash": h,
        "prompt": prompt,
        "revise_note": args.revise,
        "raw": out_rel,
        "size": list(size) if size else None,
        "exit_code": rc,
    }
    man["revisions"].append(rev)
    save_json(man_path, man)
    if status != "ok":
        # no automatic retry (usage limits): report and stop
        tail = log.strip().splitlines()[-8:]
        print(f"[failed] {rid} v{version} (exit {rc}). Log tail:\n  " + "\n  ".join(tail))
        return 1
    print(f"[ok] {rid} v{version} {size[0]}x{size[1]} -> {out_rel}")
    return 0


def cmd_approve(args) -> int:
    man_path = MANIFEST_DIR / f"{args.id}.json"
    man = load_json(man_path)
    if not man:
        print(f"no manifest for {args.id}")
        return 1
    req = load_json(ROOT / man["request"])
    revs = [r for r in man["revisions"] if r["status"] == "ok"]
    rev = next((r for r in revs if r["version"] == args.version), None) if args.version else (revs[-1] if revs else None)
    if not rev:
        print("no successful revision to approve")
        return 1
    final = req.get("final")
    if not final:
        print("request has no 'final' export settings")
        return 1
    src = ROOT / rev["raw"]
    dst = ROOT / final["path"]
    dst.parent.mkdir(parents=True, exist_ok=True)
    try:
        from PIL import Image
    except ImportError:
        shutil.copyfile(src, dst)
    else:
        im = Image.open(src).convert("RGBA")
        if final.get("square", True):
            s = min(im.size)
            l, t = (im.width - s) // 2, (im.height - s) // 2
            im = im.crop((l, t, l + s, t + s))
        if final.get("size"):
            n = final["size"]
            im = im.resize((n, int(n * im.height / im.width)), Image.LANCZOS)
        fmt = final.get("format", dst.suffix.lstrip(".")).lower()
        if fmt in ("jpg", "jpeg"):
            im.convert("RGB").save(dst, quality=88)
        elif fmt == "webp":
            im.save(dst, "WEBP", quality=88, method=6)
        else:
            im.save(dst)
    man["final"] = {"path": final["path"], "from_version": rev["version"], "approved_at": now(), "bytes": dst.stat().st_size}
    save_json(man_path, man)
    print(f"[approved] {args.id} v{rev['version']} -> {final['path']} ({dst.stat().st_size} bytes)")
    return 0


def cmd_status(args) -> int:
    for p in sorted(MANIFEST_DIR.glob(f"{args.id or '*'}.json")):
        m = load_json(p)
        last = m["revisions"][-1] if m["revisions"] else None
        fin = m.get("final") or {}
        print(f"{m['id']:<32} revs={len(m['revisions'])} last={last and last['status']} final={fin.get('path', '-')} (v{fin.get('from_version', '-')})")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("generate")
    g.add_argument("request")
    g.add_argument("--revise")
    g.add_argument("--force", action="store_true")
    a = sub.add_parser("approve")
    a.add_argument("id")
    a.add_argument("--version", type=int)
    s = sub.add_parser("status")
    s.add_argument("id", nargs="?")
    args = ap.parse_args()
    return {"generate": cmd_generate, "approve": cmd_approve, "status": cmd_status}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
