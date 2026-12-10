/*
 * Minimal, dependency-free reader for isotherm files.
 *   .xlsx  : unzipped with the browser's built-in DecompressionStream, first
 *            worksheet parsed with DOMParser (XML only, no scripts executed).
 *   .csv / .txt : comma, semicolon, tab or whitespace separated.
 * Returns rows of [P/P0, V]; non-numeric rows (headers, notes) are skipped.
 * Only the first two columns (A and B) are used.
 */
(function (root) {
  'use strict';

  var MAX_FILE_BYTES = 10 * 1024 * 1024;   // 10 MB upload limit
  var MAX_ENTRY_BYTES = 50 * 1024 * 1024;  // guard against zip bombs

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  // ---------------- ZIP ----------------
  function readZipDirectory(bytes) {
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This does not look like a valid .xlsx file.');
    var count = u16(bytes, eocd + 10);
    var off = u32(bytes, eocd + 16);
    var entries = {};
    var dec = new TextDecoder('utf-8');
    for (var n = 0; n < count; n++) {
      if (u32(bytes, off) !== 0x02014b50) throw new Error('Corrupted .xlsx file.');
      var method = u16(bytes, off + 10);
      var csize = u32(bytes, off + 20);
      var usize = u32(bytes, off + 24);
      var nlen = u16(bytes, off + 28);
      var elen = u16(bytes, off + 30);
      var clen = u16(bytes, off + 32);
      var local = u32(bytes, off + 42);
      var name = dec.decode(bytes.subarray(off + 46, off + 46 + nlen));
      entries[name] = { method: method, csize: csize, usize: usize, local: local };
      off += 46 + nlen + elen + clen;
    }
    return entries;
  }

  function readZipEntry(bytes, entry) {
    if (entry.usize > MAX_ENTRY_BYTES) return Promise.reject(new Error('The workbook is too large.'));
    var lo = entry.local;
    if (u32(bytes, lo) !== 0x04034b50) return Promise.reject(new Error('Corrupted .xlsx file.'));
    var start = lo + 30 + u16(bytes, lo + 26) + u16(bytes, lo + 28);
    var data = bytes.subarray(start, start + entry.csize);
    if (entry.method === 0) return Promise.resolve(new TextDecoder('utf-8').decode(data));
    if (entry.method !== 8) return Promise.reject(new Error('Unsupported compression in .xlsx file.'));
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('Your browser cannot read .xlsx files. Please update it, or save the sheet as .csv.'));
    }
    var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  }

  function parseXml(text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Could not read the workbook XML.');
    return doc;
  }

  function byLocalName(node, name) {
    var out = [], all = node.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) if (all[i].localName === name) out.push(all[i]);
    return out;
  }

  function firstSheetPath(entries, bytes) {
    var fallback = 'xl/worksheets/sheet1.xml';
    if (!entries['xl/workbook.xml'] || !entries['xl/_rels/workbook.xml.rels']) {
      return Promise.resolve(fallback);
    }
    return Promise.all([
      readZipEntry(bytes, entries['xl/workbook.xml']),
      readZipEntry(bytes, entries['xl/_rels/workbook.xml.rels'])
    ]).then(function (res) {
      var sheets = byLocalName(parseXml(res[0]), 'sheet');
      if (!sheets.length) return fallback;
      var rid = null;
      for (var i = 0; i < sheets[0].attributes.length; i++) {
        var at = sheets[0].attributes[i];
        if (at.localName === 'id') rid = at.value;
      }
      var rels = byLocalName(parseXml(res[1]), 'Relationship');
      for (var k = 0; k < rels.length; k++) {
        if (rels[k].getAttribute('Id') === rid) {
          var target = rels[k].getAttribute('Target') || '';
          if (target.charAt(0) === '/') return target.slice(1);
          return 'xl/' + target.replace(/^\.\//, '');
        }
      }
      return fallback;
    });
  }

  function colIndex(ref) {
    var m = /^([A-Z]+)/.exec(ref || '');
    if (!m) return -1;
    var n = 0;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  }

  function toNumber(s) {
    if (s === null || s === undefined) return NaN;
    var t = String(s).trim().replace(',', '.');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return NaN;
    return parseFloat(t);
  }

  function readXlsx(buffer) {
    var bytes = new Uint8Array(buffer);
    if (u32(bytes, 0) !== 0x04034b50) {
      return Promise.reject(new Error('This file is not an .xlsx workbook. Old .xls files are not supported: please save as .xlsx or .csv.'));
    }
    var entries = readZipDirectory(bytes);
    var shared = [];
    var ssPromise = entries['xl/sharedStrings.xml']
      ? readZipEntry(bytes, entries['xl/sharedStrings.xml']).then(function (t) {
          byLocalName(parseXml(t), 'si').forEach(function (si) {
            shared.push(byLocalName(si, 't').map(function (n) { return n.textContent; }).join(''));
          });
        })
      : Promise.resolve();

    return Promise.all([ssPromise, firstSheetPath(entries, bytes)]).then(function (res) {
      var path = res[1];
      if (!entries[path]) throw new Error('Could not find the first worksheet in the workbook.');
      return readZipEntry(bytes, entries[path]);
    }).then(function (xml) {
      var rows = [];
      byLocalName(parseXml(xml), 'row').forEach(function (row) {
        var vals = [NaN, NaN], pos = 0;
        byLocalName(row, 'c').forEach(function (c) {
          var ci = c.hasAttribute('r') ? colIndex(c.getAttribute('r')) : pos;
          pos = ci + 1;
          if (ci < 0 || ci > 1) return;
          var type = c.getAttribute('t');
          var v = byLocalName(c, 'v')[0];
          var raw;
          if (type === 's') raw = v ? shared[parseInt(v.textContent, 10)] : null;
          else if (type === 'inlineStr') raw = byLocalName(c, 't').map(function (n) { return n.textContent; }).join('');
          else raw = v ? v.textContent : null;
          vals[ci] = toNumber(raw);
        });
        if (isFinite(vals[0]) && isFinite(vals[1])) rows.push(vals);
      });
      return rows;
    });
  }

  // ---------------- CSV / TXT ----------------
  function readText(text) {
    var rows = [];
    text.split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      if (!line) return;
      var parts;
      if (line.indexOf(';') >= 0 || line.indexOf('\t') >= 0) parts = line.split(/[;\t]/);
      else if (/^\S+\s+\S+/.test(line) && line.indexOf(',') < 0) parts = line.split(/\s+/);
      else parts = line.split(',');
      if (parts.length < 2) return;
      var a = toNumber(parts[0]), b = toNumber(parts[1]);
      if (isFinite(a) && isFinite(b)) rows.push([a, b]);
    });
    return rows;
  }

  function readIsothermFile(file) {
    if (file.size > MAX_FILE_BYTES) return Promise.reject(new Error('File is larger than 10 MB.'));
    var name = (file.name || '').toLowerCase();
    if (/\.(xlsx|xlsm)$/.test(name)) return file.arrayBuffer().then(readXlsx);
    if (/\.(csv|txt|tsv|dat)$/.test(name)) return file.text().then(readText);
    if (/\.xls$/.test(name)) return Promise.reject(new Error('Old .xls files are not supported. Please save as .xlsx or .csv.'));
    return Promise.reject(new Error('Unsupported file type. Use .xlsx, .csv or .txt.'));
  }

  root.IsothermFile = Object.freeze({ read: readIsothermFile, _readText: readText, _readXlsx: readXlsx });
})(typeof self !== 'undefined' ? self : this);
