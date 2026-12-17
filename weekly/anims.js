/* Live diagrams for the slides: each ANIM[name](host, opts) draws into `host` and returns { stop }.
   Everything is SVG in a fixed viewBox, driven by one requestAnimationFrame loop per slide.
   Colours are the paper's (figstyle.py / make_agent_figures.py): System 2 blue, System 1 amber, System 0 green,
   person red, MABEL orange, MILO teal, payload lavender. Numbers come from the paper's tables; an illustrative
   episode says so on the slide. */
(() => {
  const C = {
    p2: "#3776A7", f2: "#BFD8EE", p1: "#BE6E21", f1: "#F3D5A6", p0: "#2F8F5B", f0: "#B9E0C6", pp: "#B4433A", fp: "#F2C4BE",
    mabel: "#FF9500", milo: "#0ABAB5", obj: "#B39DDB", objL: "#EFE9F5", ink: "#1D1D1F", grey: "#86868B", faint: "#C9C3B9",
    line: "#E7E1D7", card: "#FFFFFF", bg: "#FBF8F3", accent: "#F26B1D"
  };
  const NS = "http://www.w3.org/2000/svg";
  const S = (tag, a = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (parent) parent.append(e); return e; };
  const T = (parent, x, y, txt, a = {}) => { const e = S("text", { x, y, "font-family": "-apple-system,'SF Pro Text',system-ui,sans-serif", "font-size": 18, fill: C.ink, ...a }, parent); e.textContent = txt; return e; };
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, u) => a + (b - a) * u;
  const ease = u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  const seg = (t, a, b) => ease(clamp((t - a) / (b - a)));
  const kern = (e, s) => Math.exp(-(e * e) / (s * s));
  function root(host, w, h) {
    const svg = S("svg", { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: "xMidYMid meet", class: "anim-svg" });
    host.append(svg); return svg;
  }
  function run(fn) {                       // fn(t seconds) each frame; returns stop()
    let raf = 0, t0 = performance.now(), alive = true;
    const f = now => { if (!alive) return; fn((now - t0) / 1000); raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }
  const ANIM = {};

  /* ---------------------------------------------------------------- three rates: who runs how often */
  ANIM.rates = (host) => {
    const W = 1456, H = 560, svg = root(host, W, H);
    const rows = [
      { k: "System 2", sub: "Agent · understands words", rate: "seconds", c: C.p2, f: C.f2, per: 2.8 },
      { k: "System 1", sub: "Planner · geometry", rate: "10 Hz", c: C.p1, f: C.f1, per: 0.1 },
      { k: "System 0", sub: "Policy · whole body", rate: "50 Hz", c: C.p0, f: C.f0, per: 0.02 }];
    const X0 = 360, X1 = 1400, span = 6;   // seconds across the track
    const tracks = rows.map((r, i) => {
      const y = 70 + i * 170, g = S("g", {}, svg);
      T(g, 0, y + 8, r.k, { "font-size": 30, "font-weight": 700, fill: r.c });
      T(g, 0, y + 40, r.sub, { "font-size": 18, fill: C.grey });
      T(g, 0, y + 70, r.rate, { "font-size": 22, "font-weight": 600, fill: C.ink });
      S("line", { x1: X0, x2: X1, y1: y + 20, y2: y + 20, stroke: C.line, "stroke-width": 2 }, g);
      const ticks = S("g", {}, g);
      return { r, y, ticks };
    });
    const ph = S("line", { y1: 30, y2: 540, stroke: C.ink, "stroke-width": 2 }, svg);
    const stop = run(t => {
      const tt = t % (span + 1.2), x = X0 + (X1 - X0) * clamp(tt / span);
      ph.setAttribute("x1", x); ph.setAttribute("x2", x);
      tracks.forEach(({ r, y, ticks }) => {
        ticks.innerHTML = "";
        const n = Math.floor(clamp(tt / span) * span / r.per + 1e-6);
        const maxDraw = r.per < 0.05 ? 1 : 0;
        if (maxDraw) {   // 50 Hz: a solid ribbon of ticks
          S("rect", { x: X0, y: y + 8, width: x - X0, height: 24, rx: 6, fill: r.f }, ticks);
          for (let k = 0; k <= n; k += 1) { const xx = X0 + k * r.per / span * (X1 - X0); if (xx > x) break; if (k % 2) continue;
            S("line", { x1: xx, x2: xx, y1: y + 10, y2: y + 30, stroke: r.c, "stroke-width": 1, opacity: .55 }, ticks); }
        } else for (let k = 0; k <= n; k++) {
          const xx = X0 + k * r.per / span * (X1 - X0); if (xx > x + 0.5) break;
          if (r.per > 1) { S("rect", { x: xx, y: y + 2, width: 130, height: 36, rx: 9, fill: r.f, stroke: r.c, "stroke-width": 1.5 }, ticks);
            T(ticks, xx + 14, y + 26, k ? "replan" : "“take it…”", { "font-size": 15, fill: r.c, "font-weight": 600 }); }
          else S("rect", { x: xx - 2.5, y: y + 6, width: 5, height: 28, rx: 2.5, fill: r.c }, ticks);
        }
      });
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- through the object */
  ANIM.through = (host) => {
    const W = 1456, H = 600, svg = root(host, W, H);
    const map = S("g", {}, svg);
    // the object reference: a smooth closed route
    const P = u => { const a = u * 2 * Math.PI; return [470 + 300 * Math.sin(a), 300 + 150 * Math.sin(2 * a)]; };
    let d = ""; for (let k = 0; k <= 200; k++) { const [x, y] = P(k / 200); d += (k ? "L" : "M") + x.toFixed(1) + "," + y.toFixed(1); }
    S("path", { d, fill: "none", stroke: C.p1, "stroke-width": 3, "stroke-dasharray": "2 9", "stroke-linecap": "round", opacity: .8 }, map);
    const obj = S("g", {}, svg);
    S("rect", { x: -95, y: -46, width: 190, height: 92, rx: 10, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, obj);
    S("line", { x1: -95, x2: -95, y1: -30, y2: 30, stroke: "#6F5A99", "stroke-width": 7, "stroke-linecap": "round" }, obj);
    S("line", { x1: 95, x2: 95, y1: -30, y2: 30, stroke: "#6F5A99", "stroke-width": 7, "stroke-linecap": "round" }, obj);
    const frames = [[-95, -18], [-95, 18], [95, -18], [95, 18]].map(([x, y]) => S("circle", { cx: x, cy: y, r: 6, fill: "#fff", stroke: C.p0, "stroke-width": 3 }, obj));
    const robots = [C.mabel, C.milo].map((c, i) => {
      const g = S("g", {}, svg);
      S("rect", { x: -34, y: -40, width: 68, height: 80, rx: 16, fill: c }, g);
      S("rect", { x: 14, y: -26, width: 14, height: 52, rx: 5, fill: "rgba(255,255,255,.55)" }, g);
      const lines = S("g", {}, svg);
      return { g, lines, c, side: i ? 1 : -1, pose: null };
    });
    // right: the one equation, and what is NOT in it
    const R = S("g", {}, svg);
    T(R, 1000, 170, "Each robot sees", { "font-size": 22, fill: C.grey });
    T(R, 1000, 214, "its own two gripper targets", { "font-size": 30, "font-weight": 700 });
    const eq = T(R, 1000, 290, "", { "font-size": 30, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    eq.innerHTML = 'T<tspan baseline-shift="sub" font-size="19">bg</tspan> = T<tspan baseline-shift="sub" font-size="19">wb</tspan><tspan baseline-shift="super" font-size="17">−1</tspan> T<tspan baseline-shift="sub" font-size="19">wd</tspan>(t) T<tspan baseline-shift="sub" font-size="19">oh</tspan>';
    const no = S("g", {}, R);
    [["partner", 380], ["messages", 430]].forEach(([w, y]) => {
      T(no, 1000, y, "No " + w + ".", { "font-size": 26, "font-weight": 600, fill: C.grey });
    });
    T(R, 1000, 500, "The only coupling is the object.", { "font-size": 22, fill: C.p0, "font-weight": 600 });
    const stop = run(t => {
      const u = (t / 14) % 1, [x, y] = P(u), [x2, y2] = P((u + 0.002) % 1), yaw = Math.atan2(y2 - y, x2 - x) * 0.55;
      obj.setAttribute("transform", `translate(${x},${y}) rotate(${yaw * 180 / Math.PI})`);
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      robots.forEach((r, i) => {
        const lx = r.side * 165, gx = x + cs * lx, gy = y + sn * lx;
        if (!r.pose) r.pose = [gx, gy];
        r.pose[0] = lerp(r.pose[0], gx, 0.12); r.pose[1] = lerp(r.pose[1], gy, 0.12);
        r.g.setAttribute("transform", `translate(${r.pose[0]},${r.pose[1]}) rotate(${yaw * 180 / Math.PI + (i ? 180 : 0)})`);
        r.lines.innerHTML = "";
        [-18, 18].forEach(yy => { const hx = x + cs * (r.side * 95) - sn * yy, hy = y + sn * (r.side * 95) + cs * yy;
          S("line", { x1: r.pose[0], y1: r.pose[1], x2: hx, y2: hy, stroke: r.c, "stroke-width": 2.5, "stroke-dasharray": "5 6" }, r.lines); });
      });
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- the grasp program: hold predicate + phases */
  ANIM.program = (host) => {
    const W = 1456, H = 600, svg = root(host, W, H);
    const view = S("g", { transform: "translate(70,40)" }, svg);
    S("rect", { x: 0, y: 0, width: 560, height: 420, rx: 26, fill: "#fff" }, view);
    const pay = S("rect", { width: 200, height: 150, rx: 10, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, view);
    const bar = S("circle", { r: 22, fill: "#6F5A99" }, view);
    const fingers = [S("rect", { width: 70, height: 26, rx: 8, fill: C.ink }, view), S("rect", { width: 70, height: 26, rx: 8, fill: C.ink }, view)];
    const palm = S("rect", { width: 34, height: 150, rx: 10, fill: "#3A3A3C" }, view);
    const dline = S("line", { stroke: C.accent, "stroke-width": 3 }, view), dlab = T(view, 0, 0, "", { "font-size": 17, fill: C.accent, "font-weight": 600 });
    T(view, 24, 400, "One gripper on its bar · illustration", { "font-size": 15, fill: C.grey });
    // readouts
    const R = S("g", { transform: "translate(700,60)" }, svg);
    const rd = (y, lab, thr) => { T(R, 0, y, lab, { "font-size": 24, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
      const v = T(R, 120, y, "", { "font-size": 24, "font-weight": 600 }), th = T(R, 300, y, thr, { "font-size": 18, fill: C.grey });
      const ok = S("circle", { cx: 560, cy: y - 8, r: 11, fill: C.line }, R); return { v, ok }; };
    const rD = rd(30, "d", "< 15 mm"), rW = rd(80, "|w − 2ρ|", "< 10 mm");
    T(R, 0, 140, "for 0.2 s", { "font-size": 18, fill: C.grey });
    const ring = S("circle", { cx: 120, cy: 134, r: 14, fill: "none", stroke: C.p0, "stroke-width": 5, "stroke-dasharray": "0 100", transform: "rotate(-90 120 134)" }, R);
    const eta = T(R, 0, 210, "", { "font-size": 34, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    // phase machine
    const PH = ["grasp", "lift", "carry", "regrasp"], px = [0, 190, 380, 570];
    const phases = PH.map((p, i) => { const g = S("g", { transform: `translate(${700 + px[i] * .75},300)` }, svg);
      const r = S("rect", { x: 0, y: 0, width: 128, height: 52, rx: 26, fill: "#fff", stroke: C.line, "stroke-width": 2 }, g);
      const t = T(g, 64, 33, p, { "font-size": 20, "font-weight": 600, "text-anchor": "middle", fill: C.grey }); return { r, t }; });
    [0, 1, 2].forEach(i => S("path", { d: `M${700 + px[i] * .75 + 134},326 l${px[1] * .75 - 140},0`, stroke: C.faint, "stroke-width": 2, "marker-end": "" }, svg));
    T(svg, 700, 420, "η drops → regrasp: the reference returns to the payload, wherever it lies.", { "font-size": 18, fill: C.grey });
    T(svg, 700, 450, "No lift on a partial grasp. No tactile sensing.", { "font-size": 18, fill: C.grey });
    const stop = run(t => {
      const u = t % 12;
      // scripted: approach 0-2.5, close 2.5-3.5, dwell to 3.7, lift/carry 3.7-7, slip 7-8.2, regrasp 8.2-10.5, lift 10.5-12
      const slip = seg(u, 7, 8.2) * (1 - seg(u, 8.4, 9.6));
      const appr = Math.min(seg(u, 0, 2.5), 1) ;
      const open = u < 2.5 ? 44 : u < 3.5 ? lerp(44, 30, seg(u, 2.5, 3.5)) : (u > 7.6 && u < 9.4) ? lerp(30, 44, seg(u, 7.6, 8.0)) * (1 - seg(u, 9.0, 9.4)) + 30 * seg(u, 9.0, 9.4) : 30;
      const lift = (seg(u, 3.7, 5.2) * (1 - seg(u, 7.2, 8.0)) + seg(u, 10.5, 11.8)) * 70;
      const K = 22 / 15;                                   // px per mm: the bar is 30 mm across
      const bx = 330, by = 230 - lift + slip * 60;
      const d = Math.max(0, u < 2.5 ? lerp(160, 4, appr) : 4 + slip * 52);   // bar axis to pad centre, mm
      const gx = bx - d * K * (u < 2.5 ? 1 : 0), gy = 230 - lift;   // gx, gy: the pad centre
      const padY = gy, barY = u < 2.5 ? by : gy + Math.min(d, 60) * K * (slip > 0 ? 1 : 0);
      bar.setAttribute("cx", bx); bar.setAttribute("cy", barY);
      pay.setAttribute("x", bx + 20); pay.setAttribute("y", barY - 75);
      const half = open / 2 * K;                            // opening, mm -> px
      palm.setAttribute("x", gx - 80); palm.setAttribute("y", gy - 75);
      fingers[0].setAttribute("x", gx - 46); fingers[0].setAttribute("y", gy - half - 26);
      fingers[1].setAttribute("x", gx - 46); fingers[1].setAttribute("y", gy + half);
      fingers[0].setAttribute("width", 82); fingers[1].setAttribute("width", 82);
      dline.setAttribute("x1", gx); dline.setAttribute("y1", padY); dline.setAttribute("x2", bx); dline.setAttribute("y2", barY);
      dline.setAttribute("opacity", d > 1 ? 1 : 0);
      dlab.setAttribute("x", gx - 40); dlab.setAttribute("y", gy + 108); dlab.textContent = `d = ${d.toFixed(0)} mm`;
      const wErr = Math.abs(open - 30);
      rD.v.textContent = `${d.toFixed(0)} mm`; rW.v.textContent = `${wErr.toFixed(0)} mm`;
      const okD = d < 15, okW = wErr < 10;
      rD.ok.setAttribute("fill", okD ? C.p0 : C.line); rW.ok.setAttribute("fill", okW ? C.p0 : C.line);
      // dwell timer
      const est = (u > 3.5 && u < 7.6) || (u > 9.4);
      const tin = u > 9.4 ? u - 9.4 : u - 3.5, dw = est ? clamp(tin / 0.2) : 0;
      ring.setAttribute("stroke-dasharray", `${dw * 88} 100`);
      const held = est && dw >= 1;
      eta.textContent = held ? "η = 1" : "η = 0"; eta.setAttribute("fill", held ? C.p0 : C.grey);
      const ph = u < 3.7 ? 0 : u < 5.2 ? 1 : u < 7.8 ? 2 : u < 10.5 ? 3 : 1;
      phases.forEach((p, i) => { const on = i === ph; p.r.setAttribute("fill", on ? (i === 3 ? C.fp : C.f0) : "#fff"); p.r.setAttribute("stroke", on ? (i === 3 ? C.pp : C.p0) : C.line);
        p.t.setAttribute("fill", on ? (i === 3 ? C.pp : C.p0) : C.grey); });
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- the reward, live */
  ANIM.reward = (host) => {
    const W = 1456, H = 600, svg = root(host, W, H);
    // left: the scene (side view), right: the terms
    const L = S("g", { transform: "translate(0,10)" }, svg);
    S("rect", { x: 0, y: 0, width: 600, height: 400, rx: 26, fill: "#fff" }, L);
    S("line", { x1: 30, x2: 570, y1: 360, y2: 360, stroke: C.line, "stroke-width": 3 }, L);
    const ref = S("rect", { width: 220, height: 110, rx: 10, fill: "none", stroke: C.p1, "stroke-width": 2.5, "stroke-dasharray": "7 7" }, L);
    const box = S("g", {}, L);
    S("rect", { x: 0, y: 0, width: 220, height: 110, rx: 10, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, box);
    const barc = S("circle", { cx: -14, cy: 30, r: 13, fill: "#6F5A99" }, box);
    const grip = S("g", {}, L);
    const gp = S("rect", { x: -40, y: -44, width: 22, height: 88, rx: 7, fill: "#3A3A3C" }, grip);
    const f1 = S("rect", { x: -22, width: 44, height: 15, rx: 5, fill: C.ink }, grip), f2 = S("rect", { x: -22, width: 44, height: 15, rx: 5, fill: C.ink }, grip);
    const arm = S("path", { fill: "none", stroke: "#3A3A3C", "stroke-width": 14, "stroke-linecap": "round" }, L);
    const tgt = S("circle", { r: 8, fill: "none", stroke: C.p0, "stroke-width": 3 }, L);
    const evt = T(L, 300, 44, "", { "font-size": 24, "font-weight": 700, "text-anchor": "middle" });
    const phaseT = T(L, 30, 388, "", { "font-size": 15, fill: C.grey });
    T(svg, 0, 445, "Illustrative episode · weights and kernels from Table II · one of four grippers", { "font-size": 15, fill: C.grey });
    // right: terms
    const terms = [
      { g: "Gripper · always", k: "pose", l: "Gripper pose", max: 2.5 },
      { k: "jaw", l: "Bar in jaw", max: 1 },
      { k: "firm", l: "Firm grasp", max: 2 },
      { k: "force", l: "Grip force", max: 1.5 },
      { k: "bad", l: "Bad contact", max: 1.5 },
      { k: "slip", l: "Slip", max: 1.5 },
      { g: "Payload · lift + carry only", k: "pay", l: "Payload pose", max: 4.5 },
      { k: "slack", l: "Slack grip", max: 1 },
      { g: "Regularization · always", k: "reg", l: "Smooth, within limits", max: 1, nonum: true }];
    const R = S("g", { transform: "translate(660,0)" }, svg), X = 230, BW = 300;
    let y = 20; const rows = {};
    terms.forEach(tm => {
      if (tm.g) { y += 8; T(R, 0, y + 8, tm.g, { "font-size": 14, "font-weight": 700, fill: C.grey, "letter-spacing": ".04em" }); y += 22; }
      const g = S("g", { transform: `translate(0,${y})` }, R);
      const lab = T(g, 0, 20, tm.l, { "font-size": 18 });
      S("line", { x1: X + BW / 2, x2: X + BW / 2, y1: 0, y2: 28, stroke: C.line, "stroke-width": 2 }, g);
      const b = S("rect", { x: X + BW / 2, y: 6, width: 0, height: 18, rx: 5 }, g);
      const v = T(g, X + BW + 18, 21, "", { "font-size": 17, "font-weight": 600, "font-variant-numeric": "tabular-nums" });
      rows[tm.k] = { b, v, lab, tm }; y += 31;
    });
    // total + its trace
    const tot = T(R, 0, y + 40, "", { "font-size": 30, "font-weight": 700 });
    const TY = y + 95;
    S("line", { x1: 0, x2: 760, y1: TY, y2: TY, stroke: C.line, "stroke-width": 1.5 }, R);
    T(R, 762, TY + 5, "0", { "font-size": 12, fill: C.grey });
    const tr = S("path", { fill: "none", stroke: C.ink, "stroke-width": 2.2, "stroke-linejoin": "round" }, R);
    const hist = [];
    const stop = run(t => {
      const u = t % 16;
      // ---- the scripted state (SI units)
      const appr = seg(u, 0, 3.0), close = seg(u, 3.0, 4.0), lift = seg(u, 4.4, 6.0) - seg(u, 9.2, 10.0) + seg(u, 12.4, 13.6);
      const slipU = u > 9 && u < 10.2, re = seg(u, 10.2, 12.0);
      const carry = seg(u, 6.0, 9.0) * (u < 10 ? 1 : 0) + seg(u, 13.6, 15.5) * (u > 13 ? 1 : 0);
      let ep = lerp(0.30, 0.008, appr), d = lerp(0.20, 0.004, appr);
      let F = 18 * close, firm = close > 0.6;
      let vs = 0, bad = 0;
      if (u > 9 && u < 12.0) { const s = seg(u, 9, 9.6); d = 0.004 + 0.06 * s * (1 - re); ep = 0.008 + 0.09 * s * (1 - re);
        F = 18 * (1 - s) * (1 - re) + 18 * seg(u, 11.2, 12.0); firm = u > 11.6; vs = slipU ? 0.25 * Math.sin(Math.PI * clamp((u - 9) / 1.2)) : 0;
        bad = (u > 9.1 && u < 9.8) ? 1 : 0; }
      const phase = u < 4.4 ? "grasp" : u < 6 ? "lift" : u < 9.3 ? "carry" : u < 12.4 ? "regrasp" : u < 13.6 ? "lift" : "carry";
      const active = phase === "lift" || phase === "carry";
      const e0 = 0.02 + 0.55 * (seg(u, 4.4, 6.0) * (u < 9.3 ? 1 : 0) + carry + seg(u, 12.4, 13.6) * (u > 12 ? 1 : 0)) / 1.6;
      const eo = phase === "regrasp" ? 0.3 : 0.012 + 0.008 * Math.sin(u * 3);
      const rt = (e, s, e_0) => Math.max(0, (kern(e, s) - kern(e_0, s)) / (1 - kern(e_0, s)));
      const val = {
        pose: 2.0 * kern(ep, 0.05) + 0.5 * kern(ep * 3, 0.35),
        jaw: 1.0 * kern(d, 0.012),
        firm: firm ? 2.0 * (0.75 + 0.25 * Math.min(F / 12, 1)) : 0,
        force: 1.5 * (Math.min(F / 20, 1) - clamp(F / 80 - 1)),
        bad: -1.5 * bad,
        slip: -1.0 * (vs + 0.1 * vs * 2),
        pay: active ? 3.0 * rt(eo, 0.10, e0) + 1.5 * rt(0.01, 0.15, e0 * 0.5) : 0,
        slack: active || phase === "regrasp" ? -1.0 * (F < 6 ? 0.25 : 0) : 0,
        reg: -0.12 - 0.25 * vs - 0.15 * Math.abs(Math.sin(u * 2.1)) * (phase === "regrasp" ? 1 : 0.3)
      };
      let sum = 0;
      for (const k in rows) {
        const { b, v, lab, tm } = rows[k], x = val[k]; sum += x;
        const w = clamp(Math.abs(x) / tm.max) * BW / 2;
        b.setAttribute("x", x >= 0 ? X + BW / 2 : X + BW / 2 - w); b.setAttribute("width", w);
        b.setAttribute("fill", x >= 0 ? C.p0 : C.pp); b.setAttribute("opacity", (k === "pay" || k === "slack") && !active && phase !== "regrasp" ? .25 : 1);
        v.textContent = tm.nonum ? "" : (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(2);
        lab.setAttribute("fill", (k === "pay" || k === "slack") && !(active || phase === "regrasp") ? C.faint : C.ink);
      }
      tot.textContent = `r = ${sum >= 0 ? "+" : "−"}${Math.abs(sum).toFixed(2)}`;
      hist.push([u, sum]); while (hist.length && (hist[0][0] > u || u - hist[0][0] > 16)) hist.shift();
      let p = ""; hist.forEach(([uu, s], i) => { p += (i ? "L" : "M") + (uu / 16 * 760).toFixed(1) + "," + (TY - s * 4.5).toFixed(1); }); tr.setAttribute("d", p);
      // ---- draw the scene
      const bx = 330, by = 360 - 110 - lift * 80 + (u > 9 && u < 10.2 ? 30 * seg(u, 9, 9.6) : 0) * (1 - seg(u, 10, 10.6)) - (u > 10 && u < 12.4 ? -18 : 0) * 0;
      box.setAttribute("transform", `translate(${bx},${by})`);
      ref.setAttribute("x", bx); ref.setAttribute("y", 360 - 110 - (active ? Math.max(lift, 0.9 * (phase === "carry" ? 1 : lift)) * 80 : 0)); ref.setAttribute("opacity", active ? 1 : 0.15);
      const barX = bx - 14, barY = by + 30;
      const gx = lerp(120, barX - 2, appr) - (u > 9 && u < 12 ? 22 * seg(u, 9, 9.6) * (1 - re) : 0), gy = lerp(140, barY, appr) - (u > 9 && u < 12 ? 26 * seg(u, 9, 9.6) * (1 - re) : 0);
      const open = lerp(26, 13, Math.min(close, F / 18 + 0.01));
      grip.setAttribute("transform", `translate(${gx},${gy})`);
      f1.setAttribute("y", -open - 15); f2.setAttribute("y", open);
      arm.setAttribute("d", `M40,150 Q${gx - 120},${gy - 60} ${gx - 36},${gy}`);
      tgt.setAttribute("cx", barX); tgt.setAttribute("cy", barY);
      evt.textContent = u < 3 ? "Approach" : u < 4.4 ? "Grasp" : u < 6 ? "Lift" : u < 9 ? "Carry" : u < 10.2 ? "Slip!" : u < 12.4 ? "Re-grasp" : u < 13.6 ? "Lift" : "Carry";
      evt.setAttribute("fill", u > 9 && u < 10.2 ? C.pp : C.ink);
      phaseT.textContent = "phase φ = " + phase;
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- what the policy sees and does */
  ANIM.obs = (host) => {
    const W = 1456, H = 560, svg = root(host, W, H);
    const X0 = 0, X1 = 1456, total = 148, sc = (X1 - X0) / total;
    const groups = [
      { t: "Body", c: "#8E8E93", f: "#E5E5EA", parts: [["joints", 36], ["base twist", 3], ["last action", 21]] },
      { t: "Targets", c: C.p0, f: C.f0, parts: [["2 gripper targets", 18], ["errors", 12], ["previews 0.3 s · 0.8 s", 12]] },
      { t: "Where I am", c: C.p2, f: C.f2, parts: [["base", 4], ["own bar", 6], ["grippers", 18], ["targets", 18]] }];
    T(svg, 0, 40, "Observation", { "font-size": 26, "font-weight": 700 });
    const n148 = T(svg, 1456, 40, "", { "font-size": 26, "font-weight": 700, "text-anchor": "end", "font-variant-numeric": "tabular-nums" });
    const segs = []; let x = X0;
    groups.forEach(g => {
      const gx = x;
      const gl = T(svg, gx + 2, 160, g.parts.map(([l, n]) => `${l} ${n}`).join(" · "), { "font-size": 14.5, fill: g.c, opacity: 0 });
      g.parts.forEach(([l, n], i) => { const r = S("rect", { x, y: 64, width: 0, height: 64, fill: g.f, stroke: "#fff", "stroke-width": 2 }, svg);
        segs.push({ r, x, w: n * sc, tl: gl, n }); x += n * sc; });
      const tot = g.parts.reduce((a, [, n]) => a + n, 0);
      const gt = T(svg, gx + 10, 104, `${g.t}  ${tot}`, { "font-size": 18, "font-weight": 700, fill: g.c, opacity: 0 }); segs[segs.length - 1].gt = gt; g.gt = gt;
    });
    const none = S("g", { opacity: 0 }, svg);
    T(none, 0, 260, "Partner", { "font-size": 30, "font-weight": 700, fill: C.grey }); T(none, 150, 260, "0", { "font-size": 30, "font-weight": 700, fill: C.pp });
    T(none, 260, 260, "Messages", { "font-size": 30, "font-weight": 700, fill: C.grey }); T(none, 420, 260, "0", { "font-size": 30, "font-weight": 700, fill: C.pp });
    T(none, 520, 260, "Payload mass · friction · motion", { "font-size": 30, "font-weight": 700, fill: C.grey }); T(none, 990, 260, "0", { "font-size": 30, "font-weight": 700, fill: C.pp });
    // action
    T(svg, 0, 350, "Action", { "font-size": 26, "font-weight": 700 }); T(svg, 1456, 350, "21", { "font-size": 26, "font-weight": 700, "text-anchor": "end" });
    const A = [["arms · lift · torso", 16, "offsets from a pre-grasp posture"], ["base", 3, "twist"], ["grippers", 2, "opening"]];
    const asc = 1456 / 21; let ax = 0; const aseg = A.map(([l, n, s]) => { const r = S("rect", { x: ax, y: 372, width: 0, height: 64, fill: C.f0, stroke: "#fff", "stroke-width": 2 }, svg);
      const t1 = T(svg, ax + 10, 466, `${l} ${n}`, { "font-size": 17, "font-weight": 600, fill: C.p0, opacity: 0 }), t2 = T(svg, ax + 10, 490, s, { "font-size": 15, fill: C.grey, opacity: 0 });
      const o = { r, x: ax, w: n * asc, t1, t2 }; ax += n * asc; return o; });
    T(svg, 0, 540, "Critic only, in training: payload state, pad contacts and forces, the partner, the phase.", { "font-size": 16, fill: C.grey });
    let done = false;
    const stop = run(t => {
      let acc = 0, cnt = 0;
      segs.forEach((s, i) => { const u = seg(t, 0.25 + i * 0.22, 0.6 + i * 0.22); s.r.setAttribute("width", s.w * u); s.tl.setAttribute("opacity", u); if (s.gt) s.gt.setAttribute("opacity", u); cnt += s.n * u; });

      n148.textContent = Math.round(cnt);
      none.setAttribute("opacity", seg(t, 2.8, 3.4));
      aseg.forEach((a, i) => { const u = seg(t, 3.4 + i * 0.25, 3.9 + i * 0.25); a.r.setAttribute("width", a.w * u); a.t1.setAttribute("opacity", u); a.t2.setAttribute("opacity", u); });
      if (t > 6 && !done) done = true;
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- domain randomization: a new world every beat */
  ANIM.dr = (host) => {
    const W = 1456, H = 560, svg = root(host, W, H);
    const V = S("g", {}, svg);
    S("rect", { x: 0, y: 0, width: 560, height: 520, rx: 26, fill: "#fff" }, V);
    S("line", { x1: 30, x2: 530, y1: 450, y2: 450, stroke: C.line, "stroke-width": 3 }, V);
    const body = S("rect", { rx: 8, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, V), barL = S("circle", { r: 9, fill: "#6F5A99" }, V), barR = S("circle", { r: 9, fill: "#6F5A99" }, V);
    const kg = T(V, 280, 60, "", { "font-size": 30, "font-weight": 700, "text-anchor": "middle" });
    const Rg = [["Length", 0.5, 1.6, "m"], ["Height", 0.25, 0.9, "m"], ["Bar height", 0.43, 1.40, "m"], ["Mass", 1, 8, "kg"],
      ["Friction · bar", 0.3, 1.2, ""], ["Friction · pad", 0.5, 1.4, ""], ["Arm gains", 0.85, 1.15, "× kp"], ["Start offset", 0.05, 0.5, "m back"], ["Push", 100, 250, "N"]];
    const rows = Rg.map(([l, a, b, u], i) => { const y = 30 + i * 56, g = S("g", { transform: `translate(640,${y})` }, svg);
      T(g, 0, 20, l, { "font-size": 19, "font-weight": 600 }); S("rect", { x: 210, y: 8, width: 420, height: 10, rx: 5, fill: C.line }, g);
      T(g, 210, 44, `${a}`, { "font-size": 13, fill: C.grey }); T(g, 630, 44, `${b} ${u}`, { "font-size": 13, fill: C.grey, "text-anchor": "end" });
      const k = S("circle", { cy: 13, r: 10, fill: C.accent }, g), v = T(g, 660, 20, "", { "font-size": 18, "font-weight": 600, "font-variant-numeric": "tabular-nums" });
      return { a, b, u, k, v, cur: (a + b) / 2, to: (a + b) / 2 }; });
    let beat = -1;
    const draw = () => {
      const L = rows[0].cur, Hh = rows[1].cur, bh = rows[2].cur, m = rows[3].cur, s = 230;
      const w = L * s, h = Hh * s, x = 280 - w / 2, y = 450 - h;
      body.setAttribute("x", x); body.setAttribute("y", y); body.setAttribute("width", w); body.setAttribute("height", h);
      const by = 450 - Math.min(bh, Hh + 0.3) * s * 0.75;
      barL.setAttribute("cx", x - 8); barL.setAttribute("cy", Math.max(by, y + 10)); barR.setAttribute("cx", x + w + 8); barR.setAttribute("cy", Math.max(by, y + 10));
      kg.textContent = `${m.toFixed(1)} kg`;
    };
    const stop = run(t => {
      const b = Math.floor(t / 1.3);
      if (b !== beat) { beat = b; rows.forEach(r => { r.from = r.cur; r.to = r.a + Math.random() * (r.b - r.a); }); }
      const u = seg(t - beat * 1.3, 0, 0.6);
      rows.forEach(r => { r.cur = lerp(r.from ?? r.cur, r.to, u);
        r.k.setAttribute("cx", 210 + 420 * (r.cur - r.a) / (r.b - r.a));
        r.v.textContent = r.b >= 10 ? r.cur.toFixed(0) : r.cur.toFixed(2); });
      draw();
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- six-stage curriculum */
  ANIM.curric = (host) => {
    const W = 1456, H = 560, svg = root(host, W, H);
    const st = [["Grasp + lift", "small payloads · ≤ 0.2 m"], ["Whole-body reach", "bars 0.43–1.40 m"], ["Approach", "≤ 0.5 m · 30° away"],
      ["SE(3) carry", "goals that move mid-carry"], ["Randomize", "one factor at a time"], ["Recover", "pushes · forced opens"]];
    const w = 220, g0 = 12;
    const steps = st.map(([a, b], i) => { const x = i * (w + g0), y = 380 - i * 62, g = S("g", {}, svg);
      const r = S("rect", { x, y, width: w, height: 520 - y, rx: 22, fill: "#fff", stroke: C.line, "stroke-width": 2 }, g);
      const n = T(g, x + 22, y + 44, String(i + 1), { "font-size": 32, "font-weight": 700, fill: C.faint });
      const t1 = T(g, x + 22, y + 82, a, { "font-size": 22, "font-weight": 700 }), t2 = T(g, x + 22, y + 108, b, { "font-size": 15, fill: C.grey });
      return { r, n, t1, t2 }; });
    const rule = T(svg, 0, 40, "", { "font-size": 22, fill: C.grey });
    rule.innerHTML = 'Promote at success <tspan font-weight="700" fill="#2F8F5B">&gt; 0.5</tspan>  ·  demote <tspan font-weight="700" fill="#B4433A">&lt; 0.1</tspan>  ·  within a stage, one range widens at a time';
    const dot = S("circle", { r: 12, fill: C.accent }, svg);
    const stop = run(t => {
      const k = Math.floor((t % 10.8) / 1.8), u = seg((t % 10.8) - k * 1.8, 0, 0.6);
      steps.forEach((s, i) => { const on = i === k, done = i < k;
        s.r.setAttribute("fill", on ? C.f0 : done ? "#F1F8F3" : "#fff"); s.r.setAttribute("stroke", on ? C.p0 : C.line);
        s.n.setAttribute("fill", on || done ? C.p0 : C.faint); });
      const x = k * (w + g0) + w - 30, y = 380 - k * 62 - 18;
      dot.setAttribute("cx", x); dot.setAttribute("cy", y + (1 - u) * 20); dot.setAttribute("opacity", u);
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- the chart: 6 numbers place the whole team */
  ANIM.chart = (host) => {
    const W = 1456, H = 580, svg = root(host, W, H);
    // top view
    const top = S("g", {}, svg);
    S("rect", { x: 0, y: 0, width: 700, height: 470, rx: 26, fill: "#fff" }, top);
    T(top, 24, 40, "Top", { "font-size": 16, fill: C.grey, "font-weight": 600 });
    const obj = S("g", {}, top);
    S("rect", { x: -110, y: -50, width: 220, height: 100, rx: 10, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, obj);
    const ax1 = S("line", { x1: 0, y1: 0, x2: 70, y2: 0, stroke: C.pp, "stroke-width": 3 }, obj), ax2 = S("line", { x1: 0, y1: 0, x2: 0, y2: -70, stroke: C.p0, "stroke-width": 3 }, obj);
    const bases = [C.mabel, C.milo].map(c => { const g = S("g", {}, top); S("rect", { x: -32, y: -38, width: 64, height: 76, rx: 15, fill: c }, g); S("rect", { x: 12, y: -24, width: 12, height: 48, rx: 4, fill: "rgba(255,255,255,.55)" }, g); return g; });
    const links = S("g", {}, top);
    // side view
    const side = S("g", { transform: "translate(0,486)" }, svg);
    // right: readouts
    const R = S("g", { transform: "translate(760,30)" }, svg);
    const eq = T(R, 0, 30, "", { "font-size": 30, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    eq.innerHTML = 'Γ(<tspan font-weight="700">p</tspan>, ψ, <tspan font-weight="700">τ</tspan>) → team';
    T(R, 0, 70, "6 numbers in. Every base, lift and arm out.", { "font-size": 20, fill: C.grey });
    const ro = (y, l, c) => { T(R, 0, y, l, { "font-size": 19, fill: c || C.ink, "font-weight": 600 }); return T(R, 300, y, "", { "font-size": 19, "font-variant-numeric": "tabular-nums", fill: C.ink }); };
    const vP = ro(130, "position  p"), vPsi = ro(166, "heading  ψ"), vTau = ro(202, "tilt  τ (roll, pitch)");
    T(R, 0, 262, "→", { "font-size": 26, fill: C.grey });
    const vB1 = ro(300, "MABEL base, lift", C.mabel), vB2 = ro(336, "MILO base, lift", C.milo);
    const sideT = S("g", { transform: "translate(0,380)" }, R);
    T(sideT, 0, 0, "Side", { "font-size": 16, fill: C.grey, "font-weight": 600 });
    S("line", { x1: 0, x2: 620, y1: 150, y2: 150, stroke: C.line, "stroke-width": 3 }, sideT);
    const sObj = S("rect", { width: 260, height: 54, rx: 8, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, sideT);
    const lifts = [C.mabel, C.milo].map(c => ({ col: S("rect", { width: 18, rx: 5, fill: c }, sideT), base: S("rect", { width: 70, height: 26, rx: 8, fill: c }, sideT),
      arm: S("line", { stroke: "#3A3A3C", "stroke-width": 9, "stroke-linecap": "round" }, sideT) }));
    T(svg, 760, 575, "Tabulated once per payload over tilts; planar motion and a common height change move it rigidly.", { "font-size": 15, fill: C.grey });
    const stop = run(t => {
      const px = 350 + 120 * Math.sin(t * 0.5), py = 235 + 60 * Math.sin(t * 0.8), psi = 0.5 * Math.sin(t * 0.35);
      const roll = 0.35 * Math.sin(t * 0.7), pitch = 0.12 * Math.sin(t * 0.9 + 1), pz = 0.75 + 0.15 * Math.sin(t * 0.45);
      obj.setAttribute("transform", `translate(${px},${py}) rotate(${psi * 180 / Math.PI})`);
      // the solved stance: bases set back along the payload axis, shifted with tilt (illustrative tabulation)
      links.innerHTML = "";
      [-1, 1].forEach((s, i) => { const bx = s * (200 + 30 * Math.abs(roll)), by = 40 * pitch * s - 50 * roll;
        const x = px + Math.cos(psi) * bx - Math.sin(psi) * by, y = py + Math.sin(psi) * bx + Math.cos(psi) * by;
        bases[i].setAttribute("transform", `translate(${x},${y}) rotate(${psi * 180 / Math.PI + (s > 0 ? 180 : 0)})`);
        const hx = px + Math.cos(psi) * s * 110, hy = py + Math.sin(psi) * s * 110;
        S("line", { x1: x, y1: y, x2: hx, y2: hy, stroke: s < 0 ? C.mabel : C.milo, "stroke-width": 2.5, "stroke-dasharray": "5 6" }, links);
        (i ? vB2 : vB1).textContent = `(${((x - 350) / 200).toFixed(2)}, ${((235 - y) / 200).toFixed(2)})  z ${(pz + s * roll * 0.35).toFixed(2)} m`; });
      vP.textContent = `(${((px - 350) / 200).toFixed(2)}, ${((235 - py) / 200).toFixed(2)}, ${pz.toFixed(2)})`;
      vPsi.textContent = `${(psi * 180 / Math.PI).toFixed(0)}°`; vTau.textContent = `${(roll * 180 / Math.PI).toFixed(0)}°, ${(pitch * 180 / Math.PI).toFixed(0)}°`;
      // side view: roll tilts the payload, lifts follow
      const cx = 310, cy = 150 - pz * 120;
      sObj.setAttribute("x", cx - 130); sObj.setAttribute("y", cy - 27); sObj.setAttribute("transform", `rotate(${-roll * 180 / Math.PI} ${cx} ${cy})`);
      [-1, 1].forEach((s, i) => { const ex = cx + s * 130 * Math.cos(roll), ey = cy + s * 130 * Math.sin(-roll);
        const bx = ex + s * 70, top = ey - 6; const L = lifts[i];
        L.base.setAttribute("x", bx - 35); L.base.setAttribute("y", 124);
        L.col.setAttribute("x", bx - 9); L.col.setAttribute("y", top); L.col.setAttribute("height", Math.max(10, 124 - top));
        L.arm.setAttribute("x1", bx); L.arm.setAttribute("y1", top + 8); L.arm.setAttribute("x2", ex); L.arm.setAttribute("y2", ey); });
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- the metric: a turn costs what the corners travel */
  ANIM.metric = (host) => {
    const W = 1456, H = 540, svg = root(host, W, H);
    const cx = 330, cy = 270, w = 300, h = 140, ro = Math.hypot(w, h) / 2;
    S("circle", { cx, cy, r: ro, fill: "none", stroke: C.line, "stroke-width": 2, "stroke-dasharray": "4 7" }, svg);
    const trail = S("path", { fill: "none", stroke: C.p1, "stroke-width": 4, "stroke-linecap": "round" }, svg);
    const g = S("g", {}, svg);
    S("rect", { x: -w / 2, y: -h / 2, width: w, height: h, rx: 10, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, g);
    S("line", { x1: 0, y1: 0, x2: w / 2, y2: -h / 2, stroke: C.ink, "stroke-width": 2 }, g);
    const rl = T(g, w / 4 - 30, -h / 4 - 10, "", { "font-size": 22, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" }); rl.innerHTML = 'r<tspan baseline-shift="sub" font-size="15">o</tspan>';
    const corner = S("circle", { r: 8, fill: C.p1 }, svg);
    const R = S("g", { transform: "translate(760,150)" }, svg);
    const eq = T(R, 0, 40, "", { "font-size": 40, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    eq.innerHTML = '‖ϖ‖² = ‖<tspan font-weight="700">v</tspan>‖² + r<tspan baseline-shift="sub" font-size="24">o</tspan>² ‖<tspan font-weight="700">ω</tspan>‖²';
    T(R, 0, 110, "r", { "font-size": 22, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    T(R, 14, 110, "o = half the payload diagonal.", { "font-size": 22, fill: C.grey });
    T(R, 0, 160, "A turn costs as much as its corners move.", { "font-size": 26, "font-weight": 600 });
    const lenT = T(R, 0, 240, "", { "font-size": 22, fill: C.p1, "font-weight": 600, "font-variant-numeric": "tabular-nums" });
    let pts = [];
    const stop = run(t => {
      const u = (t % 6) / 6, th = ease(clamp(u / 0.8)) * Math.PI / 2;
      g.setAttribute("transform", `translate(${cx},${cy}) rotate(${-th * 180 / Math.PI})`);
      const a0 = Math.atan2(-h / 2, w / 2), ax = cx + ro * Math.cos(a0 - th), ay = cy + ro * Math.sin(a0 - th);
      corner.setAttribute("cx", ax); corner.setAttribute("cy", ay);
      if (u < 0.02) pts = []; pts.push([ax, ay]);
      trail.setAttribute("d", pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join(""));
      lenT.textContent = `turn ${(th * 180 / Math.PI).toFixed(0)}°  ≙  ${(ro * th / 200).toFixed(2)} m of corner travel`;
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- the clearance certificate */
  ANIM.cert = (host) => {
    const W = 1456, H = 540, svg = root(host, W, H);
    const ob = [[420, 60, 120, 170], [420, 330, 120, 170]];
    ob.forEach(([x, y, w, h]) => { S("rect", { x: x - 26, y: y - 26, width: w + 52, height: h + 52, rx: 26, fill: C.fp, opacity: .55 }, svg);
      S("rect", { x, y, width: w, height: h, rx: 6, fill: "#D9D4CB" }, svg); });
    T(svg, 400, 30, "obstacle grown by δ", { "font-size": 16, fill: C.pp, "font-weight": 600 });
    const ghosts = S("g", {}, svg), cur = S("g", {}, svg);
    const path = t => [80 + 760 * t, 280 + 30 * Math.sin(t * 6.3)], yaw = t => 0.5 * Math.sin(t * Math.PI * 2);
    const body = (g, t, op) => { const [x, y] = path(t), a = yaw(t), c = Math.cos(a), s = Math.sin(a);
      [[-70, 0, 26], [-25, 0, 26], [25, 0, 26], [70, 0, 26]].forEach(([dx, dy, r]) => S("circle", { cx: x + c * dx - s * dy, cy: y + s * dx + c * dy, r, fill: op < 1 ? "none" : C.objL, stroke: C.obj, "stroke-width": op < 1 ? 1.5 : 3, opacity: op }, g)); };
    const R = S("g", { transform: "translate(1000,110)" }, svg);
    const e1 = T(R, 0, 30, "", { "font-size": 32, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    e1.innerHTML = 's = ‖<tspan font-weight="700">v</tspan>‖ + ℓ ‖<tspan font-weight="700">ω</tspan>‖';
    T(R, 0, 70, "no point moves farther per edge", { "font-size": 18, fill: C.grey });
    const e2 = T(R, 0, 150, "", { "font-size": 32, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    e2.innerHTML = 'δ = ½Δ + √(1+ℓ²) ε<tspan baseline-shift="sub" font-size="20">c</tspan>';
    T(R, 0, 190, "check every Δ = 15 mm, against grown obstacles", { "font-size": 18, fill: C.grey });
    T(R, 0, 270, "Every pose of the smoothed path", { "font-size": 24, "font-weight": 600 });
    T(R, 0, 304, "is clear: certified, not sampled.", { "font-size": 24, "font-weight": 600, fill: C.p1 });
    const stop = run(t => {
      const u = (t % 7) / 6; ghosts.innerHTML = ""; cur.innerHTML = "";
      const n = Math.floor(clamp(u) * 24);
      for (let k = 0; k <= n; k++) body(ghosts, k / 24, 0.5);
      body(cur, clamp(u), 1);
    });
    return { stop };
  };

  /* ---------------------------------------------------------------- one robot alone, SE(2) */
  ANIM.nav = (host) => {
    const W = 1456, H = 560, svg = root(host, W, H);
    S("rect", { x: 0, y: 0, width: 900, height: 540, rx: 26, fill: "#fff" }, svg);
    const obs = [[260, 0, 40, 330], [520, 210, 40, 330], [700, 60, 160, 60]];
    obs.forEach(([x, y, w, h]) => S("rect", { x, y, width: w, height: h, rx: 6, fill: "#D9D4CB" }, svg));
    const box = S("g", { transform: "translate(760,400)" }, svg);
    S("rect", { x: -60, y: -40, width: 120, height: 80, rx: 8, fill: C.objL, stroke: C.obj, "stroke-width": 3 }, box);
    S("line", { x1: -60, x2: -60, y1: -24, y2: 24, stroke: "#6F5A99", "stroke-width": 6, "stroke-linecap": "round" }, box);
    const stance = S("g", {}, svg); S("circle", { cx: 640, cy: 400, r: 30, fill: "none", stroke: C.p1, "stroke-width": 2.5, "stroke-dasharray": "5 5" }, stance);
    T(stance, 600, 460, "stance · 0.25 m back", { "font-size": 14, fill: C.p1 });
    const tree = S("g", {}, svg), pth = S("path", { fill: "none", stroke: C.p1, "stroke-width": 5, "stroke-linecap": "round", "stroke-linejoin": "round" }, svg);
    const rob = S("g", {}, svg); [-22, 0, 22].forEach(dx => S("circle", { cx: dx, cy: 0, r: 22, fill: C.milo, opacity: .9 }, rob)); S("rect", { x: 18, y: -6, width: 22, height: 12, rx: 4, fill: "#fff" }, rob);
    const way = [[90, 460], [140, 420], [400, 400], [420, 160], [640, 140], [640, 400]];
    // a toy tree: random edges that drift toward the route
    const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const edges = []; for (let k = 0; k < 90; k++) { const a = way[Math.floor(rnd() * 5)], b = [a[0] + (rnd() - .5) * 220, a[1] + (rnd() - .5) * 220]; edges.push([a, b]); }
    const st = T(svg, 30, 520, "", { "font-size": 18, "font-weight": 600 });
    const R = S("g", { transform: "translate(960,80)" }, svg);
    const e = T(R, 0, 30, "", { "font-size": 28, "font-family": "'Times New Roman',Times,serif", "font-style": "italic" });
    e.innerHTML = '<tspan font-weight="700">u</tspan> = (x, y, ψ) ∈ SE(2)';
    T(R, 0, 90, "Body = spheres.", { "font-size": 22, "font-weight": 600 });
    T(R, 0, 122, "Free if every sphere clears by 5 cm.", { "font-size": 20, fill: C.grey });
    T(R, 0, 190, "Same search. Same smoother.", { "font-size": 22, "font-weight": 600 });
    const e2 = T(R, 0, 226, "", { "font-size": 20, "font-family": "'Times New Roman',Times,serif", "font-style": "italic", fill: C.grey });
    e2.innerHTML = '∫√(ẋ² + ẏ² + ϱ²ψ̇²) dt,  ϱ = 0.35 m';
    T(R, 0, 300, "Pure pursuit to the stance,", { "font-size": 22, "font-weight": 600 });
    T(R, 0, 332, "then the policy takes the handle.", { "font-size": 22, "font-weight": 600, fill: C.p0 });
    const segL = []; let tot = 0; for (let k = 1; k < way.length; k++) { const l = Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]); segL.push(l); tot += l; }
    const at = s => { let a = s * tot; for (let k = 0; k < segL.length; k++) { if (a <= segL[k]) { const u = a / segL[k]; return [lerp(way[k][0], way[k + 1][0], u), lerp(way[k][1], way[k + 1][1], u), Math.atan2(way[k + 1][1] - way[k][1], way[k + 1][0] - way[k][0])]; } a -= segL[k]; } const L = way[way.length - 1]; return [L[0], L[1], 0]; };
    const stop = run(t => {
      const u = t % 11;
      tree.innerHTML = "";
      const ne = Math.floor(seg(u, 0, 2.2) * edges.length);
      for (let k = 0; k < ne; k++) S("line", { x1: edges[k][0][0], y1: edges[k][0][1], x2: edges[k][1][0], y2: edges[k][1][1], stroke: C.f1, "stroke-width": 1.5 }, tree);
      tree.setAttribute("opacity", 1 - seg(u, 2.6, 3.4) * 0.8);
      const shown = seg(u, 2.2, 3.0);
      let d = ""; const N = 60; for (let k = 0; k <= N * shown; k++) { const [x, y] = at(k / N); d += (k ? "L" : "M") + x.toFixed(1) + "," + y.toFixed(1); }
      pth.setAttribute("d", d);
      const s = seg(u, 3.2, 8.6), [x, y, a] = at(s);
      const turn = seg(u, 8.6, 9.4), yaw = turn > 0 ? lerp(a, 0, turn) : a;
      rob.setAttribute("transform", `translate(${x},${y}) rotate(${yaw * 180 / Math.PI})`);
      st.textContent = u < 2.2 ? "System 1 · search" : u < 3.2 ? "System 1 · smooth" : u < 9.4 ? "System 1 · drive" : "System 0 · approach + grasp";
      st.setAttribute("fill", u < 9.4 ? C.p1 : C.p0);
    });
    return { stop };
  };

  window.ANIM = ANIM;
})();
