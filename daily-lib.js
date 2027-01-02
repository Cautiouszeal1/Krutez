// Krutez everyday tools: the maths behind the calculators and converters, kept apart from the page code
// so the same code runs in the browser (window.KDL) and in the Node tests (require).
// The scientific calculator uses its own parser: user input is never run as JavaScript.
(function (root) {
  'use strict';

  // ---------- safe expression parser ----------
  // Grammar: expr = term (("+"|"-") term)* ; term = unary (("*"|"/"|"mod") unary | implicit-multiply)* ;
  // unary = ("+"|"-") unary | power ; power = postfix ("^" unary)? ; postfix = primary ("!" | "%")* ;
  // primary = number | constant | function "(" expr ("," expr)* ")" | "(" expr ")"
  const FUNCS = {
    sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1,
    sqrt: 1, cbrt: 1, ln: 1, log: 1, log2: 1, exp: 1, abs: 1, round: 1, floor: 1, ceil: 1, root: 2, nCr: 2, nPr: 2
  };
  const CONSTS = { pi: Math.PI, 'π': Math.PI, e: Math.E, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2 };
  class CalcError extends Error {}
  const tokenize = src => {
    const s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√/g, 'sqrt');
    if (s.length > 500) throw new CalcError('That expression is too long.');
    const out = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      const num = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i);
      if (num) { out.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue; }
      const id = s.slice(i).match(/^log2(?=\s*\()/) || s.slice(i).match(/^(π|[a-zA-Z]+)/); // letters only, so sqrt9 reads as sqrt 9
      if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
      if ('+-*/^()!%,'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
      throw new CalcError('Unexpected character: ' + c);
    }
    return out;
  };
  const fact = n => { if (!Number.isInteger(n) || n < 0) throw new CalcError('Factorial needs a whole number of 0 or more.'); if (n > 170) return Infinity; let r = 1; for (let k = 2; k <= n; k++) r *= k; return r; };
  function evaluate(src, opts = {}) {
    const deg = opts.angle === 'deg', toRad = x => deg ? x * Math.PI / 180 : x, fromRad = x => deg ? x * 180 / Math.PI : x;
    const tk = tokenize(src); let p = 0;
    if (!tk.length) throw new CalcError('Type a calculation.');
    const peek = () => tk[p], isOp = v => tk[p] && tk[p].t === 'op' && tk[p].v === v;
    const expect = v => { if (!isOp(v)) throw new CalcError(v === ')' ? 'A closing bracket ) is missing.' : 'Expected ' + v); p++; };
    const call = (name, args) => {
      const [a, b] = args;
      switch (name) {
        case 'sin': return Math.sin(toRad(a)); case 'cos': return Math.cos(toRad(a)); case 'tan': { const r = toRad(a); if (Math.abs(Math.cos(r)) < 1e-15) throw new CalcError('tan is undefined here.'); return Math.tan(r); }
        case 'asin': return fromRad(Math.asin(a)); case 'acos': return fromRad(Math.acos(a)); case 'atan': return fromRad(Math.atan(a));
        case 'sinh': return Math.sinh(a); case 'cosh': return Math.cosh(a); case 'tanh': return Math.tanh(a);
        case 'sqrt': if (a < 0) throw new CalcError('No real square root of a negative number.'); return Math.sqrt(a);
        case 'cbrt': return Math.cbrt(a);
        case 'ln': if (a <= 0) throw new CalcError('ln needs a number above 0.'); return Math.log(a);
        case 'log': if (a <= 0) throw new CalcError('log needs a number above 0.'); return Math.log10(a);
        case 'log2': if (a <= 0) throw new CalcError('log2 needs a number above 0.'); return Math.log2(a);
        case 'exp': return Math.exp(a); case 'abs': return Math.abs(a); case 'round': return Math.round(a); case 'floor': return Math.floor(a); case 'ceil': return Math.ceil(a);
        case 'root': if (b === 0) throw new CalcError('A 0th root is undefined.'); return a < 0 && b % 2 === 1 ? -Math.pow(-a, 1 / b) : Math.pow(a, 1 / b);
        case 'nCr': case 'nPr': { if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || b > a) throw new CalcError(name + ' needs whole numbers with n ≥ r ≥ 0.'); let r = 1; for (let k = 0; k < b; k++) r = r * (a - k) / (name === 'nCr' ? k + 1 : 1); return Math.round(r); }
      }
      throw new CalcError('Unknown function ' + name);
    };
    const primary = () => {
      const t = peek(); if (!t) throw new CalcError('The calculation ends too early.');
      if (t.t === 'num') { p++; return t.v; }
      if (isOp('(')) { p++; const v = expr(); expect(')'); return v; }
      if (t.t === 'id') {
        p++;
        if (Object.prototype.hasOwnProperty.call(CONSTS, t.v)) return CONSTS[t.v];
        if (Object.prototype.hasOwnProperty.call(FUNCS, t.v)) {
          const args = [];
          if (isOp('(')) { p++; args.push(expr()); while (isOp(',')) { p++; args.push(expr()); } expect(')'); }
          else args.push(unary()); // sin 30, sqrt 9
          if (args.length !== FUNCS[t.v]) throw new CalcError(t.v + ' needs ' + FUNCS[t.v] + (FUNCS[t.v] === 1 ? ' value.' : ' values, separated by a comma.'));
          return call(t.v, args);
        }
        throw new CalcError('Unknown name: ' + t.v);
      }
      throw new CalcError('Unexpected ' + t.v);
    };
    const postfix = () => { let v = primary(); for (;;) { if (isOp('!')) { p++; v = fact(v); } else if (isOp('%')) { p++; v = v / 100; } else return v; } };
    const power = () => { const b = postfix(); if (isOp('^')) { p++; const e = unary(); return Math.pow(b, e); } return b; };
    function unary() { if (isOp('-')) { p++; return -unary(); } if (isOp('+')) { p++; return unary(); } return power(); }
    const startsValue = () => { const t = peek(); return t && (t.t === 'num' || t.t === 'id' || (t.t === 'op' && t.v === '(')); };
    const term = () => {
      let v = unary();
      for (;;) {
        if (isOp('*')) { p++; v *= unary(); }
        else if (isOp('/')) { p++; const d = unary(); if (d === 0) throw new CalcError('You cannot divide by zero.'); v /= d; }
        else if (peek() && peek().t === 'id' && peek().v === 'mod') { p++; const d = unary(); if (d === 0) throw new CalcError('You cannot take mod 0.'); v = ((v % d) + d) % d; }
        else if (startsValue()) v *= unary(); // 2pi, 3(4+1)
        else return v;
      }
    };
    function expr() { let v = term(); for (;;) { if (isOp('+')) { p++; v += term(); } else if (isOp('-')) { p++; v -= term(); } else return v; } }
    const v = expr();
    if (p < tk.length) throw new CalcError(isOp(')') ? 'There is an extra closing bracket ).' : 'Unexpected ' + tk[p].v);
    if (Number.isNaN(v)) throw new CalcError('The result is not a real number.');
    return v;
  }
  // Round away floating-point noise (0.1 + 0.2 → 0.3) and format.
  const tidy = v => {
    if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '-∞' : 'Error';
    if (v !== 0 && (Math.abs(v) >= 1e15 || Math.abs(v) < 1e-9)) return v.toExponential(10).replace(/\.?0+e/, 'e');
    return String(parseFloat(v.toPrecision(12)));
  };

  // ---------- percentages ----------
  const percent = {
    of: (p, x) => p / 100 * x,                       // p% of x
    whatPercent: (a, b) => { if (b === 0) throw new CalcError('The second number cannot be 0.'); return a / b * 100; }, // a is what % of b
    change: (from, to) => { if (from === 0) throw new CalcError('The starting value cannot be 0.'); return (to - from) / Math.abs(from) * 100; },
    increase: (x, p) => x * (1 + p / 100),
    decrease: (x, p) => x * (1 - p / 100),
    difference: (a, b) => { if (a + b === 0) throw new CalcError('The two values cannot add up to 0.'); return Math.abs(a - b) / ((a + b) / 2) * 100; },
    original: (final, p) => { if (p === -100) throw new CalcError('A change of -100% has no original value.'); return final / (1 + p / 100); } // before a p% change
  };

  // ---------- units ----------
  // Factors to the base unit of each category (exact where the definition is exact).
  const UNITS = {
    length: { base: 'm', units: { mm: ['Millimetre', 0.001], cm: ['Centimetre', 0.01], m: ['Metre', 1], km: ['Kilometre', 1000], in: ['Inch', 0.0254], ft: ['Foot', 0.3048], yd: ['Yard', 0.9144], mi: ['Mile', 1609.344], nmi: ['Nautical mile', 1852] } },
    weight: { base: 'kg', units: { mg: ['Milligram', 1e-6], g: ['Gram', 0.001], kg: ['Kilogram', 1], t: ['Tonne', 1000], oz: ['Ounce', 0.028349523125], lb: ['Pound', 0.45359237], st: ['Stone', 6.35029318], ozt: ['Troy ounce', 0.0311034768] } },
    temperature: { base: 'c', units: { c: ['Celsius'], f: ['Fahrenheit'], k: ['Kelvin'] } },
    area: { base: 'm2', units: { cm2: ['Square centimetre', 1e-4], m2: ['Square metre', 1], km2: ['Square kilometre', 1e6], ha: ['Hectare', 1e4], in2: ['Square inch', 0.00064516], ft2: ['Square foot', 0.09290304], yd2: ['Square yard', 0.83612736], ac: ['Acre', 4046.8564224], mi2: ['Square mile', 2589988.110336] } },
    volume: { base: 'l', units: { ml: ['Millilitre', 0.001], l: ['Litre', 1], m3: ['Cubic metre', 1000], tsp: ['Teaspoon (US)', 0.00492892159375], tbsp: ['Tablespoon (US)', 0.01478676478125], floz: ['Fluid ounce (US)', 0.0295735295625], cup: ['Cup (US)', 0.2365882365], pt: ['Pint (US)', 0.473176473], gal: ['Gallon (US)', 3.785411784], ukgal: ['Gallon (UK)', 4.54609] } },
    speed: { base: 'ms', units: { ms: ['Metres per second', 1], kmh: ['Kilometres per hour', 1 / 3.6], mph: ['Miles per hour', 0.44704], kn: ['Knot', 1852 / 3600], fts: ['Feet per second', 0.3048] } },
    data: { base: 'B', units: { bit: ['Bit', 0.125], B: ['Byte', 1], KB: ['Kilobyte (1,000)', 1e3], MB: ['Megabyte (1,000²)', 1e6], GB: ['Gigabyte (1,000³)', 1e9], TB: ['Terabyte (1,000⁴)', 1e12], KiB: ['Kibibyte (1,024)', 1024], MiB: ['Mebibyte (1,024²)', 1048576], GiB: ['Gibibyte (1,024³)', 1073741824], TiB: ['Tebibyte (1,024⁴)', 1099511627776] } }
  };
  const convertUnit = (cat, v, from, to) => {
    const C = UNITS[cat]; if (!C || !C.units[from] || !C.units[to]) throw new CalcError('Unknown unit.');
    if (!Number.isFinite(v)) throw new CalcError('Type a number.');
    if (cat === 'temperature') {
      const c = from === 'c' ? v : from === 'f' ? (v - 32) * 5 / 9 : v - 273.15;
      if (c < -273.15 - 1e-9) throw new CalcError('That is below absolute zero.');
      return to === 'c' ? c : to === 'f' ? c * 9 / 5 + 32 : c + 273.15;
    }
    return v * C.units[from][1] / C.units[to][1];
  };

  // ---------- passwords ----------
  const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~' };
  const AMBIG = /[Il1O0o]/g;
  // Unbiased random index from crypto.getRandomValues (rejection sampling).
  const randIndex = (n, rnd) => { const lim = Math.floor(0x100000000 / n) * n; for (;;) { const x = rnd(); if (x < lim) return x % n; } };
  const password = (opts, rnd) => {
    const len = Math.round(opts.length);
    if (!(len >= 8 && len <= 128)) throw new CalcError('Choose a length from 8 to 128.');
    let sets = ['lower', 'upper', 'digits', 'symbols'].filter(k => opts[k]).map(k => opts.noAmbiguous ? SETS[k].replace(AMBIG, '') : SETS[k]);
    if (!sets.length) throw new CalcError('Choose at least one kind of character.');
    const all = sets.join(''), out = [];
    sets.forEach(set => out.push(set[randIndex(set.length, rnd)])); // at least one of each chosen kind
    while (out.length < len) out.push(all[randIndex(all.length, rnd)]);
    for (let i = out.length - 1; i > 0; i--) { const j = randIndex(i + 1, rnd); [out[i], out[j]] = [out[j], out[i]]; }
    return { value: out.join(''), bits: Math.floor(len * Math.log2(all.length)) };
  };
  const strength = bits => bits < 40 ? ['Weak', 'bad'] : bits < 60 ? ['Fair', 'warn'] : bits < 80 ? ['Strong', 'ok'] : ['Very strong', 'ok'];

  // ---------- time zones ----------
  // The UTC instant for a wall-clock time in an IANA zone (handles daylight saving).
  const zoneOffsetMin = (zone, utcMs) => {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map(x => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs) / 60000;
  };
  const wallToUtc = (dateStr, timeStr, zone) => {
    const [y, mo, d] = dateStr.split('-').map(Number), [hh, mm] = timeStr.split(':').map(Number);
    if (![y, mo, d, hh, mm].every(Number.isFinite)) throw new CalcError('Choose a date and time.');
    const guess = Date.UTC(y, mo - 1, d, hh, mm);
    let t = guess - zoneOffsetMin(zone, guess) * 60000;
    t = guess - zoneOffsetMin(zone, t) * 60000; // second pass settles daylight-saving edges
    return t;
  };

  // ---------- CSV ----------
  const csvParse = text => {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length > 1 || r[0] !== '');
  };
  const csvCell = v => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csvToJson = text => { const rows = csvParse(text); if (rows.length < 1) throw new CalcError('The CSV is empty.'); const head = rows[0].map((h, i) => h.trim() || 'column' + (i + 1)); return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))); };
  const jsonToCsv = data => {
    const arr = Array.isArray(data) ? data : [data];
    if (!arr.length || !arr.every(x => x && typeof x === 'object' && !Array.isArray(x))) throw new CalcError('The JSON must be a list of objects, like [{"name":"a"}].');
    const head = [...new Set(arr.flatMap(o => Object.keys(o)))];
    return [head.map(csvCell).join(','), ...arr.map(o => head.map(h => csvCell(o[h])).join(','))].join('\n');
  };

  const api = { evaluate, tidy, CalcError, percent, UNITS, convertUnit, password, strength, SETS, zoneOffsetMin, wallToUtc, csvParse, csvToJson, jsonToCsv };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.KDL = api;
})(typeof self !== 'undefined' ? self : this);
