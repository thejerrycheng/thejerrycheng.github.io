#!/usr/bin/env python3
"""Single source of truth for publications + projects.

Reads assets/data/catalog.json and writes
  * assets/js/catalog.js               (window.CATALOG, for the quick-look popups)
  * index.html         between  <!-- catalog:pub-strip -->  / <!-- catalog:proj-strip -->
  * publications.html  between  <!-- catalog:pub-list -->
  * projects.html      between  <!-- catalog:proj-list -->
Static HTML is generated (not rendered client-side) so the pages stay indexable.
Re-run after editing catalog.json:  python3 scripts/build_catalog.py
"""
import json, re, pathlib, html

ROOT = pathlib.Path(__file__).resolve().parent.parent
cat = json.loads((ROOT / "assets/data/catalog.json").read_text())

ARROW_L = '<button class="c-btn prev" aria-label="Previous slide"><svg viewBox="0 0 24 24"><polyline points="15 6 9 12 15 18"/></svg></button>'
ARROW_R = '<button class="c-btn next" aria-label="Next slide"><svg viewBox="0 0 24 24"><polyline points="9 6 15 12 9 18"/></svg></button>'

def attr(s): return html.escape(s, quote=True)

def link_html(l):
    ext = "" if l.get("internal") else ' target="_blank" rel="noopener"'
    return f'<a href="{attr(l["href"])}"{ext}>{l["label"]}</a>'

def links_html(item):
    return '<div class="links">' + "".join(link_html(l) for l in item["links"]) + "</div>"

def thumb_html(item):
    imgs, alts = list(item["images"]), item.get("alts", [])
    if item.get("thumb"): imgs[0] = item["thumb"]   # light copy of the same figure; the popup keeps the original
    fit = f' class="fit-{item.get("fit", "cover")}"'
    clip = (f'<div class="hover-video"><video muted loop playsinline preload="none" poster="{attr(imgs[0])}" data-src="{attr(item["video"])}"></video></div>'
            if item.get("video") else "")
    if len(imgs) > 1:
        slides = "".join(f'<div class="slide"><img src="{attr(src)}" alt="{attr(alts[i] if i < len(alts) else "")}" decoding="async"{fit}></div>' for i, src in enumerate(imgs))
        return f'<div class="pub-thumb"><div class="pub-carousel" data-carousel><div class="carousel-track">{slides}</div>{ARROW_L}{ARROW_R}</div>{clip}</div>'
    out = f'<img src="{attr(imgs[0])}" alt="{attr(alts[0] if alts else "")}" loading="lazy" decoding="async"{fit}>'
    return f'<div class="pub-thumb">{out}{clip}</div>'

def target(p):
    """Where a publication card leads: its project page if it has one, else the paper itself."""
    for l in p["links"]:
        if l["label"] == "Website": return l["href"], bool(l.get("internal"))
    return p["href"], not p["href"].startswith("http")

def pub_row(p):
    go, internal = target(p)
    ext = "" if internal else ' target="_blank" rel="noopener"'
    venue = f'<em>{p["venue"]}</em>, {p["year"]}' + (f' &middot; {p["note"]}' if p.get("note") else "")
    venue_line = "" if p.get("hide_venue") else f'        <span class="venue">{venue}</span>\n'
    first = ' data-first' if p.get("first_author") or p["authors"].lstrip().startswith("<b>") else ""      # listing.js filters on these
    return f'''    <div class="pub card card-hover" id="{p["id"]}" data-go="{attr(go)}"{' data-go-new' if not internal else ''} data-year="{p["year"]}"{first}>
      {thumb_html(p)}
      <div class="pub-meta">
        <a href="{attr(go)}"{ext}><span class="papertitle">{p["title"]}</span></a><span class="proj-year">{p["year"]}</span>
        <span class="authors">{p["authors"]}</span>
{venue_line}        {links_html(p)}
        <p class="pub-desc">{p["desc"]}</p>
      </div>
    </div>'''

def soon_row(p):
    """An unpublished project: name, year and a link to its locked page -- no image, tag, group or description."""
    return f'''    <div class="pub card card-hover is-soon" id="{p["id"]}" data-go="{attr(p["href"])}" data-year="{p["year"]}" data-group="">
      <div class="pub-thumb soon-thumb" aria-hidden="true"><span>Coming soon</span></div>
      <div class="pub-meta">
        <span class="papertitle">{p["title"]}</span><span class="proj-year">{p["year"]}</span>
        <div class="links"><a href="{attr(p["href"])}">Coming soon</a></div>
      </div>
    </div>'''

def proj_row(p):
    if p.get("soon"): return soon_row(p)
    l0 = p["links"][0]
    go = f' data-go="{attr(l0["href"])}"' + ("" if l0.get("internal") else " data-go-new")
    tag = f'\n      <span class="proj-tag">{p["tag"]}</span>' if p.get("tag") else ""
    return f'''    <div class="pub card card-hover" id="{p["id"]}"{go} data-year="{p["year"]}" data-tag="{attr(p.get("tag", ""))}" data-group="{p["group"]}">{tag}
      {thumb_html(p)}
      <div class="pub-meta">
        <span class="papertitle">{p["title"]}</span><span class="proj-year">{p["year"]}</span>
        <p class="proj-body">{p["desc"]}</p>
        {links_html(p)}
      </div>
    </div>'''

def strip_card(kind, p):
    page = "publications.html" if kind == "publications" else "projects.html"
    href, extra = f'{page}#{p["id"]}', ""
    if kind == "publications":
        go, internal = target(p)
        href, extra = go, ' data-direct' + ("" if internal else ' target="_blank" rel="noopener"')
    tag = f'{p.get("venue_short", p["venue"])} {p["year"]}' if kind == "publications" else f'{p.get("tag", "Project")} {p["year"]}'
    sub = p["authors"] if kind == "publications" else p["desc"]
    fit = f' class="fit-{p.get("fit", "cover")}"'
    alt = (p.get("alts") or [""])[0]
    clip = (f'<span class="hover-video"><video muted loop playsinline preload="none" poster="{attr(p.get("thumb", p["images"][0]))}" data-src="{attr(p["video"])}"></video></span>'
            if p.get("video") else "")
    return f'''      <a class="slide" href="{attr(href)}" data-kind="{kind}" data-id="{p["id"]}"{extra}>
        <span class="slide-media"><img src="{attr(p.get("thumb", p["images"][0]))}" alt="{attr(alt)}" decoding="async"{fit}>{clip}</span>
        <span class="slide-tag">{tag}</span>
        <span class="slide-body">
          <span class="slide-title">{p.get("short", p["title"])}</span>
          <span class="slide-sub">{sub}</span>
          <span class="slide-cta">{"Open" if kind == "publications" else "Quick look"}</span>
        </span>
      </a>'''

def inject(path, marker, body):
    f = ROOT / path; s = f.read_text()
    pat = re.compile(rf"(<!-- catalog:{marker} -->)(.*?)(<!-- /catalog:{marker} -->)", re.S)
    assert pat.search(s), f"marker {marker} missing in {path}"
    s = pat.sub(lambda m: m.group(1) + "\n" + body + "\n" + m.group(3), s)
    f.write_text(s); print(f"  {path}: {marker} ({len(body)} chars)")

pubs, projs = cat["publications"], cat["projects"]
# "soon": true marks an unpublished project. It is listed on projects.html only (title + locked link,
# placed after the finished work); it never reaches the home strip or catalog.js, so nothing about it ships.
done = [p for p in projs if not p.get("soon")]
projs = done + [p for p in projs if p.get("soon")]
public = dict(cat, projects=done)
(ROOT / "assets/js/catalog.js").write_text("/* generated by scripts/build_catalog.py from assets/data/catalog.json */\nwindow.CATALOG = " + json.dumps(public, ensure_ascii=False) + ";\n")
print("  assets/js/catalog.js")
inject("publications.html", "pub-list", "\n\n".join(pub_row(p) for p in pubs))
# the projects page: newest first; listing.js filters on data-group
GROUPS = ("rl", "learning", "classical", "hardware")
assert all(p.get("group") and set(p["group"].split()) <= set(GROUPS) for p in done), "every project needs one or more groups (space-separated): " + ", ".join(GROUPS)
inject("projects.html", "proj-list", "\n\n".join(proj_row(p) for p in projs))
inject("index.html", "pub-strip", "\n".join(strip_card("publications", p) for p in pubs))
inject("index.html", "proj-strip", "\n".join(strip_card("projects", p) for p in done))
print("done:", len(pubs), "publications,", len(projs), "projects")
