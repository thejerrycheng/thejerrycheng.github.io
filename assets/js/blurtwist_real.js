/* BlurTwist project page: real-photo explorer.
   Real frames from a Sony a7R III on a Franka FR3. For each frame the page has the blur vector the cepstrum measured in
   every patch, the patch depth from the robot's stereo pair, the robot's twist from its joint log, and Image as an IMU's
   estimate. The twist is re-solved here, live, from the blur vectors alone (sign-free: collinearity null vector, scale
   from streak lengths, then sign assignment + Huber-weighted least squares, as in the project code), every time the
   visitor changes which patches are used or which depth is assumed. No dependencies. */
(function () {
  'use strict';
  var root = document.getElementById('bt-real');
  if (!root) return;
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cv = root.querySelector('canvas'), ctx = cv.getContext('2d');
  var chips = root.querySelector('.rx-chips'), bars = root.querySelector('.rx-bars'), stat = root.querySelector('.rx-stat');
  var D = null, fr = null, img = new Image(), on = [], anim = 0, raf = 0;
  var opt = { depth: 'stereo', keep: 100, region: 'all', robot: true, rejected: true, ransac: true };

  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
  function jac(f, x, y, Z) {
    return [[-f / Z, 0, x / Z, x * y / f, -(f + x * x / f), y], [0, -f / Z, y / Z, f + y * y / f, -x * y / f, -x]];
  }
  function mv(A, xi) { var a = 0, b = 0; for (var k = 0; k < 6; k++) { a += A[0][k] * xi[k]; b += A[1][k] * xi[k]; } return [a, b]; }
  function solveN(M, v) {
    var n = v.length, A = M.map(function (r, i) { return r.concat([v[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      var t = A[c]; A[c] = A[p]; A[p] = t; if (Math.abs(A[c][c]) < 1e-15) return null;
      for (r = 0; r < n; r++) if (r !== c) { var q = A[r][c] / A[c][c]; for (var k = c; k <= n; k++) A[r][k] -= q * A[c][k]; }
    }
    return A.map(function (r, i) { return r[n] / r[i]; });
  }
  function smallestEig(S) {                           // Jacobi eigen-decomposition of a symmetric 6x6; returns the eigenvector of the smallest eigenvalue
    var n = 6, a = S.map(function (r) { return r.slice(); }), V = [];
    for (var i = 0; i < n; i++) { V.push([]); for (var j = 0; j < n; j++) V[i].push(i === j ? 1 : 0); }
    for (var sweep = 0; sweep < 60; sweep++) {
      var off = 0; for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
      if (off < 1e-22) break;
      for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-30) continue;
        var th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (var k = 0; k < n; k++) { var akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (k = 0; k < n; k++) { var apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
        for (k = 0; k < n; k++) { var vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
      }
    }
    var m = 0; for (i = 1; i < n; i++) if (a[i][i] < a[m][m]) m = i;
    return V.map(function (r) { return r[m]; });
  }
  // the sign-free fit; columns are scaled so that the six unknowns are comparable (m/s vs rad/s)
  function fit(P) {
    if (P.length < 6) return null;
    var sc = [D.v_mag, D.v_mag, D.v_mag, D.w_mag, D.w_mag, D.w_mag];
    var As = P.map(function (p) { return p.A.map(function (row) { return row.map(function (v, k) { return v * sc[k]; }); }); });
    var S = [], i, j, k; for (i = 0; i < 6; i++) { S.push([0, 0, 0, 0, 0, 0]); }
    P.forEach(function (p, n) {                       // collinearity: b_perp^T A xi = 0, independent of the streak's sign
      var bp = [-p.d[1], p.d[0]], L = Math.hypot(p.d[0], p.d[1]) || 1, row = [];
      for (k = 0; k < 6; k++) row.push((bp[0] * As[n][0][k] + bp[1] * As[n][1][k]) / L);
      for (i = 0; i < 6; i++) for (j = 0; j < 6; j++) S[i][j] += row[i] * row[j];
    });
    var x = smallestEig(S), num = 0, den = 0;
    P.forEach(function (p, n) { var a = mv(As[n], x); num += Math.abs(p.d[0] * a[0] + p.d[1] * a[1]); den += a[0] * a[0] + a[1] * a[1]; });
    x = x.map(function (v) { return v * num / Math.max(den, 1e-12); });
    for (var it = 0; it < 20; it++) {                 // signs from the current estimate, then Huber-weighted least squares
      var N = [], b = [0, 0, 0, 0, 0, 0]; for (i = 0; i < 6; i++) N.push([0, 0, 0, 0, 0, 0]);
      P.forEach(function (p, n) {
        var a = mv(As[n], x), s = (p.d[0] * a[0] + p.d[1] * a[1]) >= 0 ? 1 : -1, r = Math.hypot(s * p.d[0] - a[0], s * p.d[1] - a[1]), w = r < 1.5 ? 1 : 1.5 / r;
        for (var c = 0; c < 2; c++) for (i = 0; i < 6; i++) { b[i] += w * As[n][c][i] * s * p.d[c]; for (j = 0; j < 6; j++) N[i][j] += w * As[n][c][i] * As[n][c][j]; }
      });
      for (i = 0; i < 6; i++) N[i][i] += 1e-9;
      var nx = solveN(N, b); if (!nx) break; x = nx;
    }
    return x.map(function (v, k) { return v * sc[k]; });
  }
  function err(est, gt) {                             // after the better global sign (unobservable from one frame)
    function e(s) { var v = 0, w = 0; for (var k = 0; k < 3; k++) { v += Math.pow(s * est[k] - gt[k], 2); w += Math.pow(s * est[k + 3] - gt[k + 3], 2); } return [Math.sqrt(v), Math.sqrt(w)]; }
    var a = e(1), b = e(-1), sc = function (q) { return q[0] / D.v_mag + q[1] / D.w_mag; };
    return sc(a) <= sc(b) ? { v: a[0], w: a[1], s: 1 } : { v: b[0], w: b[1], s: -1 };
  }

  function patches() {
    return fr.p.map(function (q, i) {
      var Z = opt.depth === 'plane' ? fr.zplane : q[4];
      var A = jac(fr.f, q[0] - fr.cx, q[1] - fr.cy, Z).map(function (row) { return row.map(function (v) { return v * fr.tau; }); });
      return { i: i, x: q[0], y: q[1], d: [q[2], q[3]], z: q[4], A: A, inl: q[6] };
    });
  }
  function active(all) {
    var r = rng(11), keep = opt.keep / 100;
    return all.filter(function (p) {
      var u = r();
      if (!on[p.i]) return false;
      if (opt.region === 'near' && p.z > 1.0) return false;
      if (opt.region === 'far' && p.z <= 1.0) return false;
      return u < keep;
    });
  }

  var last = null;
  function compute() {
    var all = patches(), act = active(all), est = fit(act);
    last = { all: all, act: act, est: est };
    draw(); readout();
  }
  function draw() {
    var W = cv.width, H = cv.height, s = W / fr.w;
    ctx.clearRect(0, 0, W, H);
    if (img.complete) ctx.drawImage(img, 0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 0, W, H);
    var actSet = {}; last.act.forEach(function (p) { actSet[p.i] = 1; });
    var n = Math.floor(last.all.length * Math.min(1, anim));
    last.all.slice(0, n).forEach(function (p) {
      var x = p.x * s, y = p.y * s;
      if (opt.robot) {
        var g = mv(p.A, fr.gt);
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 4 * s * 1.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x - g[0] * s / 2, y - g[1] * s / 2); ctx.lineTo(x + g[0] * s / 2, y + g[1] * s / 2); ctx.stroke();
      }
      var use = actSet[p.i];
      if (!use && !opt.rejected) return;
      ctx.strokeStyle = use ? '#0a84ff' : 'rgba(255,69,58,.85)'; ctx.lineWidth = 2.2 * s * 1.4;
      ctx.beginPath(); ctx.moveTo(x - p.d[0] * s / 2, y - p.d[1] * s / 2); ctx.lineTo(x + p.d[0] * s / 2, y + p.d[1] * s / 2); ctx.stroke();
    });
  }
  var NAMES = ['v<sub>x</sub>', 'v<sub>y</sub>', 'v<sub>z</sub>', 'ω<sub>x</sub>', 'ω<sub>y</sub>', 'ω<sub>z</sub>'];
  function readout() {
    var est = last.est, gt = fr.gt, ia = fr.iaai;
    var e = est ? err(est, gt) : null, ei = err(ia, gt);
    var se = e ? e.s : 1, si = ei.s;
    var sc = [1e3 / 150, 1e3 / 150, 1e3 / 150, 180 / Math.PI / 15, 180 / Math.PI / 15, 180 / Math.PI / 15];
    var lim = 1.2; gt.forEach(function (v, k) { lim = Math.max(lim, Math.abs(v * sc[k]) * 1.15); });
    var h = '';
    for (var k = 0; k < 6; k++) {
      var unit = k < 3 ? ' mm/s' : '°/s', f = k < 3 ? 1e3 : 180 / Math.PI;
      var bar = function (v, cls) { var w = Math.min(50, Math.abs(v * sc[k]) / lim * 50); return '<i class="' + cls + '" style="width:' + w.toFixed(1) + '%;' + (v >= 0 ? 'left:50%' : 'right:50%') + '"></i>'; };
      h += '<div class="rx-row"><b>' + NAMES[k] + '</b><div class="rx-track">' + bar(gt[k], 'g') + (est ? bar(se * est[k], 'o') : '') + bar(si * ia[k], 'p') + '</div>' +
           '<span>' + (gt[k] * f).toFixed(k < 3 ? 0 : 1) + unit + '<em>' + (est ? (se * est[k] * f).toFixed(k < 3 ? 0 : 1) : '—') + '</em></span></div>';
    }
    bars.innerHTML = h;
    stat.innerHTML = e ? '<div><b>' + (e.w * 180 / Math.PI).toFixed(2) + '°/s</b><span>ours, rotation error</span></div><div><b>' + (e.v * 1e3).toFixed(0) + ' mm/s</b><span>ours, speed error</span></div>' +
      '<div class="dim"><b>' + (ei.w * 180 / Math.PI).toFixed(2) + '°/s</b><span>Image as an IMU</span></div><div class="dim"><b>' + last.act.length + '</b><span>of ' + last.all.length + ' patches used</span></div>'
      : '<div><b>—</b><span>too few patches to solve</span></div>';
  }
  function load(i) {
    fr = D.frames[i]; on = fr.p.map(function (q) { return opt.ransac ? q[6] : 1; });          // RANSAC inliers from the project code, or every patch
    Array.prototype.forEach.call(chips.children, function (b, j) { b.classList.toggle('on', j === i); });
    root.querySelector('.rx-cap').textContent = fr.label + ' · ' + fr.shutter + ' s · ' + fr.blur + ' px of blur';
    img = new Image(); img.onload = function () { cv.width = 960; cv.height = Math.round(960 * fr.h / fr.w); compute(); play(); };
    img.src = 'assets/images/projects/blurtwist/' + fr.img;
  }
  function play() {
    cancelAnimationFrame(raf); if (REDUCED) { anim = 1; draw(); return; }
    var t0 = performance.now();
    (function step(t) { anim = Math.min(1, (t - t0) / 1100); draw(); if (anim < 1) raf = requestAnimationFrame(step); })(t0);
  }
  cv.addEventListener('click', function (ev) {      // click a patch to switch it off / on
    var r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * fr.w, y = (ev.clientY - r.top) / r.height * fr.h, best = -1, bd = 1e9;
    fr.p.forEach(function (q, i) { var d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = i; } });
    if (best >= 0 && bd < 70) { on[best] = on[best] ? 0 : 1; anim = 1; compute(); }
  });
  root.querySelectorAll('[data-opt]').forEach(function (el) {
    el.addEventListener(el.type === 'range' ? 'input' : 'click', function () {
      var k = el.getAttribute('data-opt'), v = el.type === 'range' ? +el.value : el.getAttribute('data-v');
      if (el.type === 'checkbox') v = el.checked;
      opt[k] = el.type === 'range' ? v : (el.type === 'checkbox' ? v : v);
      if (el.tagName === 'BUTTON') el.parentNode.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b === el); });
      if (k === 'keep') root.querySelector('[data-o=keep]').textContent = v + '%';
      if (k === 'ransac') { opt.ransac = (v === 'on'); on = fr.p.map(function (q) { return opt.ransac ? q[6] : 1; }); }
      anim = 1; compute();
    });
  });
  root.querySelector('.rx-reset').addEventListener('click', function () { on = fr.p.map(function (q) { return opt.ransac ? q[6] : 1; }); anim = 1; compute(); });
  fetch('assets/js/blurtwist_real.json').then(function (r) { return r.json(); }).then(function (d) {
    D = d;
    chips.innerHTML = D.frames.map(function (f, i) { return '<button>' + f.label + '</button>'; }).join('');
    Array.prototype.forEach.call(chips.children, function (b, i) { b.addEventListener('click', function () { load(i); }); });
    load(0);
  });
})();
