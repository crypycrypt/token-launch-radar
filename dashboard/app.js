/* Launch Radar page. It re-runs RadarModel.build() (model.js) on the sealed snapshot (data.js), so every
   value drawn here is recomputed from TVL, 7d change, listing date and chains by the same code that
   wrote board.json. Views: #/board (filter + sort), #/p/<slug> (detail), #/model, #/live.
   Filter and sort state lives in the hash, so any view is a link. */
(function () {
  'use strict';
  var R = window.RadarModel.build(window.SNAPSHOT);
  var fmt = window.RadarModel.fmtUsd;
  var bySlug = {}; R.rows.forEach(function (r) { bySlug[r.slug] = r; });
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var pct = function (v) { return v == null ? '<span class="flat">n/a</span>' : '<span class="' + (v > 0.5 ? 'up' : v < -0.5 ? 'down' : 'flat') + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>'; };
  var x2 = function (v) { return '×' + v.toFixed(v < 1 ? 3 : 2); };
  var median = function (xs) { var s = xs.slice().sort(function (a, b) { return a - b; }); return s.length ? s[(s.length - 1) >> 1] : 0; };
  var sum = function (xs) { return xs.reduce(function (a, b) { return a + b; }, 0); };

  var COLS = [
    ['rank', '#', 1], ['name', 'Protocol', 0], ['category', 'Category', 0], ['chain', 'Chains', 0], ['tvl_usd', 'TVL', 1],
    ['change_7d', '7d', 1], ['age_days', 'Days w/o token', 1], ['mult', 'Comp mult', 1], ['implied_value_usd', 'Implied value', 1],
    ['range', 'p25\u2013p75', 1], ['airdrop_per_1k', 'Drop / $1k', 1], ['pressure', 'Pressure', 1]
  ];
  var DEF = { q: '', scope: 'all', cat: '', chain: '', mom: 'any', tvl: '0', pb: '', sort: 'rank', dir: 'asc' };
  var categories = count(R.rows.map(function (r) { return r.category || 'Uncategorised'; }));
  var chains = count([].concat.apply([], R.rows.map(function (r) { return r.chains; })));
  var playbooks = count(R.rows.map(function (r) { return r.playbook; }));

  function tag(r) {
    return r.watchlist ? '<span class="tag w">WATCH</span>' : r.tvl_usd < R.floor_usd ? '<span class="tag e">EARLY</span>' : '<span class="tag o">OFF-LIST</span>';
  }
  function count(xs) {
    var m = {}; xs.forEach(function (x) { m[x] = (m[x] || 0) + 1; });
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a] || (a < b ? -1 : 1); }).map(function (k) { return [k, m[k]]; });
  }
  function parse() {
    var h = location.hash.replace(/^#\/?/, ''), q = h.split('?'), st = {}, k;
    for (k in DEF) st[k] = DEF[k];
    (q[1] || '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0] in DEF) st[p[0]] = decodeURIComponent(p[1] || ''); });
    return { path: q[0] || 'board', st: st };
  }
  function link(st, patch) {
    var o = {}, k, parts = []; for (k in st) o[k] = st[k]; for (k in patch) o[k] = patch[k];
    for (k in DEF) if (o[k] !== DEF[k]) parts.push(k + '=' + encodeURIComponent(o[k]));
    return '#/board' + (parts.length ? '?' + parts.join('&') : '');
  }

  function filtered(st) {
    var q = st.q.toLowerCase(), minTvl = +st.tvl * 1e6;
    var rows = R.rows.filter(function (r) {
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      if (st.scope === 'watch' && !r.watchlist) return false;
      if (st.scope === 'early' && (r.watchlist || r.tvl_usd >= R.floor_usd)) return false;
      if (st.cat && (r.category || 'Uncategorised') !== st.cat) return false;
      if (st.chain && r.chains.indexOf(st.chain) < 0) return false;
      if (st.mom === 'up' && !(r.change_7d > 0)) return false;
      if (st.mom === 'down' && !(r.change_7d < 0)) return false;
      if (st.pb && r.playbook !== st.pb) return false;
      return r.tvl_usd >= minTvl;
    });
    var key = st.sort, s = st.dir === 'desc' ? -1 : 1;
    var val = function (r) {
      return key === 'mult' ? r.factors.multiple : key === 'chain' ? r.chains.length : key === 'range' ? r.implied_high_usd / r.implied_low_usd : r[key];
    };
    return rows.sort(function (a, b) {
      var va = val(a), vb = val(b);
      if (va == null) return 1; if (vb == null) return -1;
      return (va < vb ? -1 : va > vb ? 1 : 0) * s || a.rank - b.rank;
    });
  }

  function renderKpis() {
    var vals = R.rows.map(function (r) { return r.implied_value_usd; });
    var watchIn = R.rows.filter(function (r) { return r.watchlist; }).length;
    var rising = R.rows.filter(function (r) { return r.change_7d > 0; }).length;
    var top = R.rows[0];
    var hot = R.rows.slice().sort(function (a, b) { return b.pressure - a.pressure; })[0];
    var tiles = [
      ['Pre-token ranked', R.rows.length, R.universe + ' protocols scanned'],
      ['Watchlist covered', '<span class="ok">' + watchIn + '/' + R.watch_n + '</span>', R.rows.filter(function (r) { return r.tvl_usd < R.floor_usd; }).length + ' early rows below $' + R.floor_usd / 1e6 + 'M'],
      ['Implied launch value', fmt(sum(vals)), 'median ' + fmt(median(vals)) + ' per protocol'],
      ['#1 implied', '<span class="amber">' + fmt(top.implied_value_usd) + '</span>', esc(top.name)],
      ['Hottest launch pressure', hot.pressure + '<small style="font-size:12px;color:var(--mute)">/100</small>', esc(hot.name)],
      ['Live-token comps', R.live.length, R.excluded.length + ' wrapped/staked/CEX set aside · ' + rising + ' rising 7d']
    ];
    $('kpis').innerHTML = tiles.map(function (t) {
      return '<div class="kpi"><div class="k">' + t[0] + '</div><div class="v' + (t[0] === '#1 implied' ? ' amber' : '') + '">' + t[1] + '</div><div class="s">' + t[2] + '</div></div>';
    }).join('');
    $('ver').textContent = window.RadarModel.version;
    $('src').textContent = 'snapshot ' + R.as_of + ' · ' + R.source + ' · values recomputed in-page from model.js';
  }

  function seg(st, key, opts) {
    return '<div class="seg">' + opts.map(function (o) {
      var p = {}; p[key] = o[0];
      return '<button class="' + (st[key] === o[0] ? 'on' : '') + '" data-go="' + link(st, p) + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function select(st, key, list, all) {
    return '<select data-key="' + key + '"><option value="">' + all + '</option>' + list.map(function (c) {
      return '<option value="' + esc(c[0]) + '"' + (st[key] === c[0] ? ' selected' : '') + '>' + esc(c[0]) + ' (' + c[1] + ')</option>';
    }).join('') + '</select>';
  }

  /* ---- charts: hand-drawn SVG, no library ---- */
  var PB = ['Vault deposit', 'Supply & borrow', 'Trade & LP', 'RWA allocation', 'Network activity'];
  var PBC = ['#5fe3a1', '#58c4dc', '#a78bfa', '#f3c14b', '#f2655a'];
  function unit(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 1000) / 1000; }
  function byValue(rows) { return rows.slice().sort(function (a, b) { return a.rank - b.rank; }); }

  /* radarScope(): each protocol is a blip. Sector = farm playbook, distance from centre = implied value on a log
     scale (bullseye = most valuable), size = TVL. The sweep takes 4 s; each blip pings as the sweep crosses it. */
  function radarScope(rows) {
    var all = R.rows, c = 104, rad = 96;
    var lmax = Math.log(all[0].implied_value_usd), lmin = Math.log(all[all.length - 1].implied_value_usd);
    var tmax = Math.max.apply(null, all.map(function (r) { return r.tvl_usd; }));
    var s = '<svg class="scope" width="208" height="208" viewBox="0 0 208 208"><defs><radialGradient id="sg"><stop offset="0" stop-color="#5fe3a1" stop-opacity=".0"/><stop offset="1" stop-color="#5fe3a1" stop-opacity=".28"/></radialGradient></defs>';
    [0.25, 0.5, 0.75].forEach(function (k) { s += '<circle class="ring" cx="' + c + '" cy="' + c + '" r="' + rad * k + '"/>'; });
    PB.forEach(function (p, i) {
      var a = i / PB.length * 2 * Math.PI;
      s += '<line class="spoke" x1="' + c + '" y1="' + c + '" x2="' + (c + rad * Math.sin(a)).toFixed(1) + '" y2="' + (c - rad * Math.cos(a)).toFixed(1) + '"/>';
    });
    var tx = (c + rad * Math.sin(-0.7)).toFixed(1), ty = (c - rad * Math.cos(-0.7)).toFixed(1);
    s += '<g class="sw"><path d="M' + c + ' ' + c + 'L' + tx + ' ' + ty + 'A' + rad + ' ' + rad + ' 0 0 1 ' + c + ' ' + (c - rad) + 'Z" fill="url(#sg)"/><line x1="' + c + '" y1="' + c + '" x2="' + c + '" y2="' + (c - rad) + '" stroke="#5fe3a1" stroke-width="1.5"/></g>';
    rows.forEach(function (r) {
      var i = Math.max(0, PB.indexOf(r.playbook)), u = (i + 0.12 + 0.76 * unit(r.slug)) / PB.length;
      var t = (lmax - Math.log(r.implied_value_usd)) / (lmax - lmin || 1), d = 8 + t * (rad - 12), a = u * 2 * Math.PI;
      var rr = (1.4 + 4.2 * Math.sqrt(r.tvl_usd / tmax)).toFixed(1);
      s += '<circle class="d" cx="' + (c + d * Math.sin(a)).toFixed(1) + '" cy="' + (c - d * Math.cos(a)).toFixed(1) + '" r="' + rr + '" fill="' + PBC[i] + '" style="--r:' + rr + 'px;--r2:' + (+rr + 2.5) + 'px;animation-delay:' + (u * 4 - 4).toFixed(2) + 's"' + (r.watchlist ? ' stroke="#d4f57a" stroke-width=".8"' : '') + '/>';
    });
    s += '<circle class="rim" cx="' + c + '" cy="' + c + '" r="' + rad + '"/><circle cx="' + c + '" cy="' + c + '" r="2.5" fill="#d4f57a"/></svg>';
    return s;
  }

  /* valueCurve(): cumulative implied value down the ranks: how concentrated the launch value is. */
  function valueCurve(rows) {
    var v = byValue(rows), W = 600, H = 180, L = 46, B = 22, T = 8, total = sum(v.map(function (r) { return r.implied_value_usd; })), acc = 0;
    if (v.length < 2) return '';
    var pts = v.map(function (r, i) { acc += r.implied_value_usd; return [L + i / (v.length - 1) * (W - L - 8), T + (1 - acc / total) * (H - T - B)]; });
    var line = 'M' + L + ' ' + (H - B) + pts.map(function (p) { return 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('');
    var s = '<svg class="curve" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fe3a1" stop-opacity=".32"/><stop offset="1" stop-color="#5fe3a1" stop-opacity="0"/></linearGradient></defs>';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (k) {
      var y = T + (1 - k) * (H - T - B);
      s += '<line class="gl" x1="' + L + '" x2="' + (W - 8) + '" y1="' + y + '" y2="' + y + '"/><text x="' + (L - 6) + '" y="' + (y + 3) + '" text-anchor="end">' + fmt(total * k).replace('.00', '') + '</text>';
    });
    s += '<path d="' + line + 'L' + (W - 8) + ' ' + (H - B) + 'Z" fill="url(#cg)"/><path class="ln" pathLength="1" d="' + line + '"/>';
    var k = Math.min(9, v.length - 1), p = pts[k], share = Math.round(100 * sum(v.slice(0, k + 1).map(function (r) { return r.implied_value_usd; })) / total);
    s += '<circle class="mk" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5"/><text class="ml" x="' + (p[0] + 8).toFixed(1) + '" y="' + (p[1] + 14).toFixed(1) + '">top ' + (k + 1) + ' = ' + share + '% of value</text>';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (q) {
      var i = Math.round(q * (v.length - 1));
      s += '<text x="' + pts[i][0].toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (q === 1 ? 'end' : q === 0 ? 'start' : 'middle') + '">#' + v[i].rank + '</text>';
    });
    return s + '</svg>';
  }

  function topBars(rows) {
    var v = byValue(rows).slice(0, 8), mx = v.length ? v[0].implied_high_usd : 1, sc = function (x) { return Math.sqrt(x / mx) * 100; };
    return '<div class="tops">' + v.map(function (r, i) {
      var c = PBC[Math.max(0, PB.indexOf(r.playbook))];
      return '<a href="#/p/' + r.slug + '"><span class="nm">' + esc(r.name) + '</span><span class="tr"><b style="left:' + sc(r.implied_low_usd).toFixed(1) + '%;width:' + (sc(r.implied_high_usd) - sc(r.implied_low_usd)).toFixed(1) + '%"></b><i style="width:' + sc(r.implied_value_usd).toFixed(1) + '%;background:' + c + ';animation-delay:' + (i * 0.07).toFixed(2) + 's"></i></span><span class="v">' + fmt(r.implied_value_usd) + '</span></a>';
    }).join('') + '</div>';
  }

  function strip(rows) {
    if (!rows.length) return '';
    return '<div class="strip"><div><h3><span class="live"></span>Radar scope<span class="r">' + rows.length + ' blips</span></h3>' + radarScope(rows) + '</div>' +
      '<div><h3>Cumulative implied value by rank<span class="r">' + fmt(sum(rows.map(function (r) { return r.implied_value_usd; }))) + ' in view</span></h3>' + valueCurve(rows) +
      '<div class="legend">' + PB.map(function (p, i) { return '<span><i style="background:' + PBC[i] + '"></i>' + p + '</span>'; }).join('') + '<span><i style="background:none;border:1px solid #d4f57a"></i>watchlist</span></div></div>' +
      '<div><h3>Top implied · p25-p75 band<span class="r">sqrt scale</span></h3>' + topBars(rows) + '</div></div>';
  }

  /* gauge(): a ring that fills to `pct` of 100. */
  function gauge(pct, label, color) {
    var r = 38, C = 2 * Math.PI * r;
    return '<div class="gauge"><svg width="96" height="96" viewBox="0 0 96 96"><circle class="bg" cx="48" cy="48" r="' + r + '"/><circle class="in" cx="48" cy="48" r="29"/>' +
      '<circle class="fg" cx="48" cy="48" r="' + r + '" stroke="' + color + '" pathLength="1" stroke-dasharray="' + (pct / 100).toFixed(3) + ' 1" transform="rotate(-90 48 48)"/>' +
      '<text x="48" y="55" text-anchor="middle">' + Math.round(pct) + '</text></svg><div>' + label + '</div></div>';
  }

  function renderBoard(st) {
    var rows = filtered(st), chips = [];
    if (st.q) chips.push('"' + st.q + '"');
    if (st.scope !== 'all') chips.push(st.scope === 'watch' ? 'watchlist ≥$50M' : 'early <$50M');
    if (st.cat) chips.push(st.cat); if (st.chain) chips.push(st.chain); if (st.pb) chips.push(st.pb);
    if (st.mom !== 'any') chips.push(st.mom === 'up' ? '7d rising' : '7d falling');
    if (st.tvl !== '0') chips.push('TVL ≥ $' + st.tvl + 'M');
    var head = COLS.map(function (c) {
      var on = st.sort === c[0];
      var dir = on ? (st.dir === 'asc' ? 'desc' : 'asc') : (c[2] && c[0] !== 'rank' && c[0] !== 'age_days' ? 'desc' : 'asc');
      return '<th class="' + (c[2] ? 'n ' : '') + (on ? 'sorted ' + st.dir : '') + '" data-go="' + link(st, { sort: c[0], dir: dir }) + '">' + c[1] + '</th>';
    }).join('');
    var body = rows.map(function (r) {
      return '<tr data-go="#/p/' + r.slug + '"><td class="rk">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' + tag(r) + '</td>' +
        '<td class="cat">' + esc(r.category || '-') + '</td>' +
        '<td class="cat">' + esc(r.chains[0] || '-') + (r.chains.length > 1 ? ' <span class="rng">+' + (r.chains.length - 1) + '</span>' : '') + '</td>' +
        '<td class="n">' + fmt(r.tvl_usd) + '</td><td class="n">' + pct(r.change_7d) + '</td>' +
        '<td class="n">' + (r.age_days == null ? '<span class="flat">n/a</span>' : r.age_days) + '</td>' +
        '<td class="n">' + x2(r.factors.multiple) + '</td>' +
        '<td class="n iv">' + fmt(r.implied_value_usd) + '</td>' +
        '<td class="n rng">' + fmt(r.implied_low_usd).slice(1) + '\u2013' + fmt(r.implied_high_usd).slice(1) + '</td>' +
        '<td class="n">' + fmt(r.airdrop_per_1k) + '</td>' +
        '<td class="n"><span class="meter"><i style="width:' + r.pressure + '%"></i></span>' + r.pressure + '</td></tr>';
    }).join('');
    $('view').innerHTML = '<div class="grid"><aside class="rail">' +
      '<div class="grp"><h4>Search</h4><input id="q" placeholder="name, slug or category" value="' + esc(st.q) + '"></div>' +
      '<div class="grp"><h4>Scope</h4>' + seg(st, 'scope', [['all', 'All'], ['watch', 'Watchlist'], ['early', 'Early']]) + '</div>' +
      '<div class="grp"><h4>Category</h4>' + select(st, 'cat', categories, 'All categories') + '</div>' +
      '<div class="grp"><h4>Chain</h4>' + select(st, 'chain', chains, 'All chains') + '</div>' +
      '<div class="grp"><h4>Farm playbook</h4>' + select(st, 'pb', playbooks, 'All playbooks') + '</div>' +
      '<div class="grp"><h4>7d TVL momentum</h4>' + seg(st, 'mom', [['any', 'Any'], ['up', 'Rising'], ['down', 'Falling']]) + '</div>' +
      '<div class="grp"><h4>Min TVL</h4>' + seg(st, 'tvl', [['0', 'Any'], ['25', '$25M'], ['50', '$50M'], ['250', '$250M']]) + '</div>' +
      '<button class="reset" data-go="#/board">Reset filters</button>' +
      '<div class="note"><b>Implied value</b> = TVL × the mcap/TVL multiple live tokens in the same category trade at × 7d momentum × runway × chain reach. <b>Drop / $1k</b>: a ' + R.constants.community_share * 100 + '% community pool split pro rata by TVL. Click any row for its farm plan.</div>' +
      '</aside><section>' + strip(rows) + '<div class="bar"><span class="count">' + rows.length + '</span> of ' + R.rows.length + ' pre-token protocols' +
      chips.map(function (c) { return ' <span class="chip">' + esc(c) + '</span>'; }).join('') +
      '<span class="sp"></span>ranked by implied launch value · sorted by ' + COLS.filter(function (c) { return c[0] === st.sort; })[0][1].toLowerCase() + '</div>' +
      '<div class="scroll short">' + (rows.length ? '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>' : '<div class="empty">No protocol matches these filters.</div>') + '</div></section></div>';
    var q = $('q');
    q.addEventListener('change', function () { location.hash = link(st, { q: q.value.trim() }); });
    Array.prototype.forEach.call(document.querySelectorAll('select[data-key]'), function (s) {
      s.addEventListener('change', function () { var p = {}; p[s.dataset.key] = s.value; location.hash = link(st, p); });
    });
  }

  function flags(r) {
    var f = [];
    if (r.watchlist) f.push(['good', 'on house watchlist (TVL ≥ $50M, no token recorded)']); else f.push(['', r.tvl_usd < R.floor_usd ? 'early: below the $50M watchlist floor' : 'off-list: above $50M but outside the house watchlist rule']);
    if (r.change_7d != null && r.change_7d <= -10) f.push(['bad', 'TVL ' + r.change_7d.toFixed(1) + '% in 7d: capital leaving']);
    if (r.change_7d != null && r.change_7d >= 5) f.push(['good', 'TVL +' + r.change_7d.toFixed(1) + '% in 7d: inflows']);
    if (r.change_7d == null) f.push(['', 'no 7d change reported']);
    if (r.age_days != null && r.age_days < 120) f.push(['bad', 'young: ' + r.age_days + ' days tracked']);
    if (r.age_days != null && r.age_days > 540) f.push(['good', r.age_days + ' days with no token recorded']);
    if (r.age_days == null) f.push(['', 'listing date unknown: runway assumes ' + R.constants.unknown_age_days + 'd']);
    if (r.chains.length === 1) f.push(['', 'single chain: ' + r.chains[0]]);
    if (r.factors.pooled || r.factors.comps < R.constants.min_band_comps) f.push(['bad', 'thin comps (' + r.factors.comps + '): band uses the all-market spread']);
    return f.map(function (x) { return '<span class="flag ' + x[0] + '">' + esc(x[1]) + '</span>'; }).join('');
  }

  function renderDetail(slug) {
    var r = bySlug[slug];
    if (!r) { $('view').innerHTML = '<div class="empty">No pre-token protocol "' + esc(slug) + '" on this board. <a href="#/board">Back</a></div>'; return; }
    var f = r.factors, steps = [
      ['TVL', 'DefiLlama, ' + R.as_of, r.tvl_usd],
      ['× comp multiple', x2(f.multiple) + ' · ' + (f.pooled ? 'all-market' : f.comps + ' live comps'), r.tvl_usd * f.multiple],
      ['× 7d momentum', x2(f.momentum) + ' · ' + (r.change_7d == null ? 'n/a' : r.change_7d.toFixed(1) + '%'), r.tvl_usd * f.multiple * f.momentum],
      ['× runway', x2(f.runway) + ' · ' + (r.age_days == null ? '?' : r.age_days) + 'd', r.tvl_usd * f.multiple * f.momentum * f.runway],
      ['× chain reach', x2(f.reach) + ' · ' + r.chains.length + ' chain' + (r.chains.length > 1 ? 's' : ''), r.implied_value_usd]
    ];
    var mx = Math.max.apply(null, steps.map(function (s) { return s[2]; }));
    var wf = steps.map(function (s, i) {
      return '<div class="r' + (i === steps.length - 1 ? ' total' : '') + '"><div class="l">' + s[0] + '<small>' + s[1] + '</small></div><div class="t"><i style="width:' + Math.max(1, 100 * s[2] / mx).toFixed(1) + '%"></i></div><div class="v">' + fmt(s[2]) + '</div></div>';
    }).join('');
    var lo = Math.log(r.implied_low_usd), hi = Math.log(r.implied_high_usd), a = lo - 0.25 * (hi - lo), b = hi + 0.25 * (hi - lo);
    var at = function (v) { return (100 * (Math.log(v) - a) / (b - a)).toFixed(1) + '%'; };
    var cat = R.multiples.byCategory[r.category || 'Uncategorised'];
    var comps = cat ? cat.comps.map(function (c) {
      return '<tr><td>' + esc(c.name) + ' <span class="pslug">' + esc(c.symbol || '') + '</span></td><td class="n">' + fmt(c.mcap) + '</td><td class="n">' + fmt(c.tvl) + '</td><td class="n">' + x2(c.mcap / c.tvl) + '</td></tr>';
    }).join('') : '';
    var plan = r.plan.map(function (s) { return '<li><div class="tx">' + esc(s.text) + '</div><div class="ct"><b>' + esc(s.cost) + '</b>' + esc(s.time) + '</div></li>'; }).join('');
    var near = R.rows.filter(function (x) { return x.category === r.category && x.slug !== r.slug; }).slice(0, 5)
      .map(function (x) { return '<a class="flag" href="#/p/' + x.slug + '">#' + x.rank + ' ' + esc(x.name) + ' ' + fmt(x.implied_value_usd) + '</a>'; }).join('');
    $('view').innerHTML = '<div class="dh"><a class="back" href="javascript:history.back()">← Board</a><h2>' + esc(r.name) + '</h2>' +
      tag(r) +
      '<span class="meta">rank #' + r.rank + ' of ' + R.rows.length + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 6).join(', ')) + (r.chains.length > 6 ? ' +' + (r.chains.length - 6) : '') + ' · no token recorded</span></div>' +
      '<div class="detail"><div>' +
      '<div class="panel"><h3>Implied launch value</h3><div class="vh"><div class="big">' + fmt(r.implied_value_usd) + '<small>' + fmt(r.airdrop_per_1k) + ' est. drop per $1k deposited</small></div>' +
      gauge(r.pressure, 'launch pressure', '#5fe3a1') + gauge(100 * (1 - (r.rank - 1) / R.rows.length), 'value pctile', '#d4f57a') + '</div>' +
      '<div class="band"><div class="ax"></div><div class="rg" style="left:' + at(r.implied_low_usd) + ';right:calc(100% - ' + at(r.implied_high_usd) + ')"></div><div class="pt" style="left:' + at(r.implied_value_usd) + '"></div></div>' +
      '<div class="bandl"><span>p25 ' + fmt(r.implied_low_usd) + '</span><span>category comp band</span><span>p75 ' + fmt(r.implied_high_usd) + '</span></div>' +
      '<div class="stats"><div><div class="k">TVL</div><div class="v">' + fmt(r.tvl_usd) + '</div></div><div><div class="k">7d</div><div class="v">' + pct(r.change_7d) + '</div></div>' +
      '<div><div class="k">Drop / $1k</div><div class="v">' + fmt(r.airdrop_per_1k) + '</div></div><div><div class="k">Days w/o token</div><div class="v">' + (r.age_days == null ? 'n/a' : r.age_days) + '</div></div></div></div>' +
      '<div class="panel"><h3>How the value is built</h3><div class="wf">' + wf + '</div></div>' +
      '<div class="panel"><h3>Live-token comps · ' + esc(r.category || 'Uncategorised') + '</h3>' + (comps ? '<table class="comps"><thead><tr><th>Token</th><th class="n">Mcap</th><th class="n">TVL</th><th class="n">Mcap/TVL</th></tr></thead><tbody>' + comps + '</tbody></table>' : '<div class="note">No live token in this category: the all-market multiple applies.</div>') + '</div>' +
      '</div><div><div class="panel"><h3>Farm plan · ' + esc(r.playbook) + '</h3><ol class="plan">' + plan + '</ol></div>' +
      '<div class="panel"><h3>Signals</h3><div class="flags">' + flags(r) + '</div></div>' +
      (near ? '<div class="panel"><h3>Same category on the board</h3><div class="flags">' + near + '</div></div>' : '') + '</div></div>';
  }

  function renderModel() {
    var C = R.constants, cats = Object.keys(R.multiples.byCategory).map(function (k) { return [k, R.multiples.byCategory[k]]; })
      .sort(function (a, b) { return b[1].n - a[1].n; });
    var onBoard = count(R.rows.map(function (r) { return r.category || 'Uncategorised'; }));
    var nb = {}; onBoard.forEach(function (c) { nb[c[0]] = c[1]; });
    var why = count(R.excluded.map(function (e) { return e.reason; }));
    $('view').innerHTML = '<div class="two"><div><div class="panel"><h3>Value model ' + window.RadarModel.version + '</h3><div class="formula">' +
      '<em>implied</em> = TVL × <em>mult</em>(category) × <em>momentum</em> × <em>runway</em> × <em>reach</em><br>' +
      'mult      = exp( w·ln med(mcap/TVL | category) + (1-w)·ln med(all) ),  w = n/(n+' + C.shrink_k + ')<br>' +
      'momentum  = (1 + clamp(Δtvl7d, ' + C.growth_floor + ', ' + C.growth_cap + ')/100)^' + C.growth_power + '<br>' +
      'runway    = ' + C.runway_floor + ' + ' + (1 - C.runway_floor) + ' × min(days tracked, ' + C.runway_days + ')/' + C.runway_days + '<br>' +
      'reach     = 1 + ' + C.reach_weight + ' × ln(chains)<br>' +
      'band      = same product at the category p25 / p75 multiple<br>' +
      'drop/$1k  = 1000 × ' + C.community_share + ' × implied / TVL</div>' +
      '<div class="note"><b>Why these terms.</b> The market already prices a dollar of TVL for every live token in the snapshot; a pre-token protocol is valued at what its own category trades at, shrunk toward the whole market when a category has few comps. Momentum rewards inflows and penalises flight. Runway credits a record that has held TVL longer with no token. Reach credits deployment breadth. No protocol name appears anywhere in the model: ' + R.live.length + ' live tokens set the multiples, ' + R.rows.length + ' pre-token protocols are priced from them.</div></div>' +
      '<div class="panel"><h3>Separated from the board</h3><table class="comps"><tbody>' +
      '<tr><td>Live token recorded (gecko id or symbol)</td><td class="n">' + R.live.length + '</td></tr>' +
      why.map(function (w) { return '<tr><td>Derivative: ' + esc(w[0]) + '</td><td class="n">' + w[1] + '</td></tr>'; }).join('') +
      '<tr><td><b>Ranked pre-token protocols</b></td><td class="n iv">' + R.rows.length + '</td></tr></tbody></table></div></div>' +
      '<div class="panel"><h3>Category multiples from live comps</h3><div class="scroll" style="max-height:calc(100vh - 250px)"><table class="comps"><thead><tr><th>Category</th><th class="n">Comps</th><th class="n">Raw med</th><th class="n">Used</th><th class="n">p25</th><th class="n">p75</th><th class="n">On board</th></tr></thead><tbody>' +
      cats.map(function (c) { var m = c[1]; return '<tr><td>' + esc(c[0]) + '</td><td class="n">' + m.n + '</td><td class="n">' + x2(m.raw) + '</td><td class="n iv">' + x2(m.mult) + '</td><td class="n rng">' + x2(m.lo) + '</td><td class="n rng">' + x2(m.hi) + '</td><td class="n">' + (nb[c[0]] || '') + '</td></tr>'; }).join('') +
      '<tr><td><b>All markets</b></td><td class="n">' + R.multiples.global.n + '</td><td class="n">' + x2(R.multiples.global.mult) + '</td><td class="n iv">' + x2(R.multiples.global.mult) + '</td><td class="n rng">' + x2(R.multiples.global.lo) + '</td><td class="n rng">' + x2(R.multiples.global.hi) + '</td><td></td></tr>' +
      '</tbody></table></div></div></div>';
  }

  function renderLive() {
    var rows = R.live.slice(0, 120).map(function (p, i) {
      return '<tr><td class="rk">' + (i + 1) + '</td><td><span class="pname">' + esc(p.name) + '</span><span class="pslug">' + esc(p.symbol || p.gecko_id || '') + '</span></td><td class="cat">' + esc(p.category || '-') + '</td>' +
        '<td class="n">' + (p.mcap_usd ? fmt(p.mcap_usd) : '<span class="flat">n/a</span>') + '</td><td class="n">' + fmt(p.tvl_usd) + '</td><td class="n">' + (p.mcap_usd ? x2(p.mcap_usd / p.tvl_usd) : '-') + '</td><td class="n">' + pct(p.change_7d) + '</td></tr>';
    }).join('');
    $('view').innerHTML = '<div class="bar"><span class="count">' + R.live.length + '</span> protocols already record a token: they are not on the board, they set its multiples<span class="sp"></span>top 120 by market cap</div>' +
      '<div class="scroll"><table><thead><tr><th>#</th><th>Protocol</th><th>Category</th><th class="n">Mcap</th><th class="n">TVL</th><th class="n">Mcap/TVL</th><th class="n">7d</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function route() {
    var p = parse(), tab = p.path.indexOf('p/') === 0 ? 'board' : p.path;
    Array.prototype.forEach.call(document.querySelectorAll('#tabs a'), function (a) { a.className = a.dataset.tab === tab ? 'on' : ''; });
    if (p.path.indexOf('p/') === 0) renderDetail(decodeURIComponent(p.path.slice(2)));
    else if (p.path === 'model') renderModel();
    else if (p.path === 'live') renderLive();
    else renderBoard(p.st);
    window.scrollTo(0, 0);
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go]');
    if (t) location.hash = t.getAttribute('data-go');
  });
  document.addEventListener('keydown', function (e) {
    var typing = /INPUT|SELECT/.test(e.target.tagName);
    if (e.key === '/' && !typing && $('q')) { e.preventDefault(); $('q').focus(); }
    else if (e.key === 'Escape' && parse().path !== 'board') location.hash = '#/board';
  });
  window.addEventListener('hashchange', route);
  renderKpis();
  route();
})();
