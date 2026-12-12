/*
 * HAF-BET engine
 * --------------
 * JavaScript port of the MATLAB/Octave codes
 *   HAF_BET_Main_Code.m   (concave surfaces, e.g. SBA-15, KIT-6, MCM-48)
 *   HAF_BET_Convex_Code.m (convex surfaces, e.g. spherical / rod-like particles)
 *
 * K. Hanifi, C. Falamaki, "Application of the Alinaghipour-Falamaki Theory to
 * Mesoporous Materials: Algorithm and Computational Code", Langmuir.
 * DOI: 10.1021/acs.langmuir.5c05120
 *
 * The port follows the original scripts step by step (same 1500-radius grid,
 * same BJH deconvolution, same R2-based choice of the C regression window,
 * same per-pore AF-BET regressions). Index variables below are 1-based so they
 * map one-to-one onto the MATLAB code; element [0] of every array is unused.
 *
 * Differences that do not change the result:
 *  - fsolve is replaced by an exact bisection on the (monotonic) Kelvin+Halsey
 *    equation.
 *  - In the AF-BET step only the rows of X that enter the regression (at most 5)
 *    are evaluated; MATLAB computes all 1499 rows but uses only X(1:Count, z).
 *  - The BJH part and the reconstructed isotherm VP do not depend on the
 *    curvature, so they are computed once and shared by both scenarios.
 *
 * No DOM access here: the engine can be used on its own (browser or Node).
 */
(function (root) {
  'use strict';

  // ---------------- Physical properties of nitrogen at 77 K ----------------
  var N2 = Object.freeze({
    Vm: 3.468e-5,    // m^3/mol            {Page 114 D.D.Do}
    gamma: 8.72e-3,  // N/m, surface tension of liquid N2 {Page 114 D.D.Do}
    theta: 0,        // contact angle (rad)
    R: 8.314,        // J/(mol K)
    T: 77,           // K
    a: 0.364         // kinetic diameter (nm)
  });
  var LEN = 1500;              // number of pore radii in the grid
  var GAS_TO_LIQUID = 0.001555; // cm3(STP) gas -> cm3 liquid N2

  // MATLAB-style linspace (last element is exactly b)
  function linspace(a, b, n) {
    var out = new Array(n);
    var step = (b - a) / (n - 1);
    for (var k = 0; k < n; k++) out[k] = a + k * step;
    out[n - 1] = b;
    return out;
  }

  // Solve  0.354*(5/ln(1/x))^(1/3) - K/ln(x) = rp  for x in (0,1)
  // (Halsey film thickness + Kelvin radius = pore radius). With L = ln(1/x) the
  // left side is strictly decreasing in L, so bisection on L is exact and robust.
  function solvePressureRatio(rp, K) {
    var g = function (L) { return 0.354 * Math.pow(5 / L, 1 / 3) + K / L - rp; };
    var lo = 1e-12, hi = 1;
    while (g(hi) > 0) hi *= 2;
    for (var it = 0; it < 300; it++) {
      var mid = 0.5 * (lo + hi);
      if (mid === lo || mid === hi) break;
      if (g(mid) > 0) lo = mid; else hi = mid;
    }
    return Math.exp(-0.5 * (lo + hi));
  }

  // ---------------- Pore grid (data independent, computed once) ----------------
  var gridCache = null;
  function buildGrid() {
    if (gridCache) return gridCache;
    var g = N2;
    var kel = 2e9 * g.Vm * g.gamma * Math.cos(g.theta);
    var K = kel / (g.R * g.T);
    var radii = linspace(1, 1.1, 7).slice(0, 6).concat(linspace(1.1, 25, LEN - 6));

    var P = new Float64Array(LEN + 1);     // roots(:,1)  pressure ratio of each radius
    var rad = new Float64Array(LEN + 1);   // roots(:,2)  pore radius (nm)
    var rbar = new Float64Array(LEN + 1);  // roots(:,3)  r_bar_p (nm), rbar[LEN] = 0
    var rk1 = new Float64Array(LEN + 1);   // r_k(:,1)
    var rkbar = new Float64Array(LEN + 1); // r_k(:,2)
    var t1 = new Float64Array(LEN + 1);    // t(:,1)  film thickness
    var dt = new Float64Array(LEN + 1);    // t(:,2)  delta t
    var tr = new Float64Array(LEN + 1);    // t_r
    var drp = new Float64Array(LEN + 1);   // delta_r_p

    for (var j = 1; j <= LEN; j++) {
      var r = radii[j - 1];
      var x = solvePressureRatio(r, K);
      P[j] = x;
      rad[j] = r;
      t1[j] = 0.354 * Math.pow(5 / Math.log(1 / x), 1 / 3);
      rk1[j] = -kel / (g.R * g.T * Math.log(x));
      if (j > 1) {
        rbar[j - 1] = (rad[j] + rad[j - 1]) / 2;
        rkbar[j - 1] = (rk1[j] + rk1[j - 1]) / 2;
        dt[j - 1] = t1[j] - t1[j - 1];
        tr[j - 1] = (t1[j - 1] + t1[j]) / 2;
        drp[j - 1] = rad[j] - rad[j - 1];
      }
    }

    var Rn = new Float64Array(LEN + 1);
    for (var i = 1; i <= LEN - 1; i++) {
      var q = rbar[i + 1] / (rkbar[i + 1] + dt[i]);
      Rn[i] = q * q;
    }

    gridCache = { P: P, rad: rad, rbar: rbar, dt: dt, tr: tr, drp: drp, Rn: Rn };
    return gridCache;
  }

  // BJH constant c(i,j) = (r_bar_p(j) - t_r(i)) / r_bar_p(j)
  function cij(G, i, j) { return (G.rbar[j] - G.tr[i]) / G.rbar[j]; }

  // Linear interpolation; NaN outside the data range (like interp1)
  function interp1(x, y, xi) {
    var n = x.length;
    if (!(xi >= x[0] && xi <= x[n - 1])) return NaN;
    var lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (x[mid] <= xi) lo = mid; else hi = mid;
    }
    if (xi === x[hi]) return y[hi];
    return y[lo] + (y[hi] - y[lo]) * (xi - x[lo]) / (x[hi] - x[lo]);
  }

  // First-order least squares: returns {slope, intercept, r2}
  function linfit(xs, ys) {
    var n = xs.length, mx = 0, my = 0, k;
    for (k = 0; k < n; k++) { mx += xs[k]; my += ys[k]; }
    mx /= n; my /= n;
    var sxx = 0, sxy = 0;
    for (k = 0; k < n; k++) {
      var dx = xs[k] - mx;
      sxx += dx * dx;
      sxy += dx * (ys[k] - my);
    }
    var slope = sxy / sxx;
    var intercept = my - slope * mx;
    var ssRes = 0, ssTot = 0;
    for (k = 0; k < n; k++) {
      var e = ys[k] - (slope * xs[k] + intercept);
      ssRes += e * e;
      var d = ys[k] - my;
      ssTot += d * d;
    }
    return { slope: slope, intercept: intercept, r2: 1 - ssRes / ssTot };
  }

  // ---------------- Input checks ----------------
  function prepareData(points) {
    if (!Array.isArray(points)) throw new Error('No data.');
    var rows = points
      .map(function (p) { return [Number(p[0]), Number(p[1])]; })
      .filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); });
    if (rows.length < 4) {
      throw new Error('Fewer than 4 numeric (P/P0, V) rows were found.');
    }
    rows.sort(function (a, b) { return a[0] - b[0]; });
    for (var k = 0; k < rows.length; k++) {
      if (!(rows[k][0] > 0 && rows[k][0] < 1)) {
        throw new Error('Relative pressure P/P0 must be between 0 and 1 (found ' + rows[k][0] + ').');
      }
      if (!(rows[k][1] > 0)) {
        throw new Error('Adsorbed volume must be positive (found ' + rows[k][1] + ' at P/P0 = ' + rows[k][0] + ').');
      }
      if (k > 0 && rows[k][0] === rows[k - 1][0]) {
        throw new Error('Duplicate P/P0 value ' + rows[k][0] + '. Each pressure ratio must appear once.');
      }
    }
    var x = rows.map(function (p) { return p[0]; });
    var V = rows.map(function (p) { return p[1]; });

    var G = buildGrid();
    var pMin = G.P[1], pMax = G.P[LEN];
    if (x[0] > pMin) {
      throw new Error('The isotherm must start at or below P/P0 = ' + pMin.toFixed(4) +
        ' (lowest point found: ' + x[0] + '). At least one point below 0.08 is required.');
    }
    if (x[x.length - 1] < pMax) {
      throw new Error('The isotherm must reach at least P/P0 = ' + pMax.toFixed(4) +
        ' (highest point found: ' + x[x.length - 1] + '). At least one point above 0.965 is required.');
    }
    var inWindow = x.some(function (v) { return v > 0.08 && v < 0.16; });
    if (!inWindow) {
      throw new Error('At least one point with 0.08 < P/P0 < 0.16 is required for the C regression.');
    }
    var warnings = [];
    if (!(x[0] < 0.08)) warnings.push('No point below P/P0 = 0.08 (recommended).');
    if (!(x[x.length - 1] >= 0.965)) warnings.push('No point at or above P/P0 = 0.965 (recommended).');
    return { x: x, V: V, warnings: warnings };
  }

  // ---------------- Shared part: BJH + reconstructed isotherm ----------------
  function computeShared(x, V) {
    var G = buildGrid();
    var i, j, k, s;

    // linear interpolation of the isotherm at the grid pressures
    var V5 = new Float64Array(LEN + 1);
    for (j = 1; j <= LEN; j++) V5[j] = interp1(x, V, G.P[j]) * GAS_TO_LIQUID;
    var dV = new Float64Array(LEN + 1); // roots(:,6) liquid delta V (cm3/g)
    for (i = 2; i <= LEN; i++) dV[i - 1] = V5[i] - V5[i - 1];

    // BJH, from the largest pore to the smallest
    var Vp = new Float64Array(LEN + 1);
    var Ap = new Float64Array(LEN + 1);
    for (k = LEN - 1; k >= 2; k--) {
      var Ac = 0;
      for (s = k + 1; s <= LEN - 1; s++) Ac += Ap[s] * cij(G, k, s);
      var prod1 = dV[k - 1] * G.Rn[k - 1];
      var prod2 = G.Rn[k - 1] * G.dt[k - 1] * Ac * 1e-3;
      Vp[k] = prod1 - prod2;
      Ap[k] = 2 * Vp[k] / G.rbar[k] * 1e3;
    }

    var sumVp = 0, sumF = 0, num = 0, bjhArea = 0;
    for (j = 1; j <= LEN; j++) { sumVp += Vp[j]; bjhArea += Ap[j]; }
    for (j = 1; j <= LEN; j++) {
      var f = Vp[j] / sumVp;
      sumF += f;
      num += 2 * G.rbar[j] * f;
    }
    var d = num / sumF; // average pore diameter (nm)

    // Reconstructed isotherm VP(q, p), needed only for q = 1..min(5, p-1)
    var VP = new Array(LEN + 1);
    for (var p = 3; p <= LEN - 1; p++) {
      var count = p > 5 ? 5 : p - 1;
      var S1 = 0;
      for (s = p + 1; s <= LEN - 1; s++) S1 += Ap[s] * cij(G, p - 1, s);
      var base = Vp[p] - dV[p - 1] + 1e-3 * S1 * G.dt[p - 1];
      var col = new Float64Array(count + 1);
      var S2 = 0;
      for (k = p - 2; k >= 1; k--) {
        S2 += cij(G, k, p) * G.dt[k];
        if (k <= count) col[k] = base - 1e-3 * Ap[p] * S2;
      }
      if (count >= p - 1) col[p - 1] = base; // q = p-1: empty sum
      VP[p] = col;
    }

    return { G: G, d: d, VP: VP, totalPoreVolume: sumVp, bjhSSA: bjhArea };
  }

  // ---------------- C parameter (sgn = -1 concave, +1 convex) ----------------
  function computeC(x, V, d, sgn) {
    var r = d / 2 / N2.a;
    var R2 = [NaN, 0.99];
    var C = [NaN, 0];
    var fits = [];
    var n = x.length, m = 2; // 1-based m, as in MATLAB
    var Yall = x.map(function (xi, k) { return (2 * r + sgn) * xi / (2 * V[k]); });
    while (m <= n && x[m - 1] < 0.16) {
      var fit = linfit(x.slice(0, m), Yall.slice(0, m));
      fits[m] = fit;
      R2[m] = fit.r2;
      C[m] = fit.slope / fit.intercept * ((r + sgn) / r);
      m++;
    }
    var len = Math.max(20, m - 1);
    for (var z = 1; z <= len; z++) {
      if (R2[z] === undefined) R2[z] = 0;
      if (C[z] === undefined) C[z] = 0;
    }
    var k0 = 1;
    while (k0 <= n && !(x[k0 - 1] > 0.08)) k0++;
    var best = -Infinity;
    for (z = k0; z <= len; z++) if (R2[z] > best) best = R2[z];
    var idx = 1;
    while (idx <= len && R2[idx] !== best) idx++;
    // data behind MATLAB's figure(2): points 1..idx and the fitted line
    var regression = fits[idx] ? {
      x: x.slice(0, idx),
      y: Yall.slice(0, idx),
      slope: fits[idx].slope,
      intercept: fits[idx].intercept
    } : null;
    return { C: C[idx], R2: R2[idx], pointsUsed: idx, regression: regression };
  }

  // ---------------- AF-BET in each pore ----------------
  function computeSSA(shared, Cp, sgn) {
    var G = shared.G, VP = shared.VP;
    var acm = N2.a * 1e-7;
    var total = 0;
    for (var z = 3; z <= LEN - 1; z++) {
      var Rcm = G.rbar[z] * 1e-7;
      var nz = Math.floor(Rcm / acm);
      var count = z > 5 ? 5 : z - 1;
      var xs = [], ys = [];
      for (var j = 1; j <= count; j++) {
        var pj = G.P[j], A = 0, B = 0;
        for (var i = 1; i <= nz; i++) {
          var pw = Math.pow(pj, i);
          var den = Rcm + sgn * i * acm;
          A += (2 * acm * Rcm * i + sgn * i * i * acm * acm) * pw / den;
          B += Rcm * pw / den;
        }
        xs.push(Cp * A / (2 * (1 + Cp * B))); // cm
        ys.push(VP[z][j]);
      }
      total += linfit(xs, ys).slope / 1e4; // m2/g
    }
    return total;
  }

  /**
   * Run HAF-BET on a desorption isotherm.
   * @param {Array<[number, number]>} points  [P/P0, V (cm3/g STP)] pairs
   * @returns {{concave:{SSA:number,C:number,R2:number,pointsUsed:number},
   *            convex:{SSA:number,C:number,R2:number,pointsUsed:number},
   *            nPoints:number, range:[number,number], warnings:string[],
   *            diagnostics:{d:number,totalPoreVolume:number,bjhSSA:number}}}
   */
  function run(points) {
    var data = prepareData(points);
    var shared = computeShared(data.x, data.V);
    var out = {
      nPoints: data.x.length,
      range: [data.x[0], data.x[data.x.length - 1]],
      warnings: data.warnings,
      diagnostics: { d: shared.d, totalPoreVolume: shared.totalPoreVolume, bjhSSA: shared.bjhSSA }
    };
    [['concave', -1], ['convex', 1]].forEach(function (sc) {
      var c = computeC(data.x, data.V, shared.d, sc[1]);
      out[sc[0]] = {
        SSA: computeSSA(shared, c.C, sc[1]), C: c.C, R2: c.R2,
        pointsUsed: c.pointsUsed, regression: c.regression
      };
    });
    return out;
  }

  var api = Object.freeze({ run: run, N2: N2, LEN: LEN, _grid: buildGrid });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HAFBET = api;
})(typeof self !== 'undefined' ? self : this);
