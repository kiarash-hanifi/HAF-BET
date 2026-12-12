/*
 * Regression plot for the C calculation: the web version of figure(2) in the
 * MATLAB/Octave code (data as open circles 'or', fitted line dashed '--b').
 * Pure SVG, colours come from CSS classes so light/dark themes both work.
 */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var W = 560, H = 340;
  var M = { l: 78, r: 18, t: 16, b: 54 };

  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function niceStep(span, count) {
    var raw = span / count;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / mag;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  }

  function axis(min, max, count) {
    if (min === max) { var p = Math.abs(min) * 0.1 || 1; min -= p; max += p; }
    var pad = (max - min) * 0.06;
    min -= pad; max += pad;
    var step = niceStep(max - min, count);
    var lo = Math.floor(min / step) * step;
    var hi = Math.ceil(max / step) * step;
    var ticks = [];
    for (var v = lo; v <= hi + step * 1e-9; v += step) ticks.push(+v.toPrecision(12));
    var decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (step / Math.pow(10, Math.floor(Math.log10(step))) === 2.5 ? 1 : 0));
    return { min: lo, max: hi, ticks: ticks, decimals: decimals };
  }

  function sub(text, parent, x, y, attrs) {
    // text with a simple "_0" subscript / "^2" superscript markup
    var t = el('text', Object.assign({ x: x, y: y }, attrs || {}), parent);
    var parts = text.split(/([_^]\{[^}]*\})/);
    parts.forEach(function (p) {
      if (!p) return;
      var m = /^([_^])\{([^}]*)\}$/.exec(p);
      if (m) {
        var s = el('tspan', { 'baseline-shift': m[1] === '_' ? 'sub' : 'super', 'font-size': '75%' }, t);
        s.textContent = m[2];
      } else {
        var s2 = el('tspan', {}, t);
        s2.textContent = p;
      }
    });
    return t;
  }

  /**
   * @param {HTMLElement} box
   * @param {{x:number[], y:number[], slope:number, intercept:number}} reg
   * @param {string} yLabel  e.g. '(2r − 1)x / 2V'
   */
  function drawRegression(box, reg, yLabel) {
    box.textContent = '';
    if (!reg || reg.x.length < 2) {
      var p = document.createElement('p');
      p.className = 'plot-empty';
      p.textContent = 'Not enough points for a regression plot.';
      box.appendChild(p);
      return;
    }
    var xs = reg.x, ys = reg.y;
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var f0 = reg.slope * x0 + reg.intercept, f1 = reg.slope * x1 + reg.intercept;
    var ax = axis(x0, x1, 5);
    var ay = axis(Math.min(Math.min.apply(null, ys), f0, f1), Math.max(Math.max.apply(null, ys), f0, f1), 5);

    var pw = W - M.l - M.r, ph = H - M.t - M.b;
    var sx = function (v) { return M.l + (v - ax.min) / (ax.max - ax.min) * pw; };
    var sy = function (v) { return M.t + ph - (v - ay.min) / (ay.max - ay.min) * ph; };

    var svg = el('svg', {
      viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img',
      'aria-label': 'Linear regression of ' + yLabel + ' against x for ' + xs.length + ' points'
    }, box);

    // grid + ticks
    var g = el('g', {}, svg);
    ax.ticks.forEach(function (t) {
      var X = sx(t);
      el('line', { x1: X, x2: X, y1: M.t, y2: M.t + ph, class: 'grid' }, g);
      var lab = el('text', { x: X, y: M.t + ph + 20, class: 'tick', 'text-anchor': 'middle' }, g);
      lab.textContent = t.toFixed(ax.decimals);
    });
    ay.ticks.forEach(function (t) {
      var Y = sy(t);
      el('line', { x1: M.l, x2: M.l + pw, y1: Y, y2: Y, class: 'grid' }, g);
      var lab = el('text', { x: M.l - 8, y: Y + 4, class: 'tick', 'text-anchor': 'end' }, g);
      lab.textContent = t.toFixed(ay.decimals);
    });
    el('rect', { x: M.l, y: M.t, width: pw, height: ph, class: 'frame' }, svg);

    // fitted line over the data range (as in MATLAB)
    el('line', { x1: sx(x0), y1: sy(f0), x2: sx(x1), y2: sy(f1), class: 'fit' }, svg);
    // data
    xs.forEach(function (x, i) {
      el('circle', { cx: sx(x), cy: sy(ys[i]), r: 5, class: 'pt' }, svg);
    });

    // axis labels
    sub('x (P/P_{0})', svg, M.l + pw / 2, H - 10, { class: 'axis-label', 'text-anchor': 'middle' });
    var yl = el('text', {
      x: 0, y: 0, class: 'axis-label', 'text-anchor': 'middle',
      transform: 'translate(18 ' + (M.t + ph / 2) + ') rotate(-90)'
    }, svg);
    yl.textContent = yLabel;

    // legend
    var lg = el('g', { transform: 'translate(' + (M.l + 12) + ' ' + (M.t + 12) + ')' }, svg);
    el('rect', { x: -6, y: -9, width: 118, height: 44, rx: 4, class: 'legend-bg' }, lg);
    el('circle', { cx: 8, cy: 0, r: 4.5, class: 'pt' }, lg);
    el('text', { x: 22, y: 4, class: 'legend' }, lg).textContent = 'Data';
    el('line', { x1: 0, y1: 22, x2: 16, y2: 22, class: 'fit' }, lg);
    el('text', { x: 22, y: 26, class: 'legend' }, lg).textContent = 'Linear fit';
  }

  root.HAFPlot = Object.freeze({ drawRegression: drawRegression });
})(typeof self !== 'undefined' ? self : this);
