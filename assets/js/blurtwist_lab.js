/* BlurTwist project page: the lab, simulated.
   The real scene the robot photographed (a sharp photo at rest and the depth from the robot's own stereo pair) is moved
   by the camera twist the visitor sets: every pixel is back-projected with its depth, moved through the exposure and
   re-projected, and the samples are averaged (Eq. 1 of the report). The page then runs the method on that blurred
   frame, in the browser: the cepstrum of each 64 px patch gives a blur vector, and the sign-free fit recovers the six
   numbers. No dependencies. */
(function () {
  'use strict';
  var root = document.getElementById('bt-sim');
  if (!root) return;
  var cv = root.querySelector('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  var out = root.querySelector('.sm-out'), note = root.querySelector('.sm-note');
  var L = null, RGB = null, Z = null, W = 0, H = 0, busy = false, pend = false;
  var SH = [1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4];
  var st = { vx: 0, vy: 0, vz: 0, wx: 0, wy: 12, wz: 0, sh: 3, show: true };

  function loadImg(src) { return new Promise(function (res) { var i = new Image(); i.onload = function () { res(i); }; i.src = src; }); }
  Promise.all([fetch('assets/js/blurtwist_lab.json').then(function (r) { return r.json(); }),
               loadImg('assets/images/projects/blurtwist/lab_rest.jpg'), loadImg('assets/images/projects/blurtwist/lab_depth.png')]).then(function (a) {
    L = a[0]; W = L.w; H = L.h; cv.width = W; cv.height = H;
    var c2 = document.createElement('canvas'); c2.width = W; c2.height = H; var x2 = c2.getContext('2d');
    x2.drawImage(a[1], 0, 0, W, H); var d = x2.getImageData(0, 0, W, H).data;
    RGB = new Float32Array(W * H * 3); for (var i = 0; i < W * H; i++) for (var k = 0; k < 3; k++) RGB[3 * i + k] = Math.pow(d[4 * i + k] / 255, 2.2);
    x2.clearRect(0, 0, W, H); x2.drawImage(a[2], 0, 0, W, H); d = x2.getImageData(0, 0, W, H).data;
    Z = new Float32Array(W * H); for (i = 0; i < W * H; i++) Z[i] = (d[4 * i] * 256 + d[4 * i + 1]) / 1000;
    run();
  });

  /* ---------- image formation: average the re-projected frame over the exposure ---------- */
  function blurFrame(xi, tau) {
    var N = 14, acc = new Float32Array(W * H * 3), f = L.f, cx = L.cx, cy = L.cy;
    var v = xi.slice(0, 3), w = xi.slice(3);
    for (var s = 0; s < N; s++) {
      var t = (s + 0.5) / N * tau - tau / 2;
      for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
        var i = y * W + x, z = Z[i], X = (x - cx) * z / f, Y = (y - cy) * z / f;
        // first-order rigid motion of the camera by (v, w) for time t: scene point in the moved camera frame
        var Xn = X - t * (v[0] + w[1] * z - w[2] * Y), Yn = Y - t * (v[1] + w[2] * X - w[0] * z), Zn = z - t * (v[2] + w[0] * Y - w[1] * X);
        var u = f * Xn / Zn + cx, q = f * Yn / Zn + cy;
        // backward warp approximation: sample the rest frame where this pixel's content came from
        var su = 2 * x - u, sq = 2 * y - q;
        var x0 = Math.floor(su), y0 = Math.floor(sq), ax = su - x0, ay = sq - y0;
        if (x0 < 0) { x0 = 0; ax = 0; } if (y0 < 0) { y0 = 0; ay = 0; } if (x0 > W - 2) { x0 = W - 2; ax = 1; } if (y0 > H - 2) { y0 = H - 2; ay = 1; }
        var j = y0 * W + x0;
        for (var k = 0; k < 3; k++) {
          var a = RGB[3 * j + k], b = RGB[3 * (j + 1) + k], c = RGB[3 * (j + W) + k], e = RGB[3 * (j + W + 1) + k];
          acc[3 * i + k] += (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + e * ax) * ay;
        }
      }
    }
    for (var n = 0; n < acc.length; n++) acc[n] /= N;
    var r = new Uint32Array(1); for (n = 0; n < acc.length; n += 3) {                 // a little sensor noise, fixed seed
      r[0] = (n * 2654435761) >>> 0; var g = ((r[0] >>> 8) / 16777216 - 0.5) * 0.012; acc[n] += g; acc[n + 1] += g; acc[n + 2] += g; }
    return acc;
  }

  /* ---------- measurement: cepstrum of each patch (64 px, stride 48) ---------- */
  var P = 64;
  function fft(re, im, inv) {                                // in-place radix-2, length P
    var n = re.length;
    for (var i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) { var cr = 1, ci = 0;
        for (var k = 0; k < len / 2; k++) { var a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
    }
    if (inv) for (i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  function fft2(re, im, inv) {
    var row = new Float64Array(P), rowi = new Float64Array(P), r, c;
    for (r = 0; r < P; r++) { for (c = 0; c < P; c++) { row[c] = re[r * P + c]; rowi[c] = im[r * P + c]; } fft(row, rowi, inv); for (c = 0; c < P; c++) { re[r * P + c] = row[c]; im[r * P + c] = rowi[c]; } }
    for (c = 0; c < P; c++) { for (r = 0; r < P; r++) { row[r] = re[r * P + c]; rowi[r] = im[r * P + c]; } fft(row, rowi, inv); for (r = 0; r < P; r++) { re[r * P + c] = row[r]; im[r * P + c] = rowi[r]; } }
  }
  var HANN = new Float64Array(P); for (var hh = 0; hh < P; hh++) HANN[hh] = 0.5 - 0.5 * Math.cos(2 * Math.PI * hh / (P - 1));
  function measure(img) {
    var obs = [];
    for (var y0 = 8; y0 + P <= H - 8; y0 += 48) for (var x0 = 8; x0 + P <= W - 8; x0 += 48) {
      var re = new Float64Array(P * P), im = new Float64Array(P * P), mean = 0, sd = 0, i, j;
      for (i = 0; i < P; i++) for (j = 0; j < P; j++) { var q = 3 * ((y0 + i) * W + x0 + j), g = (img[q] + img[q + 1] + img[q + 2]) / 3; re[i * P + j] = g; mean += g; }
      mean /= P * P; for (i = 0; i < P * P; i++) { re[i] -= mean; sd += re[i] * re[i]; } if (Math.sqrt(sd / (P * P)) < 0.004) continue;
      for (i = 0; i < P; i++) for (j = 0; j < P; j++) re[i * P + j] *= HANN[i] * HANN[j];
      fft2(re, im, false);
      var pw = 0; for (i = 0; i < P * P; i++) { var p2 = re[i] * re[i] + im[i] * im[i]; re[i] = p2; pw += p2; }
      pw = pw / (P * P) * 1e-3 + 1e-20; for (i = 0; i < P * P; i++) { re[i] = Math.log(re[i] + pw); im[i] = 0; }
      fft2(re, im, true);
      var best = 1e9, bx = 0, by = 0, vals = [];
      for (i = -P / 2 + 1; i < P / 2; i++) for (j = -P / 2 + 1; j < P / 2; j++) {
        var rr = Math.hypot(i, j); if (rr < 2.5 || rr > 0.45 * P || (i < 0 || (i === 0 && j <= 0))) continue;
        var C = re[((i + P) % P) * P + (j + P) % P]; vals.push(C); if (C < best) { best = C; bx = j; by = i; }
      }
      vals.sort(function (a, b) { return a - b; }); var med = vals[vals.length >> 1], mad = 0;
      var dev = vals.map(function (v) { return Math.abs(v - med); }).sort(function (a, b) { return a - b; }); mad = 1.4826 * dev[dev.length >> 1] + 1e-12;
      if ((med - best) / mad < 6) continue;
      var cxp = x0 + P / 2 - 0.5, cyp = y0 + P / 2 - 0.5, zp = Z[Math.round(cyp) * W + Math.round(cxp)];
      obs.push({ x: cxp, y: cyp, d: [bx, by], z: zp });
    }
    return obs;
  }

  /* ---------- the sign-free fit (same as the real-photo explorer) ---------- */
  function jac(f, x, y, z) { return [[-f / z, 0, x / z, x * y / f, -(f + x * x / f), y], [0, -f / z, y / z, f + y * y / f, -x * y / f, -x]]; }
  function mv(A, xi) { var a = 0, b = 0; for (var k = 0; k < 6; k++) { a += A[0][k] * xi[k]; b += A[1][k] * xi[k]; } return [a, b]; }
  function solveN(M, v) { var n = v.length, A = M.map(function (r, i) { return r.concat([v[i]]); });
    for (var c = 0; c < n; c++) { var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; var t = A[c]; A[c] = A[p]; A[p] = t; if (Math.abs(A[c][c]) < 1e-15) return null;
      for (r = 0; r < n; r++) if (r !== c) { var q = A[r][c] / A[c][c]; for (var k = c; k <= n; k++) A[r][k] -= q * A[c][k]; } } return A.map(function (r, i) { return r[n] / r[i]; }); }
  function smallestEig(S) { var n = 6, a = S.map(function (r) { return r.slice(); }), V = [], i, j;
    for (i = 0; i < n; i++) { V.push([]); for (j = 0; j < n; j++) V[i].push(i === j ? 1 : 0); }
    for (var sw = 0; sw < 60; sw++) { var off = 0; for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) off += a[i][j] * a[i][j]; if (off < 1e-22) break;
      for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) { if (Math.abs(a[p][q]) < 1e-30) continue;
        var th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c, k;
        for (k = 0; k < n; k++) { var kp = a[k][p], kq = a[k][q]; a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq; }
        for (k = 0; k < n; k++) { var pk = a[p][k], qk = a[q][k]; a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk; }
        for (k = 0; k < n; k++) { var vp = V[k][p], vq = V[k][q]; V[k][p] = c * vp - s * vq; V[k][q] = s * vp + c * vq; } } }
    var m = 0; for (i = 1; i < n; i++) if (a[i][i] < a[m][m]) m = i; return V.map(function (r) { return r[m]; }); }
  function fit(obs, tau) {
    if (obs.length < 8) return null;
    var sc = [0.15, 0.15, 0.15, 0.26, 0.26, 0.26], i, j, k;
    var P_ = obs.map(function (o) { return { d: o.d, A: jac(L.f, o.x - L.cx, o.y - L.cy, o.z).map(function (r) { return r.map(function (v, k2) { return v * tau * sc[k2]; }); }) }; });
    var S = []; for (i = 0; i < 6; i++) S.push([0, 0, 0, 0, 0, 0]);
    P_.forEach(function (p) { var bp = [-p.d[1], p.d[0]], Ln = Math.hypot(p.d[0], p.d[1]) || 1, row = [];
      for (k = 0; k < 6; k++) row.push((bp[0] * p.A[0][k] + bp[1] * p.A[1][k]) / Ln); for (i = 0; i < 6; i++) for (j = 0; j < 6; j++) S[i][j] += row[i] * row[j]; });
    var x = smallestEig(S), num = 0, den = 0;
    P_.forEach(function (p) { var a = mv(p.A, x); num += Math.abs(p.d[0] * a[0] + p.d[1] * a[1]); den += a[0] * a[0] + a[1] * a[1]; });
    x = x.map(function (v) { return v * num / Math.max(den, 1e-12); });
    for (var it = 0; it < 25; it++) { var N = [], b = [0, 0, 0, 0, 0, 0]; for (i = 0; i < 6; i++) N.push([0, 0, 0, 0, 0, 0]);
      P_.forEach(function (p) { var a = mv(p.A, x), s = (p.d[0] * a[0] + p.d[1] * a[1]) >= 0 ? 1 : -1, r = Math.hypot(s * p.d[0] - a[0], s * p.d[1] - a[1]), w = r < 1.5 ? 1 : 1.5 / r;
        for (var c = 0; c < 2; c++) for (i = 0; i < 6; i++) { b[i] += w * p.A[c][i] * s * p.d[c]; for (j = 0; j < 6; j++) N[i][j] += w * p.A[c][i] * p.A[c][j]; } });
      for (i = 0; i < 6; i++) N[i][i] += 1e-9; var nx = solveN(N, b); if (!nx) break; x = nx; }
    return x.map(function (v, k2) { return v * sc[k2]; });
  }

  /* ---------- page ---------- */
  var NAMES = ['v<sub>x</sub>', 'v<sub>y</sub>', 'v<sub>z</sub>', 'ω<sub>x</sub>', 'ω<sub>y</sub>', 'ω<sub>z</sub>'];
  function run() {
    if (!L) return; if (busy) { pend = true; return; } busy = true; note.textContent = 'rendering the exposure and reading the streaks…';
    setTimeout(function () {
      var tau = SH[st.sh], D2R = Math.PI / 180;
      var xi = [st.vx / 100, st.vy / 100, st.vz / 100, st.wx * D2R, st.wy * D2R, st.wz * D2R];
      var img = blurFrame(xi, tau), obs = measure(img), est = fit(obs, tau);
      var id = ctx.createImageData(W, H), dd = id.data;
      for (var i = 0; i < W * H; i++) for (var k = 0; k < 3; k++) dd[4 * i + k] = Math.max(0, Math.min(255, 255 * Math.pow(Math.max(img[3 * i + k], 0), 1 / 2.2)));
      for (i = 0; i < W * H; i++) dd[4 * i + 3] = 255;
      ctx.putImageData(id, 0, 0);
      if (st.show) obs.forEach(function (o) { ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(o.x - o.d[0] / 2, o.y - o.d[1] / 2); ctx.lineTo(o.x + o.d[0] / 2, o.y + o.d[1] / 2); ctx.stroke(); });
      var sgn = 1; if (est) { var e1 = 0, e2 = 0; for (k = 0; k < 6; k++) { e1 += Math.pow(est[k] - xi[k], 2) / (k < 3 ? 0.0225 : 0.068); e2 += Math.pow(-est[k] - xi[k], 2) / (k < 3 ? 0.0225 : 0.068); } sgn = e1 <= e2 ? 1 : -1; }
      var h = '<div class="sm-grid"><em></em><em>you set</em><em>read from the blur</em>';
      for (k = 0; k < 6; k++) { var f = k < 3 ? 100 : 1 / D2R, u = k < 3 ? ' cm/s' : '°/s';
        h += '<b>' + NAMES[k] + '</b><span>' + (xi[k] * f).toFixed(0) + u + '</span><span class="e">' + (est ? (sgn * est[k] * f).toFixed(k < 3 ? 0 : 1) + u : '—') + '</span>'; }
      h += '</div>';
      var bl = obs.length ? obs.reduce(function (a, o) { return a + Math.hypot(o.d[0], o.d[1]); }, 0) / obs.length * 2 : 0;
      out.innerHTML = h;
      note.textContent = obs.length + ' patches read · median streak ' + bl.toFixed(0) + ' px at working size' + (bl < 5 ? ' · too short to read: use a longer shutter' : (bl > 35 ? ' · too long: use a shorter shutter' : ''));
      busy = false; if (pend) { pend = false; run(); }
    }, 30);
  }
  var tmr = 0;
  root.querySelectorAll('input[type=range]').forEach(function (el) {
    el.addEventListener('input', function () { st[el.dataset.k] = +el.value; var o = root.querySelector('[data-o=' + el.dataset.k + ']');
      if (o) o.textContent = el.dataset.k === 'sh' ? '1/' + Math.round(1 / SH[+el.value]) + ' s' : el.value;
      root.querySelectorAll('.sm-presets button').forEach(function (b) { b.classList.remove('on'); }); clearTimeout(tmr); tmr = setTimeout(run, 120); });
  });
  var PRE = { pan: { wy: 12 }, tilt: { wx: 12 }, roll: { wz: 14 }, truck: { vx: 15 }, dolly: { vz: 15 }, mixed: { vx: 10, vy: 8, wx: -8, wy: 6 } };
  root.querySelectorAll('.sm-presets button').forEach(function (b) {
    b.addEventListener('click', function () { var p = PRE[b.dataset.p]; ['vx', 'vy', 'vz', 'wx', 'wy', 'wz'].forEach(function (k) { st[k] = p[k] || 0; var el = root.querySelector('input[data-k=' + k + ']'); if (el) el.value = st[k]; var o = root.querySelector('[data-o=' + k + ']'); if (o) o.textContent = st[k]; });
      root.querySelectorAll('.sm-presets button').forEach(function (x) { x.classList.toggle('on', x === b); }); run(); });
  });
  var chk = root.querySelector('input[data-show]'); if (chk) chk.addEventListener('change', function () { st.show = chk.checked; run(); });
})();
