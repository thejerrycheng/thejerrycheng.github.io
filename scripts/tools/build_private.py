#!/usr/bin/env python3
"""Take the private content out of the published files and publish it encrypted.

The site is a public repo, so anything committed can be read. The research ideas
and the Read the Room page are therefore not committed as themselves: this
script lifts them out, encrypts them (scripts/tools/private_crypto.js), and
leaves behind only the .enc a browser can open with the passphrase.

Run it after any rebuild of papers_data.json, or after editing m2-private.html:

    JC_PRIVATE_PASS=... python3 scripts/tools/build_private.py

Idempotent. The plaintext stays on disk, git-ignored:
  papers/private-ideas.json · papers/reviews.json · m2-private.html · the M2 PDFs · wuji-private.html · its PDF
  mabel-v2-private.html · mabel-v2-twist-lock-private.html · assets/private/mabel-v2/
"""
import hashlib, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TOOL = os.path.join(ROOT, "scripts", "tools", "private_crypto.js")
PASS = os.environ.get("JC_PRIVATE_PASS")
if not PASS:
    sys.exit("set JC_PRIVATE_PASS")

MANIFEST = None   # set once ROOT is known

def _sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

def enc(src, dst):
    """Encrypt, but only when the plaintext actually changed — a fresh IV every
    run would rewrite every .enc and put megabytes of noise in each commit."""
    digest = _sha(src)
    if MANIFEST.get(dst) == digest and os.path.exists(dst):
        print(f"unchanged {os.path.relpath(src, ROOT)}")
        return
    subprocess.run(["node", TOOL, "encrypt", src, dst, "--pass", PASS], check=True)
    MANIFEST[dst] = digest

def p(*a): return os.path.join(ROOT, *a)

MANIFEST_PATH = p("papers", ".private-manifest.json")     # local, git-ignored
MANIFEST = json.load(open(MANIFEST_PATH)) if os.path.exists(MANIFEST_PATH) else {}

# ---- 1. the research ideas -------------------------------------------------
# schema.py is the source of truth for the ideas and the order they appear in;
# reviews.json is the built review text. Both are git-ignored. Anything the last
# papers rebuild left lying in the public files gets lifted out here.
db_path, rv_path = p("papers", "papers_data.json"), p("papers", "reviews.json")
src_path = p("papers", "private-ideas.json")          # local plaintext, git-ignored
db = json.load(open(db_path))
payload = (json.load(open(src_path)) if os.path.exists(src_path)
           else {"ideas": [], "reviews": {}, "paperIdeas": {}})

sys.path.insert(0, p("papers", "tools"))
try:
    import schema
    payload["ideas"] = schema.ordered_ideas()
except Exception as e:                                 # tools not on this machine
    print(f"schema.py unavailable ({e}); keeping the ideas already in {src_path}")
    if db["meta"].get("ideas"):
        payload["ideas"] = db["meta"]["ideas"]
db["meta"].pop("ideas", None)

if os.path.exists(rv_path):
    payload["reviews"] = json.load(open(rv_path))

# the paper->idea tags: ids alone say more than they should, so they travel encrypted
moved = 0
for x in db["papers"]:
    if x.get("ideas"):
        payload["paperIdeas"][x["id"]] = sorted(set(payload["paperIdeas"].get(x["id"], []) + x.pop("ideas")))
        moved += 1

if not payload["ideas"]:
    sys.exit("no ideas found — rebuild papers_data.json, or restore papers/private-ideas.json")

json.dump(payload, open(src_path, "w"), ensure_ascii=False)
json.dump(db, open(db_path, "w"), ensure_ascii=False)
print(f"private: {len(payload['ideas'])} ideas, {len(payload['reviews'])} reviews, "
      f"{len(payload['paperIdeas'])} tagged papers ({moved} lifted out of papers_data.json this run)")

enc(src_path, p("papers", "private-ideas.enc"))

# ---- 2. the Read the Room page and its PDFs --------------------------------
os.makedirs(p("assets", "private"), exist_ok=True)
enc(p("m2-private.html"), p("assets", "private", "m2.enc"))
for pdf in ("read-the-room.pdf", "supplement.pdf"):
    f = p("assets", "projects", "m2", pdf)
    if os.path.exists(f):
        enc(f, f + ".enc")

# ---- 3. the WUJI chopsticks page and its PDF (private while the project is ongoing) ----
if os.path.exists(p("wuji-private.html")):
    enc(p("wuji-private.html"), p("assets", "private", "wuji.enc"))
f = p("assets", "private", "wuji_hand2_sim.pdf")
if os.path.exists(f):
    enc(f, f + ".enc")
for dirpath, _, files in os.walk(p("assets", "private", "wuji")):      # the page's videos, figures, images
    for name in sorted(files):
        if not name.endswith(".enc"):
            f = os.path.join(dirpath, name); enc(f, f + ".enc")

# ---- 4. the Rehearse pages (coming soon; plaintext kept local as <slug>-private.html) ----
for slug in ("rehearse", "rehearse-wbc", "rehearse-library"):
    if os.path.exists(p(slug + "-private.html")):
        enc(p(slug + "-private.html"), p("assets", "private", slug + ".enc"))

# ---- 5. the SuperDexterity page (coming soon). Its plaintext is generated, not hand-edited:
#         python3 ~/Desktop/SuperDexterity/scripts/tools/build_site.py   writes superdexterity-private.html ----
#         Its media (hero still, thumbnails, videos) is never copied here in the clear: the page names each
#         file in a data-sd / data-sd-poster attribute, and those files are encrypted straight from the
#         project checkout (SD_MEDIA, default ~/Desktop/SuperDexterity/site/media) to
#         assets/private/superdexterity/<name>.enc, which the page decrypts to blob URLs once unlocked.
if os.path.exists(p("superdexterity-private.html")):
    enc(p("superdexterity-private.html"), p("assets", "private", "superdexterity.enc"))
    import re
    sd_names = sorted(set(re.findall(r'data-sd(?:-poster)?="([\w.-]+)"',
                                     open(p("superdexterity-private.html"), encoding="utf-8").read())))
    sd_media = os.path.expanduser(os.environ.get("SD_MEDIA") or "~/Desktop/SuperDexterity/site/media")
    if sd_names:
        os.makedirs(p("assets", "private", "superdexterity"), exist_ok=True)
    sd_missing = [n for n in sd_names if not os.path.exists(os.path.join(sd_media, n))]
    for n in sd_names:
        if n not in sd_missing:
            enc(os.path.join(sd_media, n), p("assets", "private", "superdexterity", n + ".enc"))
    if sd_missing:
        print(f"superdexterity: {len(sd_missing)} media file(s) not found in {sd_media}: {', '.join(sd_missing)}")

# ---- 6. the MABEL V2 pages (coming soon). Plaintext kept local as <slug>-private.html; their media
#         (images, videos, PDFs) lives in assets/private/mabel-v2/ and is published only as .enc ----
for slug in ("mabel-v2", "mabel-v2-twist-lock", "mabel-v2-power"):
    if os.path.exists(p(slug + "-private.html")):
        enc(p(slug + "-private.html"), p("assets", "private", slug + ".enc"))
for dirpath, _, files in os.walk(p("assets", "private", "mabel-v2")):
    for name in sorted(files):
        if not name.endswith(".enc"):
            f = os.path.join(dirpath, name); enc(f, f + ".enc")

json.dump(MANIFEST, open(MANIFEST_PATH, "w"), indent=1)

print("\ndone — now regenerate the XMind/Markdown downloads if the ideas moved:")
print("  python3 papers/tools/make_xmind.py")
