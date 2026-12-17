/* Weekly updates — the slide player.
   Everything it shows is published encrypted (d/*.enc): the passphrase turns into an AES-GCM key in the browser.
   Keys:  → ↓ Space Enter PgDn: next   ← ↑ Shift+Space PgUp Backspace: back   Home / End: very first / very last
          [ ]: previous / next week   1-9… then Enter: slide n of this week   M: slides   W: weeks   T: progress
          N: notes   F: full screen   ?: keys   Esc: close   L: lock */
"use strict";
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/* tiny inline markup: **bold**, _grey_ */
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\s)_(.+?)_(?=\s|$|[.,;:])/g, '$1<span style="color:var(--grey)">$2</span>');
const W = 1600, H = 900;

/* ================================================================ crypto */
const Crypto = (() => {
  const subtle = crypto.subtle, STORE = "jc-weekly-key";
  let KEY = null, META = null;
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64o = u => btoa(String.fromCharCode(...new Uint8Array(u)));
  async function open(buf, k = KEY) {
    const a = new Uint8Array(buf);
    if (a[0] !== 74 || a[1] !== 67 || a[2] !== 69 || a[3] !== 49) throw new Error("not a JCE1 file");
    return subtle.decrypt({ name: "AES-GCM", iv: a.slice(4, 16) }, k, a.slice(16));
  }
  async function check(k) {
    try { return new TextDecoder().decode(await open(b64(META.verify).buffer, k)) === "jc-weekly-ok"; } catch { return false; }
  }
  async function derive(pass) {
    const base = await subtle.importKey("raw", new TextEncoder().encode(pass.trim().toLowerCase()), "PBKDF2", false, ["deriveKey"]);
    return subtle.deriveKey({ name: "PBKDF2", salt: b64(META.salt), iterations: META.iter, hash: "SHA-256" }, base,
      { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
  }
  return {
    async init() {
      META = await (await fetch("d/meta.json", { cache: "no-store" })).json();
      const saved = localStorage.getItem(STORE);
      if (saved) { try { const k = await subtle.importKey("raw", b64(saved), "AES-GCM", true, ["decrypt"]); if (await check(k)) KEY = k; } catch { } }
      const m = /[?&]key=([^&]*)/.exec(location.search);
      if (m) {
        history.replaceState(null, "", location.pathname + location.hash);
        if (!KEY) await this.unlock(decodeURIComponent(m[1].replace(/\+/g, " ")));
      }
      return !!KEY;
    },
    async unlock(pass) {
      const k = await derive(pass);
      if (!(await check(k))) return false;
      KEY = k; localStorage.setItem(STORE, b64o(await subtle.exportKey("raw", k))); return true;
    },
    lock() { KEY = null; localStorage.removeItem(STORE); },
    async bytes(name) {
      const r = await fetch("d/" + name + ".enc", name === "index.json" ? { cache: "no-store" } : {});   // media names are content hashes; the index is not, so never take it from cache
      if (!r.ok) throw new Error(name + " " + r.status);
      return open(await r.arrayBuffer());
    }
  };
})();

const Media = (() => {
  const cache = new Map();
  const TYPE = { mp4: "video/mp4", jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };
  return {
    url(name) {
      if (!cache.has(name)) cache.set(name, Crypto.bytes(name).then(b =>
        URL.createObjectURL(new Blob([b], { type: TYPE[name.split(".").pop()] || "application/octet-stream" }))));
      return cache.get(name);
    },
    raw(name) { return Crypto.bytes(name); }
  };
})();

/* ================================================================ data + position */
let DATA, FLAT = [], POS = 0;
const wk = i => DATA.weeks[FLAT[i].w], sl = i => wk(i).slides[FLAT[i].i];
function weekStart(w) { return FLAT.findIndex(f => f.w === w); }
function weekEnd(w) { let j = -1; FLAT.forEach((f, k) => { if (f.w === w) j = k; }); return j; }

/* ================================================================ rendering */
function mediaEl(it, ctx) {
  const src = it.v || it.i, kind = it.v ? "video" : "img";
  const m = h("div", "media" + (it.fit === "cover" ? " cover" : ""));
  m.dataset.k = "m:" + src + (it.kx || "");
  m.dataset.a = "";
  const box = h("div", "box" + (it.clear ? " clear" : ""));
  if (it.tag) box.append(h("span", "pill tag " + (it.tc || ""), esc(it.tag)));
  const el = document.createElement(ctx.thumb && kind === "video" ? "img" : kind);
  if (kind === "video") { el.muted = true; el.loop = it.loop !== false; el.playsInline = true; el.preload = "auto"; }
  const name = ctx.thumb && kind === "video" ? (it.p || null) : src;
  if (name) el.dataset.src = name;
  if (kind === "video" && it.p && !ctx.thumb) el.dataset.poster = it.p;
  if (it.rate) el.dataset.rate = it.rate;
  box.append(el);
  m.append(box);
  if (it.cap) m.append(h("div", "cap", md(it.cap)));
  if (it.flex) m.style.flex = it.flex;
  if (it.ar) { box.style.flex = "none"; box.style.aspectRatio = it.ar; }
  return m;
}

function item(it, ctx) {
  if (it.v || it.i) return mediaEl(it, ctx);
  if (it.g) {
    const g = h("div", "grid");
    const n = it.g.length, c = it.c || (n <= 3 ? n : n === 4 ? 2 : 3);
    g.style.gridTemplateColumns = `repeat(${c},minmax(0,1fr))`;
    g.style.gridTemplateRows = `repeat(${Math.ceil(n / c)},minmax(0,1fr))`;
    it.g.forEach(x => g.append(item(x, ctx)));
    if (it.flex) g.style.flex = it.flex;
    return g;
  }
  if (it.pts) {
    const u = h("ul", "pts" + (it.small ? " small" : ""));
    it.pts.forEach(p => {
      const m = /^\*\*([+−-])\*\*\s*/.exec(p), cls = m ? (m[1] === "+" ? "pro" : "con") : "";
      const li = h("li", cls, md(m ? p.slice(m[0].length) : p)); li.dataset.a = ""; u.append(li); });
    return u;
  }
  if (it.txt) { const e = h("div", "txt", md(it.txt)); e.dataset.a = ""; return e; }
  if (it.m3) return m3El(it, ctx);
  if (it.big) { const e = h("div", "big", md(it.big)); e.dataset.a = ""; return e; }
  if (it.anat) return anatEl(it.anat, ctx);
  if (it.outline) {                                   // the paper's outline: columns of sections, each with its subsections
    const e = h("div", "outl" + (it.grade ? " grade" : "")); let i = 0;    // grade: the same outline, lit by how much each part changed
    it.outline.forEach(col => { const c = h("div", "ocol"); col.forEach(sec => {
      const d = h("div", "osec" + (sec.c ? " " + sec.c : "") + (sec.g ? " g-" + sec.g : "")); d.dataset.k = "ol:" + sec.n;
      const hd = h("div", "oh", `<span class="on">${esc(sec.n)}</span><span class="ot">${md(sec.t)}</span>${sec.tag ? `<span class="otag">${esc(sec.tag)}</span>` : ""}`);
      d.append(hd);
      if (sec.sub.length) { const ul = h("ul"); sec.sub.forEach((x, j) => { const [t, g] = Array.isArray(x) ? x : [x, ""];
        const li = h("li", (/to do/.test(t) ? "todo " : "") + (g ? "g-" + g : ""), md(t)); li.dataset.k = "ol:" + sec.n + ":" + j;
        li.style.setProperty("--d", (0.35 + 0.025 * i++) + "s"); ul.append(li); }); d.append(ul); }
      if (!it.grade) d.style.animationDelay = (0.08 + 0.06 * i++) + "s";
      if (it.grade && sec.sub.some(x => Array.isArray(x) && x[1] === "h")) d.classList.add("has-h");
      c.append(d); }); e.append(c); });
    if (it.grade) e.append(h("div", "olegend", '<span class="lh">Rewritten</span><span class="lp">Polished</span>'));
    e.dataset.a = ""; return e;
  }
  if (it.toc) { const e = h("div", "toc"); it.toc.forEach(([n, t, x], i) => { const r = h("div", "tocr", `<span class="tn">${esc(n)}</span><span class="tt">${md(t)}</span><span class="tx">${md(x)}</span>`); r.style.animationDelay = (0.1 + i * 0.07) + "s"; e.append(r); }); e.dataset.a = ""; return e; }
  if (it.lead) { const e = h("div", "lead", md(it.lead)); e.dataset.a = ""; return e; }
  if (it.chips) { const e = h("div", "chips"); it.chips.forEach(c => e.append(h("span", "pill", md(c).replace(/\s\[([\d,]+)\]$/, ' <span class="cn">[$1]</span>')))); e.dataset.a = ""; return e; }
  if (it.stats) {
    const e = h("div", "stats" + (it.h ? " h" : ""));
    it.stats.forEach(s => { const d = h("div", "stat" + (it.sm ? " sm" : ""), `<div class="v">${md(s.v)}</div><div class="l">${md(s.l)}</div>`); d.dataset.a = ""; d.dataset.k = "st:" + s.l; e.append(d); });
    return e;
  }
  if (it.m3) return m3El(it, ctx);
  if (it.tl) return tlEl(it.tl, ctx);
  if (it.ag) return agEl(it.ag, ctx);
  if (it.anim) { const e = h("div", "anim"); e.dataset.k = "an:" + it.anim; e.dataset.a = ""; e._anim = it.anim; e._opts = it; if (ctx.thumb) e._thumb = 1; return e; }
  if (it.zg) return zgEl(it.zg, ctx);
  if (it.rp) return rpEl(it.rp, ctx);
  if (it.bars) return barsEl(it.bars, ctx);
  if (it.eq) { const e = h("div", "eq" + (it.small ? " small" : ""), it.eq); e.dataset.a = ""; return e; }
  if (it.table) return tableEl(it.table);
  if (it.reflist) {
    const e = h("div", "reflist");
    it.reflist.forEach((r, k) => e.append(h("div", "", `<b>[${r.n || k + 1}]</b>${r.u ? `<a href="${esc(r.u)}" target="_blank" rel="noopener">${md(r.t)}</a>` : md(r.t)}`)));
    return e;
  }
  if (it.dia) return diaEl(it.dia, ctx);
  if (it.space) { const e = h("div"); e.style.flex = it.space; return e; }
  return h("div");
}

function cardEl(c, ctx) {
  const e = h("div", "card" + (c.dark ? " dark" : "") + (c.bare ? " bare" : "") + (c.mid ? " mid" : ""));
  e.dataset.k = "c:" + (c.k || (c.l || "") + "|" + (c.h || ""));
  e.dataset.a = "";
  if (c.w) e.style.flex = c.w; else e.style.flex = 1;
  if (c.l || c.h) {
    const hd = h("div", "hd");
    if (c.l) hd.append(h("span", "pill " + (c.pc || ""), md(c.l)));
    if (c.h) hd.append(h("div", "head", md(c.h)));
    if (c.hz) hd.append(h("span", "hz", esc(c.hz)));
    e.append(hd);
  }
  const f = h("div", "fill");
  (c.it || []).forEach(x => f.append(item(x, ctx)));
  e.append(f);
  return e;
}

function renderSlide(s, ctx) {
  const e = h("div", "slide " + (s.k || "std"));
  if (s.k === "cover") {
    const t = h("div", "bigt", md(s.t)); t.dataset.k = "big"; e.append(t);
    if (s.sub) { const b = h("div", "bigs", md(s.sub)); b.dataset.k = "bigs"; b.dataset.a = ""; e.append(b); }
    if (s.cards) { const r = h("div", "row3"); s.cards.forEach(c => r.append(cardEl(c, ctx))); e.append(r); }
    return e;
  }
  if (s.k === "section") {
    const t = h("div", "bigt", md(s.t)); t.dataset.k = "big"; e.append(t);
    if (s.sub) { const b = h("div", "bigs", md(s.sub)); b.dataset.k = "bigs"; b.dataset.a = ""; e.append(b); }
    return e;
  }
  const t = h("div", "title", md(s.t)); t.dataset.k = "t"; e.append(t);
  if (s.sub) { const b = h("div", "sub", md(s.sub)); b.dataset.k = "sub"; b.dataset.a = ""; e.append(b); } else e.classList.add("nosub");
  const body = h("div", "body");
  const rows = s.rows || (s.cards ? [s.cards] : []);
  if (rows.length > 1) {
    body.classList.add("rows");
    rows.forEach((r, k) => { const rr = h("div", "row"); if (s.rh) rr.style.flex = s.rh[k]; r.forEach(c => rr.append(cardEl(c, ctx))); body.append(rr); });
  } else (rows[0] || []).forEach(c => body.append(cardEl(c, ctx)));
  e.append(body);
  if (s.take) {
    const tk = h("div", "take", `<span class="pill">${esc(s.take.l || "TAKEAWAY")}</span><span>${md(s.take.x)}</span>`);
    tk.dataset.k = "take"; tk.dataset.a = ""; e.append(tk);
  } else e.classList.add("notake");
  if (!ctx.thumb && s.zid) {
    e.classList.add("zoomable");
    const w = DATA.weeks.find(x => x.slides.includes(s)), have = new Set((w ? w.slides : []).filter(x => x.zoom && x.zoom.t === s.zid).map(x => x.zoom.row));
    $$("tr[data-row]", e).forEach(t => t.classList.toggle("has", have.has(t.dataset.row)));
  }
  if (!ctx.thumb && s.zid) {                       // the table: rows open their slides; a tiny skip
    const sk = h("button", "tinybtn skip", "Skip comparisons ›"); sk.onclick = ev => { ev.stopPropagation(); skipDetails(s.zid); }; e.append(sk);
  }
  if (!ctx.thumb && s.zoom) {                      // a detail: a tiny way back to its table
    const bk = h("button", "tinybtn back", "‹ Table"); bk.onclick = ev => { ev.stopPropagation(); goTable(s.zoom.t); }; e.append(bk);
  }
  if (s.refs && s.refs.length) {
    e.classList.add("hasrefs");
    const r = h("div", "refs");
    s.refs.forEach((x, k) => r.append(h("span", "", `[${x.n || k + 1}] ${x.u ? `<a href="${esc(x.u)}" target="_blank" rel="noopener" title="${esc(x.t)}">${esc(x.s || x.t)}</a>` : esc(x.s || x.t)}`)));
    e.append(r);
  }
  return e;
}

/* ---- table */
function tableEl(t) {
  const wrap = h("div", ""); wrap.style.cssText = "flex:1;min-height:0;overflow:hidden";
  const tb = h("table", "tb" + (t.num ? " num" : "") + (t.left ? " left" : ""));
  const tr = h("tr"); t.cols.forEach(c => tr.append(h("th", "", md(c)))); const th = h("thead"); th.append(tr); tb.append(th);
  const body = h("tbody");
  t.rows.forEach(r => {
    const row = h("tr", (r.ours ? "ours" : "") + (r.cls ? " " + r.cls : "")); row.dataset.a = "";
    const rn = plain(typeof r.c[0] === "string" ? r.c[0] : ""); row.dataset.row = rn;
    r.c.forEach((c, k) => {
      let html;
      if (c === 1 || c === true) html = '<span class="y">✓</span>';
      else if (c === 0 || c === false) html = '<span class="n">—</span>';
      else if (c && typeof c === "object" && c.pill) html = `<span class="pill wk ${esc(c.c || "")}">${esc(c.pill)}</span>`;
      else html = md(c);
      if (k === 0 && r.cat) html = `<span class="cat" style="background:${r.cat}"></span>` + html + (r.ref ? `<span class="ref">[${r.ref}]</span>` : "");
      row.append(h("td", "", html));
    });
    body.append(row);
  });
  tb.append(body); wrap.append(tb);
  if (t.legend) { const l = h("div", "chips"); l.style.marginTop = "14px"; t.legend.forEach(x => l.append(h("span", "pill", `<span class="cat" style="background:${x.c};width:12px;height:12px;border-radius:3px;margin-right:8px;display:inline-block"></span>${md(x.t)}`))); wrap.append(l); }
  return wrap;
}

/* ---- overview diagram: three systems, live media, moving flow */
function diaEl(d, ctx) {
  const e = h("div", "dia");
  d.cols.forEach(c => e.append(cardEl(c, ctx)));
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.classList.add("flow");
  e.append(svg);
  e._layout = () => {
    const cs = $$(":scope > .card", e), r0 = e.getBoundingClientRect(), sc = r0.width / e.offsetWidth || 1;
    const R = cs.map(c => { const r = c.getBoundingClientRect(); return { x: (r.left - r0.left) / sc, y: (r.top - r0.top) / sc, w: r.width / sc, h: r.height / sc }; });
    let p = "";
    for (let k = 0; k + 1 < R.length; k++) {
      const a = R[k], b = R[k + 1], y = a.y + 46;
      p += `<path d="M${a.x + a.w + 6},${y} L${b.x - 6},${y}"/>`;
      p += `<path class="back" d="M${b.x - 6},${a.y + a.h - 40} L${a.x + a.w + 6},${a.y + a.h - 40}"/>`;
    }
    svg.innerHTML = p;
  };
  return e;
}

/* ---- timeline video: plays, stops at each mark, says which system acts */
function tlEl(t, ctx) {
  const e = h("div", "media"); e.style.flex = 1; e.dataset.k = "m:" + t.v; e.dataset.a = "";
  const bar = h("div", "sysbar");
  (t.sys || [["s2", "System 2 · agent"], ["s1", "System 1 · planner"], ["s0", "System 0 · policy"]]).forEach(([k, l]) => { const p = h("span", "pill " + k, esc(l)); p.dataset.s = k; bar.append(p); });
  const box = h("div", "box");
  const v = document.createElement(ctx.thumb ? "img" : "video");
  if (!ctx.thumb) { v.muted = true; v.playsInline = true; v.preload = "auto"; v.dataset.src = t.v; v.dataset.tl = "1"; if (t.rate) v.dataset.rate = t.rate; }
  else if (t.p) v.dataset.src = t.p;
  const co = h("div", "callout"), tlb = h("div", "tlbar", "<u></u>");
  box.append(v, co, tlb);
  e.append(bar, box);
  e._tl = { t, v, co, bar, tlb };
  return e;
}


/* ---- agent swimlanes: the rollout plays; Person / System 2 / 1 / 0 fill in beneath it, in step (sim time) */
const AG_LV = ["Move", "Turn", "Go far", "Rules", "Clear", "Free"];
const AG_TW = 1310;                                         // px width of a lane track (CSS .ag .tr)
function agEl(a, ctx) {
  const e = h("div", "ag" + (ctx.thumb ? " all" : "")); e.dataset.k = "ag"; e.dataset.a = "";
  const box = h("div", "box agv");
  const v = document.createElement(ctx.thumb ? "img" : "video");
  if (!ctx.thumb) { v.muted = true; v.playsInline = true; v.preload = "auto"; v.dataset.src = a.v; v.dataset.tl = "1"; if (a.p) v.dataset.poster = a.p; }
  else if (a.p) v.dataset.src = a.p;
  const co = h("div", "callout");
  box.append(v, co);
  const side = h("div", "agside");
  const lad = h("div", "ladder");
  AG_LV.forEach((x, i) => lad.append(h("span", i + 1 < a.lv ? "done" : i + 1 === a.lv ? "on" : "", `<b>${i + 1}</b>${esc(x)}`)));
  const q = h("div", "quotes");
  [...a.lanes.person.map(p => ({ ...p, r: 0 })), ...(a.lanes.reply || []).map(p => ({ ...p, r: 1 }))].sort((x, y) => x.t - y.t)
    .forEach(p => { const d = h("div", "q" + (p.r ? " r" : ""), p.r ? esc(p.x) : `“${esc(p.x)}”`); d.dataset.t = p.t; q.append(d); });
  // the guide: which step of the system is working now, and on what
  const stage = h("div", "agstage", `<div class="steps">${[["say", "Said"], ["s2", "Understood"], ["s1", "Planned"], ["s0", "Moving"]].map(([k, l], i) =>
    `<span data-s="${k}"><b>${i + 1}</b>${l}</span>`).join("<i></i>")}</div><div class="now"><span class="pill"></span><div class="tx"></div></div>`);
  const lv = h("div", "aglv", `<span>Level ${a.lv}</span><b>${esc(AG_LV[a.lv - 1] || "")}</b>`);
  const nx = h("div", "agnext", "<span>→</span> next step"); nx.onclick = ev => { ev.stopPropagation(); e._agc && e._agc.next(); };
  side.append(lad, stage, q, lv, nx);
  if (a.key) side.append(h("div", "agkey", md(a.key)));
  if (a.stats) { const st = h("div", "agstats"); a.stats.forEach(([n, l]) => st.append(h("div", "", `<b>${esc(n)}</b><span>${esc(l)}</span>`))); side.append(st); }
  const ln = h("div", "lanes"), ov = h("div", "agov"), ph = h("div", "agph");
  const T0 = a.t0, T1 = a.t1, X = t => Math.max(0, Math.min(100, (t - T0) / (T1 - T0) * 100)), PX = t => X(t) / 100 * AG_TW;
  const track = {}, els = [], heads = {};
  [["person", "Person"], ["s2", "System 2"], ["s1", "System 1"], ["s0", "System 0"]].forEach(([k, l]) => {
    const r = h("div", "lane " + k), lh = h("span", "lh", l), tr = h("div", "tr"); r.append(lh, tr); ln.append(r); track[k] = tr; heads[k] = lh; });
  a.lanes.person.forEach(p => { const m = h("i", "pm"); m.style.left = X(p.t) + "%"; track.person.append(m); els.push({ el: m, a: p.t, b: p.t }); });
  const label = (k, b) => k === "s2" ? (b.parsed ? "parser · " : `${b.lat.toFixed(1)} s · `) + b.x : b.x;
  // labels: measured with the real font, placed only where they touch nothing (no other block, no other label, inside the track)
  const ctx2 = (agEl._cv || (agEl._cv = document.createElement("canvas").getContext("2d")));
  const FONT = k => k === "s2" ? '600 12px ui-monospace,"SF Mono",Menlo,monospace' : '600 12.5px -apple-system,"SF Pro Text",system-ui,sans-serif';
  const TW = (k, t) => { ctx2.font = FONT(k); return Math.ceil(ctx2.measureText(t).width) + 2; };
  const variants = (k, b) => k === "s2"
    ? [(b.parsed ? "parser · " : `${b.lat.toFixed(1)} s · `) + b.x, b.x, b.parsed ? "parser" : `${b.lat.toFixed(1)} s`]
    : [b.x, b.x.split(" · ").pop(), b.x.split(" · ")[0]].filter((x, i, A) => A.indexOf(x) === i);
  ["s2", "s1", "s0"].forEach(k => {
    const L = a.lanes[k].filter(b => b.k !== "tick"), minor = b => b.k === "drive" || b.k === "hold";
    const P = L.map(b => ({ b, x0: PX(b.a), x1: Math.max(PX(b.b), PX(b.a) + 6) }));
    const taken = [];                                   // placed label spans
    const GAP = 8, PAD = 9;
    const clear = (u, v, self) => u >= 0 && v <= AG_TW && !taken.some(([p, q]) => p < v + GAP && q > u - GAP)
      && !P.some(o => o !== self && o.x0 < v + GAP && o.x1 > u - GAP);
    [...P.filter(p => !minor(p.b)), ...P.filter(p => minor(p.b))].forEach(p => {
      p.mode = "none";
      for (const t of variants(k, p.b)) {
        const w = TW(k, t);
        if (w + 2 * PAD <= p.x1 - p.x0 && !taken.some(([u, v]) => u < p.x1 && v > p.x0)) { p.mode = "in"; p.txt = t; taken.push([p.x0, p.x1]); break; }
        if (minor(p.b)) continue;                       // hold / drive: inside or nothing
        if (clear(p.x1 + 6, p.x1 + 6 + w, p)) { p.mode = "out"; p.txt = t; taken.push([p.x1 + 6, p.x1 + 6 + w]); break; }
        if (clear(p.x0 - 6 - w, p.x0 - 6, p)) { p.mode = "pre"; p.txt = t; taken.push([p.x0 - 6 - w, p.x0 - 6]); break; }
      }
    });
    P.forEach(p => {
      const b = p.b, d = h("div", `blk ${k} ${(b.k || "").replace(/\s/g, "")}`);
      d.style.left = X(b.a) + "%"; d.style.width = (X(b.b) - X(b.a)) + "%";
      d.innerHTML = "<u></u>" + (p.mode === "none" ? "" : `<em class="${p.mode === "in" ? "" : p.mode}">${esc(p.txt)}</em>`);
      d.title = label(k, b);
      track[k].append(d); els.push({ el: d, a: b.a, b: b.b, k });
    });
    a.lanes[k].filter(b => b.k === "tick").forEach(b => { const t = h("i", "tick"); t.style.left = X(b.a) + "%"; track[k].append(t); els.push({ el: t, a: b.a, b: b.a }); });
  });
  // commands: person -> System 2 -> System 1 (solid, as in the paper's timeline)
  const cmd = (t, r0, r1, cls) => { const c = h("i", "cmd " + cls); c.style.left = X(t) + "%"; c.dataset.r = r0 + r1; ov.append(c); els.push({ el: c, a: t, b: t }); };
  a.lanes.person.forEach(p => cmd(p.t, "p", "2", "c12"));
  a.lanes.s2.forEach(b => cmd(b.b, "2", "1", "c23"));
  ov.append(ph); ln.append(ov);
  const ax = h("div", "axis"); const dur = T1 - T0, stp = dur > 150 ? 30 : dur > 60 ? 15 : 10;
  for (let t = 0; t <= dur + 0.01; t += stp) { const s = h("span", "", t + " s"); s.style.left = (t / dur * 100) + "%"; ax.append(s); }
  ln.append(ax);
  e.append(box, side, ln);
  e._ag = { a, v, co, els, q, ph, heads, stage, lv, e };
  if (ctx.thumb) els.forEach(x => x.el.classList.add("on"));
  return e;
}
function agCtl({ a, v, co, els, q, ph, heads, stage, lv, e }) {
  const M = a.map, f = (t, i, j) => { if (t <= M[0][i]) return M[0][j]; for (let n = 1; n < M.length; n++) if (t <= M[n][i]) { const p = M[n - 1], c = M[n], u = (t - p[i]) / ((c[i] - p[i]) || 1); return p[j] + u * (c[j] - p[j]); } return M[M.length - 1][j]; };
  const v2s = t => f(t, 0, 1), s2v = t => f(t, 1, 0), T0 = a.t0, T1 = a.t1;
  const side = q.closest(".agside"), qs = $$(".q", q);
  // the story of each command, in order: the person says it (big, then it settles into the transcript), System 2 reads it,
  // System 1 plans (if a route is needed), System 0 executes. Already holding and no route: straight to System 0.
  const stops = [], ORD = { say: 0, s2: 1, s1: 2, bad: 2, s0: 3 };
  qs.forEach(d => { if (!d.classList.contains("r")) stops.push({ t: +d.dataset.t, s: "say", d, hold: 1500 }); });
  a.lanes.s2.forEach(b => stops.push({ t: b.b, s: "s2", x: b.x, hold: b.parsed ? 1000 : 1600 }));
  a.lanes.s1.filter(b => b.k !== "tick").forEach(b => stops.push({ t: b.a, s: b.k === "blocked" ? "bad" : "s1", x: b.x, hold: b.k === "drive" ? 0 : 1300 }));
  a.lanes.s0.filter(b => !["hold"].includes(b.k)).forEach(b => stops.push({ t: b.a, s: "s0", x: b.x, hold: 0 }));
  // a step logged a few ms before the command it answers still comes after it in the story
  const says = stops.filter(x => x.s === "say");
  stops.forEach(x => { if (x.s === "say") return; const p = says.filter(y => y.t >= x.t - 0.05 && y.t <= x.t + 1.0).pop(); if (p) x.t = Math.max(x.t, p.t) + ORD[x.s] * 1e-3; });
  stops.sort((x, y) => x.t - y.t || ORD[x.s] - ORD[y.s]); stops.forEach(s => s.vt = s2v(s.t));
  // the drawn pieces follow the same order: what answers a command never appears before it
  els.forEach(x => { if (!x.k) return; const p = says.filter(y => y.t >= x.a - 0.05 && y.t <= x.a + 1.0).pop();
    if (p && x.a < p.t + ORD[x.k] * 1e-3) { const d = p.t + ORD[x.k] * 1e-3 - x.a; x.a += d; if (x.b < x.a) x.b = x.a; } });
  let k = 0, waiting = false, timer = 0, ctimer = 0, raf = 0, alive = true, say = null;
  qs.forEach(d => { d._landed = d.classList.contains("r"); });
  const draw = st => {
    ph.style.left = ((st - T0) / (T1 - T0) * 100) + "%";
    const act = {};
    for (const x of els) {
      const p = x.b > x.a ? Math.max(0, Math.min(1, (st - x.a) / (x.b - x.a))) : (st >= x.a ? 1 : 0);
      x.el.style.setProperty("--p", p); x.el.classList.toggle("on", st >= x.a);
      if (x.k && st >= x.a && st <= x.b + 0.4) act[x.k] = 1;
    }
    Object.entries(heads).forEach(([kk, el]) => el.classList.toggle("act", !!act[kk]));
    let cur = -1; qs.forEach((d, i) => { const on = st >= +d.dataset.t && (d._landed || st > +d.dataset.t + 3); d.classList.toggle("on", on); if (on) cur = i; });
    qs.forEach((d, i) => d.classList.toggle("cur", i === cur));
    const shown = qs.filter(d => d.classList.contains("on")); shown.forEach((d, i) => d.classList.toggle("old", i < shown.length - 2));
    heads.person.classList.toggle("act", qs.some(d => !d.classList.contains("r") && Math.abs(st - d.dataset.t) < 1.2) || !!say);
  };
  const name = { s2: "System 2", s1: "System 1", s0: "System 0", bad: "System 1" };
  const VERB = { say: "Person", s2: "System 2 · reasons", s1: "System 1 · plans", bad: "System 1 · blocked", s0: "System 0 · executes" };
  const callout = (s) => {
    const key = s.s === "bad" ? "s1" : s.s;
    $$(".steps span", stage).forEach(x => { x.classList.toggle("on", x.dataset.s === key); });
    const order = ["say", "s2", "s1", "s0"], ki = order.indexOf(key);
    $$(".steps span", stage).forEach(x => x.classList.toggle("done", order.indexOf(x.dataset.s) < ki));
    const pill = $(".pill", stage), tx = $(".tx", stage);
    pill.className = "pill " + (s.s === "say" ? "pp" : s.s === "bad" ? "bad" : s.s); pill.textContent = VERB[s.s];
    tx.className = "tx" + (s.s === "s2" ? " mono" : s.s === "say" ? " say" : "");
    tx.textContent = s.s === "say" ? s.d.textContent : s.x;
    stage.classList.add("on"); tx.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "ease-out" });
  };
  // the spoken line: big in the free space of the side column, then it flies into its place in the transcript
  const land = (fast) => {
    if (!say) return; const { el, d } = say; say = null; side.classList.remove("saying");
    d._landed = true; d.classList.add("on");
    const r0 = el.getBoundingClientRect(), r1 = d.getBoundingClientRect(), sc = r1.height / Math.max(1, r0.height);
    if (fast || !r1.width) { el.remove(); return; }
    d.style.opacity = 0;
    el.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${r1.left - r0.left}px,${r1.top - r0.top}px) scale(${Math.min(1, sc)})`, opacity: 1 }],
      { duration: 650, easing: "cubic-bezier(.4,0,.2,1)" }).finished.then(() => { d.style.opacity = ""; el.remove(); });
  };
  const showSay = s => {
    const el = h("div", "agsay", s.d.innerHTML); side.append(el); side.classList.add("saying");
    say = { el, d: s.d };
  };
  const resume = () => { clearTimeout(timer); waiting = false; e.classList.remove("wait"); land(false); if (alive) v.play().catch(() => { }); };
  const loop = () => {
    if (!alive) return;
    // never draw past a step that has not been told yet
    const st = v.ended ? T1 : v2s(v.currentTime), cap = k < stops.length ? stops[k].t - 2e-4 : Infinity;
    draw(Math.min(st, cap)); ph.classList.toggle("end", v.ended || finished); e.classList.toggle("done", v.ended || finished);
    while (!waiting && k < stops.length && (v.currentTime >= stops[k].vt || v.ended) && (!v.paused || v.ended)) {
      const s = stops[k++];
      // every step waits for the presenter: → (or a click) moves on. Driving to the handles is told but does not stop.
      if ((s.s === "s1" && !s.hold) || s.s === "s0") { callout(s); continue; }   // execution plays: the next command waits
      v.pause(); waiting = true; e.classList.add("wait"); callout(s); if (s.s === "say") showSay(s); break;
    }
    raf = requestAnimationFrame(loop);
  };
  let intro = true, looping = false, finished = false;
  const go0 = () => { if (!alive || !intro) return; intro = false; e.classList.remove("lvup", "wait"); v.currentTime = 0; v.play().catch(() => { }); if (!looping) { looping = true; loop(); } };
  const start = () => { if (!intro) return; e.classList.add("lvup", "wait"); draw(T0 - 1); };       // the level shows until the presenter moves on
  if (v.src) start(); else v.addEventListener("loadeddata", start, { once: true });
  const pauses = s => !((s.s === "s1" && !s.hold) || s.s === "s0");
  const back = () => {                                  // one step back: the previous stop that waits, re-told exactly as going forward
    const at = waiting ? k - 1 : k - 1;
    let p = at - 1; while (p >= 0 && !pauses(stops[p])) p--;
    clearTimeout(timer); land(true); finished = false; e.classList.remove("done"); v.pause();
    if (p < 0) {                                        // back to the level card
      k = 0; waiting = false; intro = true; v.currentTime = 0;
      qs.forEach(d => { d._landed = d.classList.contains("r"); }); stage.classList.remove("on");
      $$(".steps span", stage).forEach(x => x.classList.remove("on", "done")); $(".pill", stage).textContent = ""; $(".tx", stage).textContent = "";
      e.classList.add("lvup", "wait"); draw(T0 - 1); return;
    }
    const st = stops[p]; k = p + 1; waiting = true; e.classList.add("wait");
    qs.forEach(d => { if (!d.classList.contains("r") && +d.dataset.t >= st.t - 1e-3) d._landed = false; });
    v.currentTime = Math.max(0, st.vt); callout(st); if (st.s === "say") showSay(st);
  };
  return {
    prev() { if (intro) return false; back(); return true; },
    end() {                                             // the finished slide: every step told, the video at its end
      const fin = () => { clearTimeout(timer); intro = false; finished = true; e.classList.remove("lvup"); land(true);
        k = stops.length; waiting = false; qs.forEach(d => { d._landed = true; });
        const last = [...stops].reverse().find(x => x.s !== "say"); if (last) callout(last);
        v.currentTime = Math.max(0, (v.duration || 0) - 0.05); v.pause(); e.classList.add("done"); e.classList.remove("wait");
        draw(T1); if (!looping) { looping = true; loop(); } };
      if (v.readyState >= 1) fin(); else v.addEventListener("loadedmetadata", fin, { once: true });
    },
    next() { if (intro) { clearTimeout(timer); go0(); return true; } if (waiting) { resume(); return true; } if (!v.ended && k < stops.length) { v.currentTime = Math.max(v.currentTime, stops[k].vt - 0.05); return true; } return false; },
    stop() { alive = false; clearTimeout(timer); clearTimeout(ctimer); cancelAnimationFrame(raf); land(true); }
  };
}


/* ---- an equation, term by term: each press lights one symbol, shows it on the real simulation, and says what it does */
function anatEl(a, ctx) {
  const e = h("div", "anat"); e.dataset.k = "anat"; e.dataset.a = "";
  const eq = h("div", "aeq"); a.eq.forEach(([k, x]) => { const t = h("span", k ? "tk" : "", x); if (k) t.dataset.t = k; eq.append(t); });
  const stage = h("div", "astage"), side = h("div", "atext");
  const media = a.media.map(m => { const x = mediaEl(m, ctx); x.removeAttribute("data-k"); stage.append(x); return x; });
  const dots = h("div", "adots", a.steps.map((_, i) => `<i data-i="${i}"></i>`).join(""));
  const card = h("div", "acard"); side.append(card, dots);
  const body = h("div", "abody"); body.append(stage, side);
  e.append(eq, body);
  const show = (k, anim) => {
    const st = a.steps[k];
    $$(".tk", eq).forEach(t => t.classList.toggle("hi", st.on.includes(t.dataset.t)));
    eq.classList.toggle("focus", !st.on.includes("P"));
    media.forEach((m, i) => { const on = i === st.v; m.classList.toggle("on", on); const v = $("video", m);
      if (v && !ctx.thumb) { if (on) { v.play && v.play().catch(() => { }); } else v.pause && v.pause(); } });
    card.innerHTML = `<div class="an">${k + 1} / ${a.steps.length}</div><div class="ah">${md(st.h)}</div><div class="ax">${st.x ? st.x : ""}</div>` +
      (st.m ? `<div class="am">${st.m}</div>` : "") +
      (st.rows ? `<div class="arows">${st.rows.map(([l, x]) => `<div><b>${esc(l)}</b><span>${x}</span></div>`).join("")}</div>` : "");
    if (anim) card.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.22,.8,.2,1)" });
    $$("i", dots).forEach((d, i) => { d.classList.toggle("on", i === k); d.classList.toggle("done", i < k); });
  };
  e._anat = { steps: a.steps.length, show, k: 0 };
  show(0, false);
  return e;
}
function anatCtl(e) {
  const A = e._anat; A.k = 0; A.show(0, true);
  return { next() { if (A.k < A.steps - 1) { A.show(++A.k, true); return true; } return false; },
           prev() { if (A.k > 0) { A.show(--A.k, true); return true; } return false; },
           end() { A.k = A.steps - 1; A.show(A.k, false); }, stop() { } };
}

/* ---- live diagrams (anims.js) */
function startAnim(e) { if (e._stop || !window.ANIM || !ANIM[e._anim]) return; e.innerHTML = "";
  const r = ANIM[e._anim](e, e._opts || {}); e._stop = () => { r.stop(); e._stop = null; };
  if (e._thumb) setTimeout(() => e._stop && e._stop(), 2600); }

/* ---- zoom-out grid: one rollout fills the frame, then the camera pulls back to all of them */
function zgEl(z, ctx) {
  const e = h("div", "zg"); e.dataset.k = "zg:" + (z.id || z.items.length); e.dataset.a = "";
  const c = z.c, r = Math.ceil(z.items.length / c);
  const inn = h("div", "zgin"); inn.style.gridTemplateColumns = `repeat(${c},1fr)`; inn.style.aspectRatio = `${c * 16} / ${r * 9}`;
  z.items.forEach((x, i) => {
    const cell = h("div", "zgc");
    const v = document.createElement(ctx.thumb || !x.v ? "img" : "video");
    if (v.tagName === "VIDEO") { v.muted = true; v.loop = true; v.playsInline = true; v.preload = i === (z.f || 0) ? "auto" : "metadata"; v.dataset.src = x.v; v.dataset.tl = "1"; if (x.p) v.dataset.poster = x.p; }
    else v.dataset.src = x.p || x.i;
    cell.append(v); if (x.cap) cell.append(h("div", "cap", md(x.cap)));
    inn.append(cell);
  });
  const badge = h("div", "zgb", z.count ? `<b>${esc(z.count.v)}</b><span>${esc(z.count.l)}</span>` : "");
  e.append(inn, badge); e._zg = { z, inn, badge, c, r };
  if (ctx.thumb) e.classList.add("out");
  return e;
}
function startZg(e) {
  const { z, inn, badge, c, r } = e._zg, f = z.f || 0, fx = f % c, fy = Math.floor(f / c), vids = $$("video", inn);
  inn.getAnimations().forEach(a => a.cancel()); e.classList.remove("out");
  const k = c, tx = -(fx / c) * 100 * k, ty = -(fy / r) * 100 * k;
  inn.style.transformOrigin = "0 0";
  const first = vids[f]; if (first) { first.currentTime = 0; first.play().catch(() => { }); }
  const a = inn.animate([{ transform: `translate(${tx}%,${ty}%) scale(${k})` }, { transform: `translate(${tx}%,${ty}%) scale(${k})`, offset: z.hold ? z.hold / (z.hold + 2600) : .4 }, { transform: "none" }],
    { duration: (z.hold || 1800) + 2600, easing: "cubic-bezier(.65,0,.25,1)", fill: "forwards" });
  setTimeout(() => { if (!e.closest(".slide")?._active) return; vids.forEach(v => v.play().catch(() => { })); }, (z.hold || 1800) + 200);
  a.finished.then(() => { e.classList.add("out"); }).catch(() => { });
}


/* ---- replay of a recorded episode: the video plays in real time, the paper's plots draw beneath the playhead */
const RPC = { mabel: "#FF9500", milo: "#0ABAB5", pay: "#7C5AA6", rot: "#3A9A94", grey: "#9A958C", p0: "#2F8F5B", pp: "#B4433A", line: "#E7E1D7" };
function rpEl(r, ctx) {
  const e = h("div", "rp rp-" + r.view); e.dataset.k = "rp:" + r.view; e.dataset.a = "";
  const box = h("div", "box rpv");
  const v = document.createElement(ctx.thumb ? "img" : "video");
  if (!ctx.thumb) { v.muted = true; v.playsInline = true; v.loop = true; v.preload = "auto"; v.dataset.src = r.v; if (r.p) v.dataset.poster = r.p; }
  else if (r.p) v.dataset.src = r.p;
  box.append(v); if (r.cap) box.append(h("div", "rpcap", md(r.cap)));
  const side = h("div", "rps"); e.append(box, side);
  const S = r.sig.sig, N = S.t.length, T = S.t[N - 1];
  const NS = "http://www.w3.org/2000/svg", mk = (t, a, p) => { const x = document.createElementNS(NS, t); for (const k in a) x.setAttribute(k, a[k]); if (p) p.append(x); return x; };
  const plots = [], live = [];
  const seek = t => { if (v.tagName !== "VIDEO") return; v.currentTime = Math.max(0, Math.min(T - 0.05, t)); v.play().catch(() => { }); };
  // a time plot: series [[key, colour, dash]], y range, label; future drawn faint, past solid (clip follows the playhead)
  const plot = (title, series, y0, y1, unit, hline) => {
    const wrap = h("div", "rpplot", `<div class="rpt">${title}</div>`), W = 600, H = 120;
    const svg = mk("svg", { viewBox: `0 0 ${W} ${H + 16}`, preserveAspectRatio: "none" }); wrap.append(svg);
    svg.onclick = ev => { ev.stopPropagation(); const b = svg.getBoundingClientRect(); seek((ev.clientX - b.left) / b.width * T); };
    const id = "c" + Math.random().toString(36).slice(2);
    const cp = mk("clipPath", { id }, mk("defs", {}, svg)), cr = mk("rect", { x: 0, y: -10, width: 0, height: H + 30 }, cp);
    (r.sig.phases || []).forEach(([a, b], k) => k % 2 === 0 && mk("rect", { x: a / T * W, y: 0, width: (b - a) / T * W, height: H, fill: "#F3EFE8" }, svg));
    if (hline != null) mk("line", { x1: 0, x2: W, y1: H - (hline - y0) / (y1 - y0) * H, y2: H - (hline - y0) / (y1 - y0) * H, stroke: RPC.grey, "stroke-dasharray": "2 4", "stroke-width": 1.2, "vector-effect": "non-scaling-stroke" }, svg);
    const past = mk("g", { "clip-path": `url(#${id})` }, null);
    series.forEach(([k, c, dash]) => {
      let d = ""; for (let i = 0; i < N; i += 1) { const x = S.t[i] / T * W, y = H - (Math.max(y0, Math.min(y1, S[k][i])) - y0) / (y1 - y0) * H; d += (i ? "L" : "M") + x.toFixed(1) + "," + y.toFixed(1); }
      mk("path", { d, fill: "none", stroke: c, "stroke-width": 2, opacity: .18, "stroke-dasharray": dash || "", "vector-effect": "non-scaling-stroke" }, svg);
      mk("path", { d, fill: "none", stroke: c, "stroke-width": 2.4, "stroke-dasharray": dash || "", "vector-effect": "non-scaling-stroke" }, past);
    });
    svg.append(past);
    const ph = mk("line", { y1: 0, y2: H, stroke: "#1D1D1F", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke" }, svg);
    const ax = h("div", "rpax", `<span>${y0}</span><span>${unit}</span><span>${y1}</span>`); wrap.append(ax);
    plots.push(t => { const x = t / T * W; cr.setAttribute("width", x); ph.setAttribute("x1", x); ph.setAttribute("x2", x); });
    return wrap;
  };
  const legend = items => h("div", "rpleg", items.map(([c, l, dash]) => `<span><i style="background:${dash ? `repeating-linear-gradient(90deg,${c} 0 4px,transparent 4px 7px)` : c}"></i>${l}</span>`).join(""));
  const FING = [["f_ml", RPC.mabel], ["f_mr", RPC.mabel, "5 4"], ["f_il", RPC.milo], ["f_ir", RPC.milo, "5 4"]];
  const LEG4 = [[RPC.mabel, "MABEL L"], [RPC.mabel, "MABEL R", 1], [RPC.milo, "MILO L"], [RPC.milo, "MILO R", 1], [RPC.grey, "bar radius", 1]];
  if (r.view === "program") {
    const rows = h("div", "rprows");
    const row = (lab, thr) => { const x = h("div", "rprow", `<span class="k">${lab}</span><b>–</b><span class="th">${thr}</span><i></i>`); rows.append(x); return x; };
    const rd = row("<i>d</i>", "&lt; 15 mm"), rw = row("|<i>w</i> − 2<i>ρ</i>|", "&lt; 10 mm");
    const eta = h("div", "rpeta"), ph = h("div", "rpph", ["grasp", "lift", "carry", "regrasp"].map(x => `<span data-p="${x}">${x}</span>`).join(""));
    // a chip jumps the replay to where that phase begins; regrasp never fires in this run, so it stays inert
    const first = name => { for (let i = 0; i < N; i++) if ((S.eta[i] ? S.phase[i] : "grasp") === name) return S.t[i]; return null; };
    $$("span", ph).forEach(x => { const t0 = first(x.dataset.p); if (t0 == null) { x.classList.add("na"); x.title = "Never triggered in this run"; return; }
      x.classList.add("go"); x.title = "Jump to " + x.dataset.p; x.onclick = ev => { ev.stopPropagation(); seek(t0); }; });
    side.append(rows, eta, ph, plot("Fingers (mm)", FING, 18, 50, "mm", r.sig.bar_radius_mm), legend(LEG4));
    live.push(i => {
      const d = S.d[i], w = S.w_err[i];
      $("b", rd).textContent = d.toFixed(1) + " mm"; rd.classList.toggle("ok", d < 15);
      $("b", rw).textContent = w.toFixed(1) + " mm"; rw.classList.toggle("ok", w < 10);
      eta.innerHTML = `<i>η</i> = ${S.eta[i]}`; eta.classList.toggle("on", !!S.eta[i]);
      const p = S.eta[i] ? S.phase[i] : "grasp"; $$("span", ph).forEach(x => x.classList.toggle("on", x.dataset.p === p));
    });
  } else if (r.view === "lift") {
    side.append(plot("Tracking error", [["epos", RPC.pay], ["erot", RPC.rot, "5 4"]], 0, 29, "mm · deg", null), legend([[RPC.pay, "position (mm)"], [RPC.rot, "orientation (deg)", 1]]),
      plot("Fingers", FING, 18, 50, "mm", r.sig.bar_radius_mm), legend(LEG4.slice(0, 4)),
      plot("Height", [["rise_ref", RPC.grey, "4 4"], ["rise", RPC.pay], ["lift", RPC.mabel]], -95, 200, "mm", 0), legend([[RPC.grey, "reference", 1], [RPC.pay, "payload"], [RPC.mabel, "MABEL lift column"]]));
  } else if (r.view === "reward") {
    const terms = [["r_pose", "Gripper pose", 2], ["r_jaw", "Bar in jaw", 1], ["r_slip", "Slip", 1], ["r_pay", "Payload pose", 4.5]];
    const tb = h("div", "rpterms");
    const bars = terms.map(([k, l, mx]) => { const x = h("div", "rpterm" + (k === "r_pay" ? " gated" : ""), `<span>${l}</span><em><u></u></em><b></b>`); tb.append(x); return [k, mx, x]; });
    const tot = h("div", "rptot");
    side.append(tb, tot, plot("Reward from these terms", [["r_total", "#1D1D1F"]], -1, 8, "r", 0),
      h("div", "rpnote", "Recorded state only. Force terms (firm grasp, grip force, slack, bad contact) were not logged."));
    live.push(i => {
      bars.forEach(([k, mx, x]) => { const val = S[k][i]; $("u", x).style.width = Math.min(100, Math.abs(val) / mx * 100) + "%"; x.classList.toggle("neg", val < 0);
        $("b", x).textContent = (val >= 0 ? "+" : "−") + Math.abs(val).toFixed(2); x.classList.toggle("off", k === "r_pay" && !(S.eta[i] && S.phase[i] !== "grasp")); });
      tot.innerHTML = `<i>r</i> = ${S.r_total[i] >= 0 ? "+" : "−"}${Math.abs(S.r_total[i]).toFixed(2)} <span>${S.eta[i] ? S.phase[i] : "grasp"}</span>`;
    });
  }
  e._rp = { v, plots, live, dt: r.sig.dt, N, T };
  return e;
}
function startRp(e) {
  const { v, plots, live, dt, N, T } = e._rp; let raf = 0, alive = true;
  const f = () => { if (!alive) return; const t = Math.min(T, v.currentTime || 0), i = Math.min(N - 1, Math.round(t / dt)); plots.forEach(p => p(t)); live.forEach(l => l(i)); raf = requestAnimationFrame(f); };
  if (v.tagName === "VIDEO") { const go = () => { v.currentTime = 0; v.play().catch(() => { }); }; if (v.src) go(); else v.addEventListener("loadeddata", go, { once: true }); f(); }
  else { plots.forEach(p => p(T * 0.45)); live.forEach(l => l(Math.round(N * 0.45))); }
  e._stopRp = () => { alive = false; cancelAnimationFrame(raf); };
}

/* ---- bars that grow in, numbers that count up */
function barsEl(b, ctx) {
  const e = h("div", "bars"); e.dataset.k = "bars:" + (b.id || ""); e.dataset.a = "";
  const mx = b.max || Math.max(...b.rows.map(x => x.v));
  b.rows.forEach((x, i) => {
    const r = h("div", "brow" + (x.hi ? " hi" : ""), `<span class="bl">${md(x.l)}</span><span class="bt"><i></i></span><span class="bv">${esc(x.txt ?? String(x.v))}</span>`);
    $("i", r).style.setProperty("--w", (x.v / mx * 100) + "%"); $("i", r).style.animationDelay = (0.15 + i * 0.12) + "s";
    if (x.c) $("i", r).style.background = x.c;
    e.append(r);
  });
  if (b.note) e.append(h("div", "bnote", md(b.note)));
  return e;
}

/* ---- 3D turntables: one WebGL canvas over a grid of cells */
function m3El(it, ctx) {
  const e = h("div", "m3"); e.dataset.k = "m3:" + it.m3.map(x => x.k).join(","); e.dataset.a = "";
  const cells = h("div", "m3cells" + (it.big ? " big" : ""));
  const n = it.m3.length, c = it.c || Math.min(n, 6);
  cells.style.gridTemplateColumns = `repeat(${c},minmax(0,1fr))`;
  cells.style.gridTemplateRows = `repeat(${Math.ceil(n / c)},minmax(0,1fr))`;
  it.m3.forEach(x => { const d = h("div", "cell", x.l ? `<div class="cap">${md(x.l)}</div>` : ""); d.dataset.key = x.k; cells.append(d); });
  e.append(cells);
  if (!ctx.thumb) e._m3 = it;
  return e;
}

let THREE = null;
async function startM3(e) {
  if (!THREE) THREE = await import("./three.module.js");
  const T = THREE, canvas = document.createElement("canvas");
  e.append(canvas);
  const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  R.setPixelRatio(Math.min(2, devicePixelRatio)); R.outputColorSpace = T.SRGBColorSpace; R.setScissorTest(true);
  R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  const cells = $$(".cell", e), items = [];
  // a soft studio: warm room, big white softboxes above and to the sides -> reflections on every surface
  const env = (() => {
    const pm = new T.PMREMGenerator(R), es = new T.Scene();
    es.background = new T.Color(0xEFE7DA);
    const box = (w, h, x, y, z, ry, rx, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.rotation.set(rx, ry, 0); es.add(m); };
    box(6, 6, 0, 5, 0, 0, Math.PI / 2, 3.2);              // top
    box(4, 5, -5, 1.5, 1, Math.PI / 2, 0, 1.8);          // key side
    box(4, 5, 5, 1.5, -1, -Math.PI / 2, 0, 1.1);         // fill side
    box(6, 3, 0, 1.5, 6, Math.PI, 0, 1.4);               // front
    const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshBasicMaterial({ color: 0xD8CFC0 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; es.add(floor);
    const tex = pm.fromScene(es, 0.03).texture; pm.dispose(); return tex;
  })();
  const light = s => {
    s.add(new T.HemisphereLight(0xfffaf0, 0xd9cfbf, 0.55));
    const d1 = new T.DirectionalLight(0xfff6ea, 1.6); d1.position.set(2.5, 4, 3); s.add(d1);
    const d2 = new T.DirectionalLight(0xffe9d2, 0.45); d2.position.set(-3, 2, -2); s.add(d2);
  };
  const shadowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, "rgba(60,40,10,.32)"); gr.addColorStop(1, "rgba(60,40,10,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
  for (const cell of cells) {
    const scene = new T.Scene(); light(scene); scene.environment = env;
    const cam = new T.PerspectiveCamera(28, 1, 0.01, 100);
    const pivot = new T.Group(); scene.add(pivot);
    items.push({ cell, scene, cam, pivot, ready: false });
    Media.raw(cell.dataset.key + ".m3").then(buf => {
      const dv = new DataView(buf), hl = dv.getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl;
      const g = new T.Group();
      for (const gr of head.groups) {
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.BufferAttribute(new Float32Array(buf.slice(base + gr.v[0], base + gr.v[0] + gr.v[1])), 3));
        geo.setIndex(new T.BufferAttribute(new Uint32Array(buf.slice(base + gr.f[0], base + gr.f[0] + gr.f[1])), 1));
        geo.computeVertexNormals();
        const col = new T.Color().setRGB(...gr.c, T.SRGBColorSpace);
        g.add(new T.Mesh(geo, new T.MeshPhysicalMaterial({ color: col, roughness: gr.r ?? 0.5, metalness: gr.m ?? 0.05,
          clearcoat: gr.cc ?? 0.1, clearcoatRoughness: 0.35, envMapIntensity: 0.9, side: T.DoubleSide })));
      }
      g.rotation.x = -Math.PI / 2;                                   // z-up -> y-up
      const mn = head.min, mx = head.max, cx = (mn[0] + mx[0]) / 2, cy = (mn[1] + mx[1]) / 2;
      g.position.set(-cx, -mn[2], cy);
      pivot.add(g);
      const sz = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]), hgt = mx[2] - mn[2];
      const sh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.scale.setScalar(Math.max(mx[0] - mn[0], mx[1] - mn[1]) * 1.6); sh.position.y = 0.001; scene.add(sh);
      const it = items.find(i => i.cell === cell);
      it.fit = { sz, hgt, w: mx[0] - mn[0], d: mx[1] - mn[1] }; it.ready = true; it.t0 = performance.now() - Math.random() * 4000;
    }).catch(err => { cell.insertAdjacentHTML("beforeend", `<div class="spin">${esc(err.message)}</div>`); });
  }
  let raf = 0, alive = true;
  const speed = 2 * Math.PI / 14;                                       // one turn in 14 s
  function frame(now) {
    if (!alive) return;
    const r0 = e.getBoundingClientRect();
    const w = Math.max(1, Math.round(r0.width)), hh = Math.max(1, Math.round(r0.height));
    if (canvas.width !== Math.round(w * R.getPixelRatio()) || canvas.height !== Math.round(hh * R.getPixelRatio())) R.setSize(w, hh, false);
    R.setClearColor(0, 0); R.setScissor(0, 0, w, hh); R.setViewport(0, 0, w, hh); R.clear();
    for (const it of items) {
      if (!it.ready) continue;
      const c = it.cell.getBoundingClientRect();
      const x = c.left - r0.left, y = r0.bottom - c.bottom, cw = c.width, ch = c.height - 40;
      R.setViewport(x, y + 40, cw, ch); R.setScissor(x, y + 40, cw, ch);
      it.cam.aspect = cw / ch;
      // fit the bounding sphere into the narrower of the two fields of view
      const v = it.cam.fov * Math.PI / 180, hz = 2 * Math.atan(Math.tan(v / 2) * it.cam.aspect);
      const r = 0.5 * Math.hypot(it.fit.w, it.fit.d, it.fit.hgt), d = r / Math.sin(Math.min(v, hz) / 2) * 1.08;
      const el = 0.26;
      it.cam.position.set(0, it.fit.hgt * 0.5 + Math.sin(el) * d, Math.cos(el) * d);
      it.cam.lookAt(0, it.fit.hgt * 0.5, 0); it.cam.updateProjectionMatrix();
      it.pivot.rotation.y = (now - it.t0) / 1000 * speed;
      R.render(it.scene, it.cam);
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  e._stop = () => { env.dispose(); alive = false; cancelAnimationFrame(raf); R.dispose(); R.forceContextLoss?.(); canvas.remove(); };
}

/* ---- load media into a rendered slide */
function hydrate(root, active) {
  $$("[data-src]", root).forEach(el => {
    if (el._hyd) return; el._hyd = 1;
    const name = el.dataset.src;
    if (el.tagName === "VIDEO" && el.dataset.poster) Media.url(el.dataset.poster).then(u => { if (!el.src) el.poster = u; }).catch(() => { });
    Media.url(name).then(u => {
      el.src = u;
      if (el.tagName === "VIDEO") {
        if (el.dataset.rate) el.playbackRate = +el.dataset.rate;
        if (el.closest(".slide")?._active && !el.dataset.tl) el.play().catch(() => { });
      }
    }).catch(err => { el.closest(".box")?.insertAdjacentHTML("beforeend", `<div class="spin">${esc(err.message)}</div>`); });
  });
}

/* ================================================================ chrome: outline + page number */
const chrome = h("div", "chrome");
function updateChrome(i) {
  const w = wk(i), s = sl(i), k = FLAT[i].i;
  let o = $(".outline", chrome);
  if (!o || o.dataset.w !== w.id) {
    chrome.innerHTML = "";
    o = h("div", "outline"); o.dataset.w = w.id;
    const wkb = h("span", "wk", `${esc(w.label)}<svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
    wkb.onclick = ev => { ev.stopPropagation(); toggleWkMenu(wkb); };
    o.append(wkb);
    const pb = h("span", "pillbg"); o.append(pb);
    w.sections.forEach(name => { const b = h("span", "sec", esc(name)); b.dataset.s = name; b.onclick = ev => { ev.stopPropagation(); const wi = FLAT[POS].w, ww = DATA.weeks[wi];
      if (sl(POS).s === name) { toggleSecMenu(b, wi, name); return; }
      closeWkMenu(); const j = ww.slides.findIndex(x => x.s === name); if (j >= 0) go(weekStart(wi) + j); }; o.append(b); });
    o.append(h("span", "grow"), h("span", "dots"));
    const pn = h("button", "pageno"); pn.onclick = ev => { ev.stopPropagation(); toggleStrip(); };
    const home = h("button", "footl"); home.title = "Back to the first slide";
    home.onclick = ev => { ev.stopPropagation(); closeWkMenu(); closeDotPanel(true); go(weekStart(FLAT[POS].w)); };
    chrome.append(o, pn, home, h("div", "progress"));
  }
  const si = w.sections.indexOf(s.s);
  $$(".sec", o).forEach((b, j) => { b.classList.toggle("on", j === si); b.classList.toggle("done", j < si); });
  const on = $(".sec.on", o), pb = $(".pillbg", o);
  if (on) { pb.style.opacity = 1; pb.style.left = on.offsetLeft + "px"; pb.style.width = on.offsetWidth + "px"; } else pb.style.opacity = 0;
  const same = w.slides.map((x, j) => [x, j]).filter(([x]) => x.s === s.s);
  const dots = $(".dots", o), sig = w.id + "|" + s.s + "|" + same.length;
  if (dots.dataset.sig !== sig) {                       // a new section: new dots, faded in
    dots.dataset.sig = sig; dots.innerHTML = ""; dots.classList.remove("open");
    if (same.length > 1) same.forEach(([, j]) => { const d = h("i"); d.dataset.j = j; d.onclick = ev => { ev.stopPropagation(); closeDotPanel(true); go(weekStart(FLAT[POS].w) + j); }; dots.append(d); });
    if (!dots._wired) {                                  // hover (or tap) the dots: they open into this section's slides
      dots._wired = 1;
      dots.onmouseenter = () => { clearTimeout(dots._t); dots._t = setTimeout(() => openDotPanel(dots), 140); };
      dots.onmouseleave = () => { clearTimeout(dots._t); dots._t = setTimeout(() => closeDotPanel(), 260); };
      dots.onclick = ev => { ev.stopPropagation(); if ($(".dotpanel", dots)) closeDotPanel(true); else openDotPanel(dots); };
    }
    dots.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.22,.8,.2,1)" });
  }
  $$("i", dots).forEach(d => { const j = +d.dataset.j; d.classList.toggle("on", j === k); d.classList.toggle("seen", j < k); });
  $(".pageno", chrome).innerHTML = `<b>${k + 1}</b> / ${w.slides.length}`;
  $(".footl", chrome).textContent = w.title || "";
  $(".progress", chrome).style.width = ((k + 1) / w.slides.length * 100) + "%";
}

/* the date menu: every week, plus the very start */
function toggleWkMenu(anchor) {
  let m = $(".wkmenu", chrome);
  if (m) { closeWkMenu(); return; }
  m = h("div", "wkmenu");
  const cur = FLAT[POS].w, row = (lab, sub, fn, cls = "") => { const r = h("button", "wkrow " + cls, `<span>${lab}</span>${sub ? `<small>${sub}</small>` : ""}`); r.onclick = ev => { ev.stopPropagation(); closeWkMenu(); fn(); }; m.append(r); };
  const mi = DATA.weeks.findIndex(x => x.master), f0 = DATA.weeks.findIndex(x => !x.master);
  if (mi >= 0) row(`<b class="mst">Master deck</b>`, `${DATA.weeks[mi].slides.length} slides · the whole paper`, () => go(weekStart(mi)), mi === cur ? "cur" : "");
  row("Start of this week", "", () => go(weekStart(cur)));
  row("Very first slide", esc(DATA.weeks[f0].label), () => go(weekStart(f0)));
  m.append(h("div", "wksep"));
  [...DATA.weeks].map((x, k) => [x, k]).filter(([x]) => !x.master).reverse().forEach(([x, k]) =>
    row(esc(x.label), `${x.slides.length} slides · ${esc(x.sections.filter(t => !["Overview", "Next", "References"].includes(t)).slice(0, 3).join(" · "))}`, () => go(weekStart(k)), k === cur ? "cur" : ""));
  chrome.append(m);
  m.animate([{ opacity: 0, transform: "translateY(-6px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.32,1.25,.42,1)" });
  setTimeout(() => addEventListener("click", closeWkMenu, { once: true }), 0);
}
/* the filmstrip: every week, topic and slide in one horizontal scroll */
function toggleStrip(force) {
  const st = $("#strip"), on = force ?? !st.classList.contains("on");
  if (!on) { st.classList.remove("on"); return; }
  if (!st._built) {
    st._built = 1; st.innerHTML = "";
    const sc = h("div", "sc"); st.append(sc);
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting || e.target._done) return; e.target._done = 1;
      e.target.append(thumbFrame(+e.target.dataset.j));
    }), { root: sc, rootMargin: "0px 600px" });
    DATA.weeks.forEach((w, wi) => {
      const g = h("div", "wkg"); g.append(h("div", "wkl", esc(w.short || w.label)));
      const row = h("div", "wkr");
      let topic = null, tg = null;
      w.slides.forEach((x, k) => {
        if (x.s !== topic) { topic = x.s; tg = h("div", "tpg", `<div class="tpl">${esc(topic)}</div><div class="tps"></div>`); row.append(tg); }
        const j = weekStart(wi) + k, t = h("div", "sth"); t.dataset.j = j; t.title = plain(x.t);
        t.append(h("span", "n", String(k + 1)));
        t.onclick = ev => { ev.stopPropagation(); go(j); };
        $(".tps", tg).append(t); io.observe(t);
      });
      g.append(row); sc.append(g);
    });
    sc.addEventListener("wheel", e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { sc.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  }
  st.classList.add("on"); markStrip(true);
}
function markStrip(center) {
  const st = $("#strip"); if (!st || !st._built) return;
  $$(".sth", st).forEach(t => t.classList.toggle("cur", +t.dataset.j === POS));
  const c = $(".sth.cur", st);
  if (c && st.classList.contains("on")) c.scrollIntoView({ inline: "center", block: "nearest", behavior: center ? "instant" : "smooth" });
}
function thumbFrame(j) {
  const tw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--thw")) || 176;
  const c = h("div", "canvas"); c.style.width = W + "px"; c.style.height = H + "px"; c.style.transform = `scale(${tw / W})`;
  c.append(renderSlide(sl(j), { thumb: true })); hydrate(c); $$(".anim", c).forEach(startAnim); $$(".rp", c).forEach(startRp); $$(".bars", c).forEach(b => b.classList.add("go", "now")); return c;
}

/* the page dots, opened: a lean panel of this section's slides, grown out of the dot pill */
const DTW = 132;                                           // thumbnail width in the panel
function openDotPanel(dots) {
  if ($(".dotpanel", dots) || !dots.children.length) return;
  const wi = FLAT[POS].w, w = DATA.weeks[wi], s = sl(POS), b = weekStart(wi);
  const p = h("div", "dotpanel"); p.onclick = ev => ev.stopPropagation();
  const list = h("div", "dplist"); p.append(list);
  w.slides.forEach((x, j) => {
    if (x.s !== s.s) return;
    const r = h("button", "dprow" + (b + j === POS ? " cur" : ""));
    const th = h("div", "dpth"); th.style.height = (DTW * H / W) + "px";
    r.append(th, h("div", "dptx", `<span>${esc(plain(x.t))}</span><small>${j + 1}</small>`));
    r.onclick = ev => { ev.stopPropagation(); closeDotPanel(true); go(b + j); };
    list.append(r);
    requestAnimationFrame(() => { const c = thumbFrame(b + j); c.style.transform = `scale(${DTW / W})`; th.append(c); });
  });
  dots.append(p);
  const pw = p.offsetWidth, ph = p.offsetHeight, dw = dots.offsetWidth, dh = dots.offsetHeight;
  // morph: the panel starts as exactly the dot pill, then opens down and left
  p.animate([{ clipPath: `inset(0 0 ${ph - dh}px ${pw - dw}px round ${dh / 2}px)`, opacity: .6 },
             { clipPath: `inset(0 0 0 0 round 20px)`, opacity: 1 }], { duration: 380, easing: "cubic-bezier(.32,.9,.3,1)" });
  list.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 300, delay: 90, easing: "ease-out", fill: "backwards" });
  const cur = $(".dprow.cur", list); if (cur) list.scrollTop = Math.max(0, cur.offsetTop - list.clientHeight / 2 + cur.offsetHeight / 2);
  dots.classList.add("open");
}
function closeDotPanel(now) {
  const p = $(".outline .dots .dotpanel"); if (!p) return;
  const dots = p.parentElement; dots.classList.remove("open");
  if (now) { p.remove(); return; }
  const pw = p.offsetWidth, ph = p.offsetHeight, dw = dots.offsetWidth, dh = 38;
  p.animate([{ clipPath: `inset(0 0 0 0 round 20px)`, opacity: 1 }, { clipPath: `inset(0 0 ${ph - dh}px ${pw - dw}px round ${dh / 2}px)`, opacity: 0 }],
    { duration: 220, easing: "cubic-bezier(.4,0,.6,1)" }).onfinish = () => p.remove();
}

/* the current topic's chevron: its slides */
function toggleSecMenu(anchor, wi, name) {
  if ($(".wkmenu", chrome)) { closeWkMenu(); return; }
  const m = h("div", "wkmenu secmenu"), w = DATA.weeks[wi];
  m.style.left = Math.max(40, anchor.offsetLeft + 72 - 20) + "px";
  w.slides.forEach((x, j) => {
    if (x.s !== name) return;
    const r = h("button", "wkrow" + (weekStart(wi) + j === POS ? " cur" : ""), `<span>${esc(plain(x.t))}</span><small>Slide ${j + 1}</small>`);
    r.onclick = ev => { ev.stopPropagation(); closeWkMenu(); go(weekStart(wi) + j); };
    m.append(r);
  });
  chrome.append(m);
  m.animate([{ opacity: 0, transform: "translateY(-6px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.32,1.25,.42,1)" });
  setTimeout(() => addEventListener("click", closeWkMenu, { once: true }), 0);
}
function closeWkMenu() { const m = $(".wkmenu", chrome); if (!m) return; m.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(-4px) scale(.98)" }], { duration: 180, easing: "ease-in" }).onfinish = () => m.remove(); }

/* ================================================================ navigation with morph */
let canvas, curEl = null, busy = null;
function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.transform = `translate(${(innerWidth - W * s) / 2}px,${(innerHeight - H * s) / 2}px) scale(${s})`;
  canvas._s = s;
}
function rects(root) {
  const cr = canvas.getBoundingClientRect(), s = canvas._s, out = new Map();
  $$("[data-k]", root).forEach(el => {
    if (out.has(el.dataset.k)) return;
    const r = el.getBoundingClientRect();
    out.set(el.dataset.k, { el, x: (r.left - cr.left) / s, y: (r.top - cr.top) / s, w: r.width / s, h: r.height / s });
  });
  return out;
}
const TEXTK = k => k === "t" || k === "sub" || k === "take" || k === "big" || k === "bigs" || k.startsWith("st:");

function leave(el) {
  el._active = false;
  el._ctl?.stop?.();
  $$(".anim", el).forEach(a => a._stop && a._stop());
  $$(".rp", el).forEach(a => a._stopRp && a._stopRp());
  $$("video", el).forEach(v => v.pause());
  $$(".m3", el).forEach(m => m._stop && m._stop());
}
function enter(el) {
  el._active = true;
  hydrate(el, true);
  $$("video", el).forEach(v => { if (v.src && !v.dataset.tl) { v.currentTime = 0; v.play().catch(() => { }); } });
  $$(".m3", el).forEach(m => m._m3 && startM3(m));
  $$(".dia", el).forEach(d => { d._layout(); setTimeout(d._layout, 700); });
  $$(".anim", el).forEach(startAnim);
  $$(".zg", el).forEach(startZg);
  $$(".rp", el).forEach(startRp);
  $$(".bars", el).forEach(b => { b.classList.remove("go"); void b.offsetWidth; b.classList.add("go"); });
  el._ctl = null;
  const t = $$(".media", el).find(m => m._tl);
  if (t) el._ctl = timeline(t._tl);
  const g = $(".ag", el);
  if (g && g._ag) { el._ctl = agCtl(g._ag); g._agc = el._ctl; }
  const an = $(".anat", el);
  if (an && an._anat) el._ctl = anatCtl(an);
}

function timeline({ t, v, co, bar, tlb }) {
  let k = 0, waiting = false, dur = 0;
  const marks = t.marks;
  const show = m => {
    co.innerHTML = `<span class="pill ${m.s}">${esc({ s2: "System 2", s1: "System 1", s0: "System 0" }[m.s] || m.s)}</span><span>${md(m.x)}</span>`;
    co.classList.add("on"); $$(".pill", bar).forEach(p => p.classList.toggle("on", p.dataset.s === m.s));
  };
  const drawMarks = () => { if (!v.duration) return; dur = v.duration; $$("i", tlb).forEach(x => x.remove()); marks.forEach(m => { const i = h("i"); i.style.left = (m.t / dur * 100) + "%"; tlb.append(i); }); };
  v.addEventListener("loadedmetadata", drawMarks); drawMarks();
  v.addEventListener("timeupdate", () => {
    if (dur) $("u", tlb).style.width = (v.currentTime / dur * 100) + "%";
    if (k < marks.length && v.currentTime >= marks[k].t) { v.pause(); v.currentTime = marks[k].t; show(marks[k]); waiting = true; k++; }
  });
  v.addEventListener("ended", () => { co.classList.remove("on"); $$(".pill", bar).forEach(p => p.classList.add("on")); });
  const start = () => { v.currentTime = 0; v.play().catch(() => { }); };
  if (v.src) start(); else v.addEventListener("loadeddata", start, { once: true });
  return {
    next() {                                    // consume a "next" while the video still has stops ahead
      if (waiting) { waiting = false; co.classList.remove("on"); v.play().catch(() => { }); return true; }
      if (!v.ended && !v.paused && k < marks.length) { v.currentTime = Math.max(v.currentTime, marks[k].t - 0.05); return true; }
      return false;
    },
    prev() {                                    // back to the previous stop; from the first, back to the start; at the start, leave
      const at = waiting ? k - 1 : k;            // the stop we are at (or just passed)
      const to = waiting ? at - 1 : at - 1;
      if (to >= 0) { v.pause(); v.currentTime = marks[to].t; show(marks[to]); waiting = true; k = to + 1; return true; }
      if (v.currentTime > 0.3 || waiting) { waiting = false; k = 0; co.classList.remove("on"); v.currentTime = 0; v.play().catch(() => { }); return true; }
      return false;
    }
  };
}

/* ---------------------------------------------------------------- table <-> detail zoom */
function weekIdx(pred) { const w = FLAT[POS].w, b = weekStart(w); const k = DATA.weeks[w].slides.findIndex(pred); return k < 0 ? -1 : b + k; }
function goTable(zid) { const j = weekIdx(x => x.zid === zid); if (j >= 0) go(j); }
function goRow(zid, row) { const j = weekIdx(x => x.zoom && x.zoom.t === zid && x.zoom.row === row); if (j >= 0) go(j); }
function skipDetails(zid) {
  const w = DATA.weeks[FLAT[POS].w]; let last = -1;
  w.slides.forEach((x, k) => { if ((x.zoom && x.zoom.t === zid) || x.zid === zid) last = k; });
  if (last >= 0) go(weekStart(FLAT[POS].w) + Math.min(last + 1, w.slides.length - 1));
}
function rectIn(el) { const cr = canvas.getBoundingClientRect(), r = el.getBoundingClientRect(), s = canvas._s;
  return { x: (r.left - cr.left) / s, y: (r.top - cr.top) / s, w: r.width / s, h: r.height / s }; }
const ZE = "cubic-bezier(.65,0,.25,1)", ZK = 3.2;   // zoom factor cap: a real zoom, never a dive into pixels
// zoom from the row's name cell, not the whole row: a full-width row gives a zoom factor near 1, i.e. a plain cross-fade
function zr(row) { return rectIn($("td", row) || row); }
function zoomIn(from, r, to, dur = 760) {            // `from` dives into rect r; `to` grows out of it
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, k = Math.min(ZK, Math.min(W / r.w, H / r.h) * .9), s0 = 1 / k;
  from.style.transformOrigin = to.style.transformOrigin = "0 0";
  // the table stays solid while the camera flies into the row; the detail only takes over in the second half
  from.animate([{ transform: "none", opacity: 1 }, { offset: .65, opacity: 1 }, { transform: `translate(${W / 2 - cx * k}px,${H / 2 - cy * k}px) scale(${k})`, opacity: 0 }], { duration: dur, easing: ZE, fill: "forwards" });
  return to.animate([{ transform: `translate(${cx - W * s0 / 2}px,${cy - H * s0 / 2}px) scale(${s0})`, opacity: 0 }, { offset: .5, opacity: 0 }, { offset: .82, opacity: 1 }, { transform: "none", opacity: 1 }], { duration: dur, easing: ZE }).finished;
}
function zoomOut(from, r, to, dur = 760) {           // `from` shrinks back into rect r of `to`
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, k = Math.min(ZK, Math.min(W / r.w, H / r.h) * .9), s0 = 1 / k;
  from.style.transformOrigin = to.style.transformOrigin = "0 0";
  // the detail stays solid as it shrinks into its cell; the table takes over in the middle, never both half-faded for long
  from.animate([{ transform: "none", opacity: 1 }, { offset: .4, opacity: 1 }, { offset: .7, opacity: 0 }, { transform: `translate(${cx - W * s0 / 2}px,${cy - H * s0 / 2}px) scale(${s0})`, opacity: 0 }], { duration: dur, easing: ZE, fill: "forwards" });
  return to.animate([{ transform: `translate(${W / 2 - cx * k}px,${H / 2 - cy * k}px) scale(${k})`, opacity: 0 }, { offset: .35, opacity: 0 }, { offset: .65, opacity: 1 }, { transform: "none", opacity: 1 }], { duration: dur, easing: ZE }).finished;
}
function rowEl(root, name) { return $$("tr[data-row]", root).find(t => t.dataset.row === name); }
function flash(row) { if (row) row.animate([{ background: "rgba(242,107,29,.18)" }, { background: "transparent" }], { duration: 900, easing: "ease-out" }); }
// spotlight: the chosen row lights up, the rest of the table steps back; resolves after the hold
const SPOT_HOLD = 1000, ZIN = 1700, ZOUT = 1000;
function spot(row, hold = SPOT_HOLD) {
  if (!row) return Promise.resolve();
  const tb = row.closest(".tb"); tb.classList.add("spot"); row.classList.add("lit");
  return new Promise(r => setTimeout(r, hold));
}
function unspot(root) { $$(".tb.spot", root).forEach(t => t.classList.remove("spot")); $$("tr.lit", root).forEach(t => t.classList.remove("lit")); }
/* returns true when it handled the transition */
function zoomTransition(old, ps, el, s) {
  if (!old || !ps) return false;
  const tok = ZTOK, live = () => tok === ZTOK && el.isConnected;   // a newer press cancels the rest of this chain
  const tableOf = x => x.zid, detail = x => x.zoom;
  // table -> detail: light the row, hold so it reads, then dive into it slowly
  if (tableOf(ps) && detail(s) && s.zoom.t === ps.zid) {
    const r = rowEl(old, s.zoom.row); if (!r) return false;
    el.style.opacity = 0;
    spot(r).then(() => { if (live()) { el.style.opacity = ""; zoomIn(old, zr(r), el, ZIN); } });
    transUntil = performance.now() + SPOT_HOLD + ZIN;
    return true;
  }
  // detail -> its table: pull back out, then light the row we came from
  if (detail(ps) && tableOf(s) && ps.zoom.t === s.zid) {
    const r = rowEl(el, ps.zoom.row); if (!r) return false;
    zoomOut(old, zr(r), el, ZOUT).then(() => { if (!live()) return; r.classList.add("lit"); r.closest(".tb").classList.add("spot"); setTimeout(() => unspot(el), 1100); });
    transUntil = performance.now() + ZOUT;
    return true;
  }
  // detail -> detail of the same table: out to the table, light the next row, then into it
  if (detail(ps) && detail(s) && ps.zoom.t === s.zoom.t) {
    const tj = weekIdx(x => x.zid === s.zoom.t); if (tj < 0) return false;
    const ghost = renderSlide(sl(tj), { thumb: true }); ghost.style.pointerEvents = "none"; canvas.insertBefore(ghost, el);
    const a = rowEl(ghost, ps.zoom.row), b = rowEl(ghost, s.zoom.row); if (!a || !b) { ghost.remove(); return false; }
    el.style.opacity = 0;
    ghost.classList.add("zghost");
    zoomOut(old, zr(a), ghost, ZOUT).then(() => live() && spot(b, 750))
      .then(() => { if (!live()) return; el.style.opacity = ""; return zoomIn(ghost, zr(b), el, ZIN); }).then(() => ghost.remove());
    transUntil = performance.now() + ZOUT + 750 + ZIN;
    return true;
  }
  return false;
}

// pace: a press while a transition is still playing (or right after the last one) means "get me there":
// cut whatever is running and show the target at once; a calm press gets the full, slow animation
let ZTOK = 0, transUntil = 0, lastGo = 0;
const RUSH_GAP = 700;
function cutTransitions(keep) {
  clearTimeout(busy);
  $$(".slide", canvas).forEach(x => { if (x !== keep) { x.getAnimations({ subtree: true }).forEach(a => a.cancel()); x.remove(); } });
  $$(".mov", canvas).forEach(x => x.remove());
}
function go(i, opt = {}) {
  i = Math.max(0, Math.min(FLAT.length - 1, i));
  if (curEl && i === POS && !opt.force) return;
  const now = performance.now(), rush = !!curEl && (now < transUntil || now - lastGo < RUSH_GAP);
  lastGo = now; ZTOK++;
  const dir = i >= POS ? 1 : -1;
  const old = curEl, oldR = old ? rects(old) : new Map(), oldS = old ? sl(POS) : null;
  POS = i;
  const s = sl(i), el = renderSlide(s, { thumb: false });
  canvas.insertBefore(el, chrome);
  updateChrome(i);
  canvas.classList.toggle("hasrefs", !!(s.refs && s.refs.length));
  document.body.classList.toggle("hasrefs", !!(s.refs && s.refs.length));
  location.replace("#/" + wk(i).id + "/" + (FLAT[i].i + 1));
  $("#notes").innerHTML = s.notes ? md(s.notes).replace(/\n/g, "<br>") : "<span style='opacity:.5'>No notes.</span>";
  curEl = el;
  if (old && rush) {
    leave(old);
    cutTransitions(el);
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
    transUntil = now + 160;
  } else if (old && zoomTransition(old, oldS, el, s)) {
    leave(old);
    clearTimeout(busy);
    busy = setTimeout(() => { $$(".slide", canvas).forEach(x => { if (x !== curEl) x.remove(); }); }, 3600);
  } else if (old) {
    leave(old);
    transUntil = now + 640;
    const newR = rects(el), ov = h("div", "mov"); ov.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:4";
    canvas.append(ov);
    const matched = new Set(), dur = 640, ease = "cubic-bezier(.22,.8,.2,1)";
    for (const [k, n] of newR) {
      const o = oldR.get(k); if (!o) continue;
      matched.add(n.el);
      o.el.style.visibility = "hidden";
      const dx = o.x - n.x, dy = o.y - n.y;
      if (TEXTK(k) && o.el.innerHTML !== n.el.innerHTML) {
        const c = o.el.cloneNode(true); c.style.cssText += `;position:absolute;left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px;margin:0;visibility:visible;right:auto;bottom:auto`;
        ov.append(c);
        c.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${-dx}px,${-dy}px)`, opacity: 0 }], { duration: dur * .7, easing: ease, fill: "forwards" });
        n.el.animate([{ transform: `translate(${dx}px,${dy}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: dur, easing: ease });
      } else {
        const sx = o.w / (n.w || 1), sy = o.h / (n.h || 1);
        n.el.style.transformOrigin = "0 0";
        n.el.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transform: "none" }], { duration: dur, easing: ease });
      }
    }
    // everything new that did not morph rises in, in reading order
    let q = 0;
    $$("[data-a]", el).forEach(x => {
      if (matched.has(x) || [...matched].some(m => m.contains(x))) return;
      if (x.parentElement.closest("[data-a]") && !matched.has(x.parentElement.closest("[data-a]"))) {
        if (!x.matches("li,.stat,tr")) return;            // children ride with their card, except list items / stats / rows
      }
      x.animate([{ opacity: 0, transform: `translateY(${18 * dir}px)` }, { opacity: 1, transform: "none" }],
        { duration: 520, delay: 90 + Math.min(q++, 14) * 55, easing: ease, fill: "backwards" });
    });
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" });
    clearTimeout(busy);
    busy = setTimeout(() => { $$(".slide", canvas).forEach(x => { if (x !== curEl) x.remove(); }); ov.remove(); }, dur + 60);
  } else {
    $$("[data-a]", el).forEach((x, q) => x.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: 80 + Math.min(q, 14) * 55, easing: "cubic-bezier(.22,.8,.2,1)", fill: "backwards" }));
  }
  enter(el);
  if (dir < 0 && el._ctl && el._ctl.end) el._ctl.end();   // entered backwards: open at the last step, so ← walks back through it
  // fetch the next slides' media ahead of time
  [1, 2].forEach(d => { const j = i + d; if (j < FLAT.length) prefetch(sl(j)); });
  if ($("#menu").classList.contains("on")) markMenu();
  markStrip(false);
}
function prefetch(s) {
  const walk = x => { if (!x || typeof x !== "object") return; if (Array.isArray(x)) return x.forEach(walk);
    for (const k of ["v", "i"]) if (typeof x[k] === "string" && /\.(mp4|jpg|png|webp|gif)$/.test(x[k])) Media.url(x[k]).catch(() => { });
    if (x.tl) Media.url(x.tl.v).catch(() => { });
    Object.values(x).forEach(v => typeof v === "object" && walk(v)); };
  walk(s.cards || s.rows);
}
const next = () => { if (curEl?._ctl && curEl._ctl.next()) return; go(POS + 1); };
const prev = () => { if (curEl?._ctl?.prev && curEl._ctl.prev()) return; go(POS - 1); };   // ← undoes a step first, then leaves the slide

/* ================================================================ overlays */
function thumb(i) {
  const s = sl(i), fr = h("div", "frame"), c = h("div", "canvas"); c.style.width = W + "px"; c.style.height = H + "px";
  c.append(renderSlide(s, { thumb: true }));
  fr.append(c);
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { hydrate(c); io.disconnect(); } }));
  io.observe(fr);
  requestAnimationFrame(() => { c.style.transform = `scale(${fr.clientWidth / W})`; });
  return fr;
}
let menuWeek = null;
function openMenu(wi = FLAT[POS].w) {
  menuWeek = wi;
  const ov = $("#menu"), w = DATA.weeks[wi];
  ov.innerHTML = "";
  const box = h("div", "ovin"), hd = h("div", "ovh");
  hd.append(h("h2", "", esc(w.label)), h("span", "grow"));
  const tabs = h("div", "tabs");
  DATA.weeks.forEach((x, k) => { const b = h("button", k === wi ? "on" : "", esc(x.short || x.label)); b.onclick = () => openMenu(k); tabs.append(b); });
  const x = h("button", "x", "×"); x.onclick = closeAll;
  hd.append(tabs, x); box.append(hd);
  const g = h("div", "thumbs"); let lastS = null;
  w.slides.forEach((s, k) => {
    if (s.s !== lastS) { g.append(h("div", "secrow", esc(s.s || ""))); lastS = s.s; }
    const j = weekStart(wi) + k, t = h("div", "th"); t.dataset.j = j;
    t.append(thumb(j), h("div", "lab", `<b>${k + 1}</b><span>${esc(plain(s.t))}</span>`));
    t.onclick = () => { closeAll(); go(j); };
    g.append(t);
  });
  box.append(g); ov.append(box); ov.classList.add("on");
  markMenu();
  $(".th.cur", ov)?.scrollIntoView({ block: "center" });
}
function markMenu() { $$("#menu .th").forEach(t => t.classList.toggle("cur", +t.dataset.j === POS)); }
const plain = s => String(s || "").replace(/\*\*|_/g, "");

function openWeeks() {
  const ov = $("#weeks"); ov.innerHTML = "";
  const box = h("div", "ovin"), hd = h("div", "ovh");
  const x = h("button", "x", "×"); x.onclick = closeAll;
  hd.append(h("h2", "", "Weeks"), h("span", "grow"), x); box.append(hd);
  const g = h("div", "weeks");
  const ord = [...DATA.weeks].map((w, k) => [w, k]); ord.sort((a, b) => (b[0].master ? 1 : 0) - (a[0].master ? 1 : 0) || b[1] - a[1]);
  ord.forEach(([w, k]) => {
    const c = h("div", "wkc" + (FLAT[POS].w === k ? " cur" : "") + (w.master ? " mst" : ""));
    c.append(h("div", "d", esc(w.label)), h("div", "n", `${w.slides.length} slides · ${esc(w.title || "")}`));
    const ch = h("div", "chips"); w.sections.forEach(s => ch.append(h("span", "pill", esc(s)))); c.append(ch);
    c.append(h("div", "", "")); const tf = h("div", ""); tf.style.marginTop = "14px"; tf.append(thumb(weekStart(k))); c.append(tf);
    c.onclick = () => { closeAll(); go(weekStart(k)); };
    g.append(c);
  });
  box.append(g); ov.append(box); ov.classList.add("on");
}

/* progress: every project (section) across the weeks */
function openTrack() {
  const ov = $("#track"); ov.innerHTML = "";
  const box = h("div", "ovin"), hd = h("div", "ovh");
  const x = h("button", "x", "×"); x.onclick = closeAll;
  hd.append(h("h2", "", "Progress"), h("span", "grow"), x); box.append(hd);
  const skip = new Set(["Overview", "Today", "Next", "Status", "References", "Intro"]);
  const projects = [];
  const WK = DATA.weeks.map((w, wi) => [w, wi]).filter(([w]) => !w.master);
  WK.forEach(([w]) => w.slides.forEach(s => { const p = s.p || s.s; if (p && !skip.has(p) && !projects.includes(p)) projects.push(p); }));
  const g = h("div", "tl"); g.style.gridTemplateColumns = `160px repeat(${WK.length},minmax(170px,1fr))`;
  g.append(h("div", ""));
  WK.forEach(([w]) => g.append(h("div", "ch", esc(w.short || w.label))));
  projects.forEach(p => {
    g.append(h("div", "rh", esc(p)));
    WK.forEach(([w, wi]) => {
      const items = w.slides.map((s, k) => [s, k]).filter(([s]) => (s.p || s.s) === p && s.k !== "section");
      const c = h("div", "cell" + (items.length ? "" : " empty"));
      items.forEach(([s, k]) => { const a = h("a", "", esc(plain(s.t))); a.onclick = () => { closeAll(); go(weekStart(wi) + k); }; c.append(a); });
      g.append(c);
    });
  });
  box.append(g); ov.append(box); ov.classList.add("on");
}
function openHelp() {
  const ov = $("#help"); ov.innerHTML = "";
  const box = h("div", "ovin"), hd = h("div", "ovh"), x = h("button", "x", "×"); x.onclick = closeAll;
  hd.append(h("h2", "", "Keys"), h("span", "grow"), x); box.append(hd);
  const g = h("div", "help");
  [["Next", "→ ↓ Space Enter"], ["Back", "← ↑ ⇧Space"], ["Very first slide", "Home"], ["Very last slide", "End"],
   ["Start of this week", "⇧Home"], ["End of this week", "⇧End"], ["Previous / next week", "[ ]"], ["Slide n of this week", "n Enter"],
   ["Filmstrip of everything", "S"], ["Slides of a week", "M"], ["All weeks", "W"], ["Progress by project", "T"], ["Speaker notes", "N"],
   ["Full screen", "F"], ["Close", "Esc"], ["Lock", "L"], ["This list", "?"]]
    .forEach(([a, b]) => g.append(h("div", "", `<span>${a}</span><span>${b.split(" ").map(k => `<kbd>${k}</kbd>`).join("")}</span>`)));
  box.append(g); ov.append(box); ov.classList.add("on");
}
function closeAll() { $$(".ov").forEach(o => { o.classList.remove("on"); o.innerHTML = ""; }); }
const anyOpen = () => $$(".ov").some(o => o.classList.contains("on"));

/* ================================================================ input */
let typed = "", typedT = 0;
function key(e) {
  if ($("#gate:not(.off)")) return;
  const k = e.key;
  if (k === "Escape") { closeWkMenu(); toggleStrip(false); closeAll(); typed = ""; $("#jump").style.display = "none"; return; }
  if (/^\d$/.test(k)) { typed += k; clearTimeout(typedT); typedT = setTimeout(() => { typed = ""; $("#jump").style.display = "none"; }, 2000); $("#jump").textContent = "Slide " + typed; $("#jump").style.display = "block"; return; }
  if (k === "Enter" && typed) { const n = +typed; typed = ""; $("#jump").style.display = "none"; const w = FLAT[POS].w; go(Math.min(weekEnd(w), weekStart(w) + n - 1)); e.preventDefault(); return; }
  const lower = k.toLowerCase();
  if (lower === "m" || lower === "g") { anyOpen() ? closeAll() : openMenu(); return; }
  if (lower === "w") { const on = $("#weeks").classList.contains("on"); closeAll(); if (!on) openWeeks(); return; }
  if (lower === "t") { const on = $("#track").classList.contains("on"); closeAll(); if (!on) openTrack(); return; }
  if (k === "?" || k === "/") { const on = $("#help").classList.contains("on"); closeAll(); if (!on) openHelp(); return; }
  if (lower === "s") { toggleStrip(); return; }
  if (lower === "n") { $("#notes").classList.toggle("on"); return; }
  if (lower === "f") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); return; }
  if (lower === "l") { Crypto.lock(); location.reload(); return; }
  if (anyOpen()) return;
  const w = FLAT[POS].w;
  if (k === "Home") { go(e.shiftKey ? weekStart(w) : 0); e.preventDefault(); return; }
  if (k === "End") { go(e.shiftKey ? weekEnd(w) : FLAT.length - 1); e.preventDefault(); return; }
  if (k === "[") { go(weekStart(Math.max(0, w - 1))); return; }
  if (k === "]") { go(weekStart(Math.min(DATA.weeks.length - 1, w + 1))); return; }
  if (k === " " && e.shiftKey) { prev(); e.preventDefault(); return; }
  if (["ArrowRight", "ArrowDown", " ", "Enter", "PageDown"].includes(k)) { next(); e.preventDefault(); return; }
  if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) { prev(); e.preventDefault(); return; }
}

/* ================================================================ boot */
async function boot() {
  canvas = $(".canvas"); canvas.append(chrome);
  addEventListener("resize", () => { fit(); if (curEl) $$(".dia", curEl).forEach(d => d._layout()); updateChrome(POS); });
  fit();
  DATA = JSON.parse(new TextDecoder().decode(await Crypto.bytes("index.json")));
  DATA.weeks.forEach((w, wi) => w.slides.forEach((s, i) => FLAT.push({ w: wi, i })));
  let start = weekStart(DATA.weeks.length - 1);
  const m = /^#\/([\w-]+)\/(\d+)/.exec(location.hash);
  if (m) { const wi = DATA.weeks.findIndex(w => w.id === m[1]); if (wi >= 0) start = Math.min(weekEnd(wi), weekStart(wi) + (+m[2]) - 1); }
  go(start, { force: true });
  addEventListener("keydown", key);
  canvas.addEventListener("click", e => {
    const tr = e.target.closest("tr[data-row]"), cur = sl(POS);
    if (tr && cur.zid) { const j = weekIdx(x => x.zoom && x.zoom.t === cur.zid && x.zoom.row === tr.dataset.row); if (j >= 0) { go(j); return; } }
    if (e.target.closest("a,button,.outline,.refs,.wkmenu,.rpph,.rpplot")) return;
    if ($("#strip").classList.contains("on")) { toggleStrip(false); return; } if (e.shiftKey) prev(); else next(); });
  // swipe = next / previous, but never while scrolling the filmstrip, a menu or an overlay: only a tap there acts
  let tx = null, ty = null;
  addEventListener("touchstart", e => {
    const t = e.target;
    tx = t.closest && t.closest("#strip,.wkmenu,.ov.on,#notes,#gate,.tl .cell") ? null : e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  addEventListener("touchend", e => { if (tx == null) return; const d = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null;
    if ($("#strip").classList.contains("on")) return;
    if (Math.abs(d) > 50 && Math.abs(d) > 1.5 * Math.abs(dy)) d < 0 ? next() : prev(); });
  setTimeout(() => { $("#hint").style.opacity = 0; }, 4000);
}

(async () => {
  if (!crypto.subtle) { $("#gate .err").textContent = "Open this page over https."; return; }
  if (await Crypto.init()) { $("#gate").classList.add("off"); boot(); return; }
  $("#gate input").focus();
  $("#gate form").onsubmit = async e => {
    e.preventDefault();
    $("#gate .err").textContent = "";
    if (await Crypto.unlock($("#gate input").value)) { $("#gate").classList.add("off"); boot(); }
    else { $("#gate .err").textContent = "Not that one."; $("#gate input").select(); }
  };
})();
