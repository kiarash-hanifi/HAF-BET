(function () {
  'use strict';

  // Example: the same desorption isotherm as the downloadable assets/test.xlsx
  var EXAMPLE = [
    [0.027, 144.3237], [0.044, 159.6101], [0.055, 166.4015], [0.075, 178.3034], [0.098, 186.7759],
    [0.122, 196.9742], [0.150, 203.7657], [0.201, 219.0520], [0.253, 232.6349], [0.276, 239.4263],
    [0.302, 246.2178], [0.354, 258.0972], [0.391, 268.2956], [0.409, 273.3836], [0.492, 305.6373],
    [0.530, 322.6271], [0.605, 368.4637], [0.620, 395.6519], [0.628, 422.8177], [0.631, 451.6869],
    [0.636, 482.2372], [0.639, 512.8099], [0.643, 543.3602], [0.698, 612.9781], [0.780, 618.0885],
    [0.827, 621.4730], [0.879, 623.1764], [0.938, 624.8799], [0.965, 626.5834]
  ];

  var $ = function (id) { return document.getElementById(id); };
  var input = $('file-input'), drop = $('dropzone'), status = $('status');
  var results = $('results'), empty = $('results-empty');

  function setStatus(text, kind) {
    status.textContent = text;
    status.className = 'status' + (kind ? ' ' + kind : '');
  }

  function fmt(v, digits) {
    return isFinite(v) ? v.toFixed(digits) : 'n/a';
  }

  function showResults(visible) {
    results.hidden = !visible;
    empty.hidden = visible;
  }

  function fill(prefix, sc, yLabel) {
    $(prefix + '-ssa').textContent = fmt(sc.SSA, 2);
    $(prefix + '-c').textContent = fmt(sc.C, 2);
    $(prefix + '-r2').textContent = fmt(sc.R2, 5);
    HAFPlot.drawRegression($(prefix + '-plot'), sc.regression, yLabel);
    var reg = sc.regression;
    $(prefix + '-cap').textContent = reg
      ? 'Linear regression used to calculate C (' + reg.x.length + ' lowest-pressure points).'
      : '';
  }

  function process(rows, label) {
    showResults(false);
    setStatus('Computing…', 'busy');
    // let the status paint before the (short) computation
    setTimeout(function () {
      try {
        var res = HAFBET.run(rows);
        var msg = label + ': ' + res.nPoints + ' points, P/P₀ from ' + res.range[0] + ' to ' + res.range[1] + '.';
        if (res.warnings.length) msg += ' Note: ' + res.warnings.join(' ');
        setStatus(msg, res.warnings.length ? 'warn' : 'ok');
        showResults(true);
        fill('cc', res.concave, '(2r − 1)x / 2V');
        fill('cv', res.convex, '(2r + 1)x / 2V');
        if (results.getBoundingClientRect().top > window.innerHeight) {
          results.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } catch (e) {
        setStatus(e.message, 'error');
      }
    }, 30);
  }

  function handleFile(file) {
    if (!file) return;
    setStatus('Reading ' + file.name + '…', 'busy');
    IsothermFile.read(file).then(function (rows) {
      if (!rows.length) throw new Error('No numeric data found in the first two columns of ' + file.name + '.');
      process(rows, file.name);
    }).catch(function (e) {
      showResults(false);
      setStatus(e.message, 'error');
    });
  }

  input.addEventListener('change', function () {
    handleFile(input.files[0]);
    input.value = '';
  });

  ['dragenter', 'dragover'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
  });
  drop.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  // stop the browser from opening files dropped outside the drop zone
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  $('example-btn').addEventListener('click', function () { process(EXAMPLE, 'Example isotherm'); });
})();
