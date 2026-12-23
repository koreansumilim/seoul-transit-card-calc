/* ==========================================================================
   SeoulTap — T-money vs Climate Card Pass Calculator + Show This
   --------------------------------------------------------------------------
   100% client-side. No network calls, no accounts. Inputs and preferences
   stay in this browser's localStorage ("seoultap:v1").

   Calculator rules (checked 2026-12-24):
     T-money      : days × rides/day × fare + days × excluded rides × fare
                    + ₩3,000 T-money card (unless the user already owns one)
     Climate Card : cheapest combination of 1/2/3/5/7-day passes covering the
                    trip + ₩3,000 physical card + optional 3.7% foreign-card fee
                    + excluded-line rides (never covered, paid by T-money)
                    + ₩3,000 T-money card when excluded rides need one
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.SEOULTAP_CONFIG;
  if (!CFG) { return; }

  var STORAGE_KEY = 'seoultap:v1';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ------------------------------------------------------------------ utils */
  function fmtKrw(n) {
    var v = Math.round(Number(n) || 0);
    return '₩' + v.toLocaleString('en-US');
  }
  function currencyList() { return (CFG.currencies && CFG.currencies.list) || []; }
  function currencyByCode(code) {
    var list = currencyList();
    for (var i = 0; i < list.length; i++) { if (list[i].code === code) { return list[i]; } }
    return list[0] || { code: 'USD', symbol: '$', label: 'USD', name: 'US dollar', krwPer: CFG.exchangeRate.krwPerUsd, decimals: 2 };
  }
  function fmtMoney(n, cur) {
    cur = cur || currencyByCode(state.currency);
    var v = (Number(n) || 0) / cur.krwPer;
    return '≈ ' + cur.symbol + v.toLocaleString('en-US', { minimumFractionDigits: cur.decimals, maximumFractionDigits: cur.decimals });
  }
  function rateNote(cur) {
    cur = cur || currencyByCode(state.currency);
    var r = cur.krwPer.toLocaleString('en-US', { maximumFractionDigits: 4 });
    return cur.symbol + '1 ≈ ₩' + r;
  }
  function clampInt(v, lo, hi, fallback) {
    var n = parseInt(v, 10);
    if (!isFinite(n)) { n = fallback; }
    return Math.min(hi, Math.max(lo, n));
  }
  function toInt(v, fallback) {
    var n = parseInt(v, 10);
    return isFinite(n) ? n : fallback;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ------------------------------------------------------- best pass combo (DP) */
  function bestPassCombo(days, passes) {
    var maxDays = days + 7;
    var dp = new Array(maxDays + 1);
    dp[0] = { cost: 0, list: [] };
    function better(a, b) {
      // a, b: {cost, list}
      if (!b) { return true; }
      if (a.cost !== b.cost) { return a.cost < b.cost; }
      if (a.list.length !== b.list.length) { return a.list.length < b.list.length; }
      var ad = a.list.map(function (p) { return p.days; }).sort(function (x, y) { return y - x; });
      var bd = b.list.map(function (p) { return p.days; }).sort(function (x, y) { return y - x; });
      for (var i = 0; i < ad.length; i++) {
        if (ad[i] !== bd[i]) { return ad[i] > bd[i]; }
      }
      return false;
    }
    for (var d = 1; d <= maxDays; d++) {
      var best = null;
      for (var i = 0; i < passes.length; i++) {
        var p = passes[i];
        if (d >= p.days && dp[d - p.days]) {
          var cand = { cost: dp[d - p.days].cost + p.price, list: dp[d - p.days].list.concat([p]) };
          if (better(cand, best)) { best = cand; }
        }
      }
      dp[d] = best;
    }
    var win = null;
    var winDays = 0;
    for (var cov = days; cov <= maxDays; cov++) {
      if (!dp[cov]) { continue; }
      var c = dp[cov];
      if (!win || c.cost < win.cost ||
        (c.cost === win.cost && (c.list.length < win.list.length ||
          (c.list.length === win.list.length && cov < winDays)))) {
        win = c; winDays = cov;
      }
    }
    return { cost: win ? win.cost : 0, list: win ? win.list.slice() : [], covered: winDays };
  }

  /* ---------------------------------------------------------------- calculator */
  function calc(s) {
    var days = clampInt(s.days, 1, 30, CFG.defaults.days);
    var rides = clampInt(s.ridesPerDay, 0, 20, CFG.defaults.ridesPerDay);
    var fare = clampInt(s.fare, 500, 10000, CFG.defaults.fare);
    var exRides = s.excluded ? clampInt(s.excludedRidesPerDay, 0, 10, CFG.defaults.excludedRidesPerDay) : 0;
    var exFare = s.excluded ? clampInt(s.excludedFare, 500, 30000, CFG.defaults.excludedFare) : 0;

    var coveredFare = days * rides * fare;
    var excludedCost = days * exRides * exFare;
    var tmoneyCard = s.hasTmoney ? 0 : CFG.fares.tmoneyCard;
    var tmoneyTotal = coveredFare + excludedCost + tmoneyCard;

    var combo = bestPassCombo(days, CFG.passes);
    var cardCost = CFG.fares.climateCard;
    var passBase = combo.cost + cardCost;
    var foreignFee = s.foreignCard ? Math.round(passBase * CFG.foreignCardFee.rate) : 0;
    var tmoneyCardForExcluded = (excludedCost > 0 && !s.hasTmoney) ? CFG.fares.tmoneyCard : 0;
    var climateTotal = passBase + foreignFee + excludedCost + tmoneyCardForExcluded;

    var savings = tmoneyTotal - climateTotal;
    var winner = savings > 0 ? 'climate' : (savings < 0 ? 'tmoney' : 'tie');
    var fixedClimate = passBase + foreignFee;
    var breakEvenPerDay = (fixedClimate / (days * fare)) || 0;
    var passPerDay = combo.cost / days;

    return {
      days: days, rides: rides, fare: fare, exRides: exRides, exFare: exFare,
      coveredFare: coveredFare, excludedCost: excludedCost, tmoneyCard: tmoneyCard, tmoneyTotal: tmoneyTotal,
      combo: combo, cardCost: cardCost, foreignFee: foreignFee,
      tmoneyCardForExcluded: tmoneyCardForExcluded, climateTotal: climateTotal,
      savings: savings, absSavings: Math.abs(savings), winner: winner,
      breakEvenPerDay: breakEvenPerDay, passPerDay: passPerDay
    };
  }

  /* ------------------------------------------------------------ state & storage */
  var state = {
    days: CFG.defaults.days,
    ridesPerDay: CFG.defaults.ridesPerDay,
    fare: CFG.defaults.fare,
    excluded: CFG.defaults.excluded,
    excludedRidesPerDay: CFG.defaults.excludedRidesPerDay,
    excludedFare: CFG.defaults.excludedFare,
    hasTmoney: CFG.defaults.hasTmoney,
    foreignCard: CFG.defaults.foreignCard,
    currency: (CFG.currencies && CFG.currencies.default) || 'USD',
    destinations: CFG.showThis.destination.slots.map(function (s) { return { label: s.label, address: '' }; }),
    customText: '',
    allergies: []
  };

  function loadSaved() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { return null; }
      var o = JSON.parse(raw);
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }
  function applyQuery() {
    var q = new URLSearchParams(location.search);
    if (!q.toString()) { return false; }
    var any = false;
    function num(key, field, lo, hi) {
      if (q.has(key)) {
        var v = parseInt(q.get(key), 10);
        if (isFinite(v)) { state[field] = Math.min(hi, Math.max(lo, v)); any = true; }
      }
    }
    num('d', 'days', 1, 30);
    num('r', 'ridesPerDay', 0, 20);
    num('f', 'fare', 500, 10000);
    num('e', 'excludedRidesPerDay', 0, 10);
    num('ef', 'excludedFare', 500, 30000);
    if (q.has('ex')) { state.excluded = q.get('ex') === '1'; any = true; }
    if (q.has('tm')) { state.hasTmoney = q.get('tm') === '1'; any = true; }
    if (q.has('fc')) { state.foreignCard = q.get('fc') === '1'; any = true; }
    return any;
  }
  function shareUrl() {
    var q = new URLSearchParams();
    q.set('d', state.days);
    q.set('r', state.ridesPerDay);
    q.set('f', state.fare);
    if (state.excluded) {
      q.set('ex', '1');
      q.set('e', state.excludedRidesPerDay);
      q.set('ef', state.excludedFare);
    }
    q.set('tm', state.hasTmoney ? '1' : '0');
    q.set('fc', state.foreignCard ? '1' : '0');
    return CFG.siteUrl + '?' + q.toString();
  }

  /* --------------------------------------------------------------- calculator UI */
  var els = {};
  function cacheCalcEls() {
    els.days = $('#days');
    els.rides = $('#rides');
    els.fare = $('#fare');
    els.excluded = $('#excluded');
    els.excludedFields = $('#excluded-fields');
    els.excludedRides = $('#excludedRides');
    els.excludedFare = $('#excludedFare');
    els.hasTmoney = $('#hasTmoney');
    els.foreignCard = $('#foreignCard');
    els.verdict = $('#verdict');
    els.verdictBadge = $('#verdict-badge');
    els.verdictSave = $('#verdict-save');
    els.verdictUsd = $('#verdict-usd');
    els.verdictSub = $('#verdict-sub');
    els.tmoneyTotal = $('#tmoney-total');
    els.tmoneyUsd = $('#tmoney-usd');
    els.tmoneyBreakdown = $('#tmoney-breakdown');
    els.tmoneyOption = $('#option-tmoney');
    els.climateTotal = $('#climate-total');
    els.climateUsd = $('#climate-usd');
    els.climateBreakdown = $('#climate-breakdown');
    els.climateOption = $('#option-climate');
    els.comboChips = $('#combo-chips');
    els.breakeven = $('#breakeven');
    els.resultNote = $('#result-note');
    els.resultRate = $('#result-rate');
    els.toast = $('#toast');
  }

  function writeForm() {
    els.days.value = state.days;
    els.rides.value = state.ridesPerDay;
    els.fare.value = state.fare;
    els.excluded.checked = !!state.excluded;
    els.excludedRides.value = state.excludedRidesPerDay;
    els.excludedFare.value = state.excludedFare;
    els.hasTmoney.checked = !!state.hasTmoney;
    els.foreignCard.checked = !!state.foreignCard;
    els.excludedFields.hidden = !state.excluded;
  }

  function readForm() {
    state.days = clampInt(els.days.value, 1, 30, CFG.defaults.days);
    state.ridesPerDay = clampInt(els.rides.value, 0, 20, CFG.defaults.ridesPerDay);
    state.fare = clampInt(els.fare.value, 500, 10000, CFG.defaults.fare);
    state.excluded = !!els.excluded.checked;
    state.excludedRidesPerDay = clampInt(els.excludedRides.value, 0, 10, CFG.defaults.excludedRidesPerDay);
    state.excludedFare = clampInt(els.excludedFare.value, 500, 30000, CFG.defaults.excludedFare);
    state.hasTmoney = !!els.hasTmoney.checked;
    state.foreignCard = !!els.foreignCard.checked;
  }

  function markChips() {
    $$('#day-presets .chip').forEach(function (c) {
      c.classList.toggle('is-on', parseInt(c.dataset.days, 10) === state.days);
      c.setAttribute('aria-pressed', parseInt(c.dataset.days, 10) === state.days ? 'true' : 'false');
    });
    $$('#ride-presets .chip').forEach(function (c) {
      c.classList.toggle('is-on', parseInt(c.dataset.rides, 10) === state.ridesPerDay);
      c.setAttribute('aria-pressed', parseInt(c.dataset.rides, 10) === state.ridesPerDay ? 'true' : 'false');
    });
    $$('[data-fare]').forEach(function (c) {
      c.classList.toggle('is-on', parseInt(c.dataset.fare, 10) === state.fare);
    });
    $$('[data-exfare]').forEach(function (c) {
      c.classList.toggle('is-on', parseInt(c.dataset.exfare, 10) === state.excludedFare);
    });
  }

  function breakdownLi(label, amount) {
    return '<li><span>' + esc(label) + '</span><span>' + fmtKrw(amount) + '</span></li>';
  }

  function markCurrencyChips() {
    var cur = currencyByCode(state.currency);
    $$('#currency-chips .cur-chip').forEach(function (b) {
      var on = b.dataset.currency === cur.code;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (els.resultRate) { els.resultRate.textContent = rateNote(cur); }
  }

  function renderCurrencyChips() {
    var host = $('#currency-chips');
    if (!host) { return; }
    host.innerHTML = currencyList().map(function (c) {
      return '<button type="button" class="chip cur-chip" data-currency="' + esc(c.code) + '" aria-pressed="false" title="' + esc(c.name) + ' — ₩' + c.krwPer + ' per 1 ' + esc(c.code) + '">' +
        esc(c.label) + ' ' + esc(c.symbol) + '</button>';
    }).join('');
    $$('.cur-chip', host).forEach(function (b) {
      b.addEventListener('click', function () {
        state.currency = b.dataset.currency;
        saveState();
        renderResult();
      });
    });
    markCurrencyChips();
  }

  function renderResult() {
    var r = calc(state);
    var cur = currencyByCode(state.currency);

    /* verdict */
    els.verdict.classList.remove('is-climate', 'is-tmoney', 'is-tie');
    els.verdict.classList.add('is-' + r.winner);
    els.tmoneyOption.classList.toggle('is-winner', r.winner === 'tmoney');
    els.climateOption.classList.toggle('is-winner', r.winner === 'climate');
    if (r.winner === 'climate') {
      els.verdictBadge.textContent = '🎉 Climate Card wins';
      els.verdictSave.textContent = fmtKrw(r.absSavings);
      els.verdictUsd.textContent = fmtMoney(r.absSavings, cur);
      els.verdictSub.textContent = 'The Climate Card is cheaper by ' + fmtKrw(r.absSavings) + ' for your ' + r.days + '-day trip.';
    } else if (r.winner === 'tmoney') {
      els.verdictBadge.textContent = '🎫 T-money wins';
      els.verdictSave.textContent = fmtKrw(r.absSavings);
      els.verdictUsd.textContent = fmtMoney(r.absSavings, cur);
      els.verdictSub.textContent = 'Paying per ride with T-money is cheaper by ' + fmtKrw(r.absSavings) + ' for your ' + r.days + '-day trip.';
    } else {
      els.verdictBadge.textContent = '🤝 It\'s a tie';
      els.verdictSave.textContent = '₩0';
      els.verdictUsd.textContent = 'Both cost ' + fmtKrw(r.tmoneyTotal) + ' · ' + fmtMoney(r.tmoneyTotal, cur);
      els.verdictSub.textContent = 'Both options cost the same — pick whichever is easier for you.';
    }

    /* T-money card */
    els.tmoneyTotal.textContent = fmtKrw(r.tmoneyTotal);
    els.tmoneyUsd.textContent = fmtMoney(r.tmoneyTotal, cur);
    var tm = [];
    tm.push(breakdownLi(r.rides + ' rides/day × ' + r.days + ' days × ' + fmtKrw(r.fare), r.coveredFare));
    tm.push(r.tmoneyCard ? breakdownLi('T-money card (₩' + CFG.fares.tmoneyCard.toLocaleString('en-US') + ')', r.tmoneyCard) : breakdownLi('T-money card — already owned', 0));
    if (r.excludedCost > 0) {
      tm.push(breakdownLi('Excluded-line rides: ' + r.exRides + '/day × ' + r.days + ' × ' + fmtKrw(r.exFare), r.excludedCost));
    }
    els.tmoneyBreakdown.innerHTML = tm.join('');

    /* Climate Card */
    els.climateTotal.textContent = fmtKrw(r.climateTotal);
    els.climateUsd.textContent = fmtMoney(r.climateTotal, cur);
    var counts = {};
    r.combo.list.forEach(function (p) { counts[p.days] = (counts[p.days] || 0) + 1; });
    var chips = [];
    Object.keys(counts).sort(function (a, b) { return b - a; }).forEach(function (d) {
      var p = CFG.passes.filter(function (x) { return x.days === parseInt(d, 10); })[0];
      chips.push('<span class="combo-chip">' + esc(p ? p.label : d + '-day pass') + ' ×' + counts[d] + '</span>');
    });
    els.comboChips.innerHTML = chips.join('');
    var cl = [];
    cl.push(breakdownLi('Pass combo: ' + r.combo.list.map(function (p) { return p.label; }).join(' + '), r.combo.cost));
    cl.push(breakdownLi('Physical Climate Card (reusable)', r.cardCost));
    if (r.foreignFee) { cl.push(breakdownLi('Foreign card fee (3.7%)', r.foreignFee)); }
    if (r.excludedCost > 0) { cl.push(breakdownLi('Excluded-line rides (paid by T-money)', r.excludedCost)); }
    if (r.tmoneyCardForExcluded) { cl.push(breakdownLi('T-money card for excluded rides', r.tmoneyCardForExcluded)); }
    els.climateBreakdown.innerHTML = cl.join('');

    /* notes */
    var be = '📊 Break-even: the Climate Card pays off from about ' + (Math.ceil(r.breakEvenPerDay * 10) / 10).toFixed(1) +
      ' covered rides a day (at ' + fmtKrw(r.fare) + '/ride, including the ' + fmtKrw(r.cardCost) + ' card' +
      (r.foreignFee ? ' and 3.7% fee' : '') + '). The pass works out to ' + fmtKrw(Math.round(r.passPerDay)) + '/day.';
    els.breakeven.textContent = be;

    var note;
    if (r.winner === 'climate' && r.excludedCost > 0) {
      note = '⚠️ The Climate Card does not cover excluded lines (Airport Railroad from Incheon Airport, Sinbundang, GTX, stations outside Seoul). Those ' + fmtKrw(r.excludedCost) + ' are added to both options as T-money fares.';
    } else if (r.winner === 'climate') {
      note = 'Tip: charge the pass on the morning your trip starts — short-term passes cannot be charged in advance, and validity starts at 04:00 on the charge day.';
    } else if (r.winner === 'tmoney') {
      note = 'With this many rides, T-money is cheaper than any Climate Card pass. Remember to tap out — transfers within 30 minutes are free.';
    } else {
      note = 'A 7-day youth pass (₩13,000, ages 13–18) or skipping the card fee can tip the balance.';
    }
    els.resultNote.textContent = note;

    markChips();
    markCurrencyChips();
  }

  function recalc(save) {
    readForm();
    renderResult();
    if (save !== false) { saveState(); }
  }

  function bindCalc() {
    var form = $('#calc-form');
    form.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'excluded') {
        els.excludedFields.hidden = !els.excluded.checked;
      }
      recalc();
    });
    form.addEventListener('change', function (e) {
      if (e.target && e.target.type === 'number') {
        // clamp on blur/change and write back the sanitized value
        var t = e.target;
        var lo = parseInt(t.min, 10), hi = parseInt(t.max, 10);
        if (isFinite(lo) && isFinite(hi)) {
          t.value = clampInt(t.value, lo, hi, isFinite(parseInt(t.defaultValue, 10)) ? parseInt(t.defaultValue, 10) : lo);
        }
        recalc();
      }
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); });

    $$('.step-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var map = { days: els.days, rides: els.rides };
        var input = map[btn.dataset.step];
        if (!input) { return; }
        var cur = parseInt(input.value, 10);
        if (!isFinite(cur)) { cur = 0; }
        cur += parseInt(btn.dataset.dir, 10);
        input.value = cur;
        recalc();
        input.focus();
      });
    });

    $$('#day-presets .chip').forEach(function (c) {
      c.addEventListener('click', function () { els.days.value = c.dataset.days; recalc(); });
    });
    $$('#ride-presets .chip').forEach(function (c) {
      c.addEventListener('click', function () { els.rides.value = c.dataset.rides; recalc(); });
    });
    $$('[data-fare]').forEach(function (c) {
      c.addEventListener('click', function () { els.fare.value = c.dataset.fare; recalc(); });
    });
    $$('[data-exfare]').forEach(function (c) {
      c.addEventListener('click', function () { els.excludedFare.value = c.dataset.exfare; recalc(); });
    });
    $$('#trip-presets .chip').forEach(function (c) {
      c.addEventListener('click', function () {
        var p = CFG.presets.filter(function (x) { return x.id === c.dataset.preset; })[0];
        if (!p) { return; }
        state.days = p.days; state.ridesPerDay = p.ridesPerDay; state.fare = p.fare;
        state.excluded = !!p.excluded;
        writeForm();
        recalc();
      });
    });

    $('#copy-link').addEventListener('click', function () {
      var url = shareUrl();
      function ok() {
        els.toast.textContent = 'Link copied ✓';
        els.toast.classList.add('show');
        setTimeout(function () { els.toast.classList.remove('show'); }, 2200);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(ok, fallback);
      } else { fallback(); }
      function fallback() {
        try {
          var ta = document.createElement('textarea');
          ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
          ok();
        } catch (e) { window.prompt('Copy this link:', url); }
      }
      try { history.replaceState(null, '', location.pathname + new URL(url).search); } catch (e) { /* ignore */ }
    });

    $('#reset-btn').addEventListener('click', function () {
      state.days = CFG.defaults.days;
      state.ridesPerDay = CFG.defaults.ridesPerDay;
      state.fare = CFG.defaults.fare;
      state.excluded = CFG.defaults.excluded;
      state.excludedRidesPerDay = CFG.defaults.excludedRidesPerDay;
      state.excludedFare = CFG.defaults.excludedFare;
      state.hasTmoney = CFG.defaults.hasTmoney;
      state.foreignCard = CFG.defaults.foreignCard;
      writeForm();
      recalc();
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    });
  }

  /* ------------------------------------------------------------------ static UI */
  function renderEmergency() {
    var E = CFG.emergency;
    if (!E) { return; }
    $('#emergency-kicker').textContent = E.kicker;
    $('#emergency-title').textContent = E.title;
    $('#emergency-subtitle').textContent = E.subtitle;
    $('#emergency-note').textContent = E.note;
    $('#emergency-grid').innerHTML = E.items.map(function (it) {
      return '<a class="emergency-btn" href="' + esc(it.tel) + '" aria-label="Call ' + esc(it.number) + ' ' + esc(it.label) + '">' +
        '<span class="em-icon" aria-hidden="true">' + it.icon + '</span>' +
        '<span class="em-body"><span class="em-number">' + esc(it.number) + '</span>' +
        '<span class="em-label">' + esc(it.label) + '</span>' +
        '<span class="em-sub">' + esc(it.sub) + '</span></span>' +
        '<span class="em-call" aria-hidden="true">Call</span></a>';
    }).join('');
  }

  function renderKoFi() {
    var K = CFG.koFi;
    var host = $('#kofi-line');
    if (!K || !host) { return; }
    host.innerHTML = '<span class="kofi-text">' + esc(K.text) + '</span>' +
      '<a class="kofi-btn" href="' + esc(K.url) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(K.cta + ' — ' + K.note) + '">' + esc(K.cta) + '</a>';
  }

  function renderCustomStatic() {
    var C = CFG.showThis.custom;
    if (!C) { return; }
    $('#custom-kicker').textContent = C.kicker;
    $('#custom-title').textContent = C.title;
    $('#custom-sub').textContent = C.subtitle;
    $('#custom-text').placeholder = C.placeholder;
    $('#custom-show-btn').textContent = C.showCta;
    $('#custom-google').textContent = C.google.label;
    $('#custom-papago').textContent = C.papago.label;
    $('#custom-translate-hint').textContent = C.translateHint;
  }

  function renderStatic() {
    $('#verified-badge').textContent = CFG.verifiedBadge;
    $('#result-date').textContent = 'Fares & rules checked ' + CFG.verifiedDate;
    $('#guides-kicker').textContent = CFG.guides.kicker;
    $('#guides-title').textContent = CFG.guides.title;
    $('#guides-sub').textContent = CFG.guides.subtitle;
    $('#show-intro-text').textContent = CFG.showThis.intro;
    $('#footer-disclaimer').textContent = CFG.disclaimer;

    renderCurrencyChips();
    renderEmergency();
    renderKoFi();
    renderCustomStatic();

    /* tips */
    $('#tips-grid').innerHTML = CFG.tips.map(function (t) {
      return '<article class="tip-card"><span class="tip-icon" aria-hidden="true">' + t.icon + '</span>' +
        '<h3>' + esc(t.title) + '</h3><ul>' + t.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></article>';
    }).join('');

    /* coverage */
    $('#coverage-included').innerHTML = CFG.coverage.included.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('');
    $('#coverage-excluded').innerHTML = CFG.coverage.excluded.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('');
    $('#coverage-notes').innerHTML = CFG.coverage.notes.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('');

    /* guides */
    $('#guides-grid').innerHTML = CFG.guides.items.map(function (g) {
      return '<article class="guide-card"><div class="guide-top"><span class="guide-no">' + esc(g.no) + '</span><span class="guide-price">' + esc(g.price) + '</span></div>' +
        '<h3>' + esc(g.title) + '</h3><p>' + esc(g.desc) + '</p>' +
        '<a class="guide-cta" href="' + esc(g.url) + '" target="_blank" rel="noopener">' + esc(g.cta) + ' →</a></article>';
    }).join('');

    /* sources */
    $('#sources-list').innerHTML = CFG.sources.map(function (s) {
      return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a></li>';
    }).join('');
  }

  /* ------------------------------------------------------------------ Show This */
  var allergySelection = {};   // key -> true (kept in sync with state.allergies)
  var overlayReturnFocus = null;

  function allergyItems() { return CFG.showThis.allergy.items; }
  function selectedAllergyItems() {
    return allergyItems().filter(function (it) { return !!allergySelection[it.key]; });
  }
  function allergySentence(items) {
    var ko = items.map(function (i) { return i.ko; }).join(', ') + ' 빼주세요';
    var rom = items.map(function (i) { return i.rom; }).join(', ') + ' ppaejuseyo';
    var ens = items.map(function (i) { return i.en; });
    var enList;
    if (ens.length === 1) { enList = ens[0]; }
    else if (ens.length === 2) { enList = ens[0] + ' or ' + ens[1]; }
    else { enList = ens.slice(0, -1).join(', ') + ', or ' + ens[ens.length - 1]; }
    var en = 'No ' + enList + ', please. ' + CFG.showThis.allergy.subEn;
    return { ko: ko, rom: rom, en: en };
  }

  function renderShowThis() {
    var host = $('#show-categories');
    var A = CFG.showThis.allergy;
    var D = CFG.showThis.destination;
    var html = CFG.showThis.categories.map(function (cat) {
      var inner = '';
      cat.cards.forEach(function (c) {
        if (c.special === 'allergy') {
          inner += '<div class="allergy-panel" id="allergy-panel">' +
            '<h3>🤧 ' + esc(c.ko) + ' <span class="hint" style="font-weight:600">(' + esc(c.rom) + ')</span></h3>' +
            '<p class="hint">' + esc(A.hint) + '</p>' +
            '<div class="allergy-chips" role="group" aria-label="Select food allergies">' +
            A.items.map(function (it) {
              return '<label class="allergy-chip"><input type="checkbox" data-allergen="' + esc(it.key) + '">' +
                '<span class="a-ko" lang="ko">' + esc(it.ko) + '</span><span class="a-en">' + esc(it.en) + '</span></label>';
            }).join('') +
            '</div>' +
            '<div class="allergy-preview">' +
            '<div><div class="allergy-preview-ko" id="allergy-preview-ko" lang="ko"></div>' +
            '<div class="allergy-preview-en" id="allergy-preview-en"></div></div>' +
            '<button type="button" class="btn-show-allergy" id="show-allergy-btn" disabled>Show allergy card ▸</button>' +
            '</div></div>';
        } else if (c.special === 'destination') {
          inner += '<div class="dest-panel" id="dest-panel">' +
            '<h3>📍 ' + esc(D.label) + '</h3>' +
            '<p class="hint">' + esc(D.hint) + '</p>' +
            '<div class="dest-slots" id="dest-slots"></div>' +
            '</div>' +
            '<button type="button" class="phrase-card special" data-cat="' + esc(cat.id) + '" data-card="' + esc(c.id) + '" data-special="destination">' +
            '<span class="p-ko" lang="ko">' + esc(c.ko) + '</span>' +
            '<span class="p-rom">' + esc(c.rom) + '</span>' +
            '<span class="p-en">' + esc(c.en) + '</span>' +
            '<span class="p-show">Show ▸</span></button>';
        } else {
          inner += '<button type="button" class="phrase-card" data-cat="' + esc(cat.id) + '" data-card="' + esc(c.id) + '">' +
            '<span class="p-ko" lang="ko">' + esc(c.ko) + '</span>' +
            '<span class="p-rom">' + esc(c.rom) + '</span>' +
            '<span class="p-en">' + esc(c.en) + '</span>' +
            '<span class="p-show">Show ▸</span></button>';
        }
      });
      return '<section class="show-category" data-cat="' + esc(cat.id) + '" aria-label="' + esc(cat.title) + '">' +
        '<div class="cat-head"><span class="cat-icon" aria-hidden="true">' + cat.icon + '</span>' +
        '<div><h2>' + esc(cat.title) + '</h2><p>' + esc(cat.subtitle) + '</p></div></div>' +
        '<div class="phrase-grid">' + inner + '</div></section>';
    }).join('');
    host.innerHTML = html;

    /* bind phrase cards */
    $$('.phrase-card', host).forEach(function (card) {
      card.addEventListener('click', function () {
        var cat = findCategory(card.dataset.cat);
        var c = cat ? cat.cards.filter(function (x) { return x.id === card.dataset.card; })[0] : null;
        if (!c) { return; }
        if (c.special === 'destination') {
          var first = 0;
          for (var k = 0; k < state.destinations.length; k++) {
            if ((state.destinations[k].address || '').trim()) { first = k; break; }
          }
          openDestination(first);
        } else {
          openOverlay({ cat: cat.icon + ' ' + cat.title, ko: c.ko, rom: c.rom, en: c.en, address: '', hint: 'Show this screen to the person in front of you.' });
        }
      });
    });

    /* allergy selection */
    $$('input[data-allergen]', host).forEach(function (cb) {
      cb.addEventListener('change', function () {
        if (cb.checked) { allergySelection[cb.dataset.allergen] = true; }
        else { delete allergySelection[cb.dataset.allergen]; }
        state.allergies = Object.keys(allergySelection);
        saveState();
        updateAllergyPreview();
      });
    });
    $('#show-allergy-btn').addEventListener('click', function () {
      var items = selectedAllergyItems();
      if (!items.length) { return; }
      var s = allergySentence(items);
      openOverlay({
        cat: '🍜 Food / Dining · Allergy',
        sub: CFG.showThis.allergy.subKo,
        ko: s.ko,
        rom: s.rom,
        en: s.en,
        address: '',
        hint: 'Show this screen to the restaurant staff before ordering.'
      });
    });

    /* destination slots (3 saved taxi addresses) + custom big-text card */
    renderDestSlots();
    bindCustomCard();
    updateAllergyPreview();
    syncDestUI();
  }

  function renderDestSlots() {
    var D = CFG.showThis.destination;
    var host = $('#dest-slots');
    if (!host) { return; }
    host.innerHTML = D.slots.map(function (s, i) {
      var inputId = i === 0 ? 'dest-input' : 'dest-input-' + i;
      var savedId = i === 0 ? 'dest-saved' : 'dest-saved-' + i;
      return '<div class="dest-slot" data-slot="' + i + '">' +
        '<div class="dest-slot-top">' +
        '<input type="text" class="dest-label" id="dest-label-' + i + '" maxlength="24" autocomplete="off" value="' + esc(s.label) + '" aria-label="Slot ' + (i + 1) + ' label">' +
        '<span class="dest-saved off" id="' + savedId + '">' + esc(D.notSavedText) + '</span>' +
        '</div>' +
        '<input type="text" class="dest-address" id="' + inputId + '" lang="ko" autocomplete="off" placeholder="' + esc(D.placeholder) + '" aria-label="' + esc(s.label) + ' address in Korean">' +
        '<div class="dest-slot-actions">' +
        '<button type="button" class="btn secondary small dest-show-btn" data-show-slot="' + i + '">' + esc(D.showCta) + '</button>' +
        '<button type="button" class="btn ghost small dest-clear-btn" data-clear-slot="' + i + '">' + esc(D.clearCta) + '</button>' +
        '</div></div>';
    }).join('');

    D.slots.forEach(function (s, i) {
      var labelEl = $('#dest-label-' + i);
      var addrEl = $(i === 0 ? '#dest-input' : '#dest-input-' + i);
      if (labelEl) {
        labelEl.addEventListener('input', function () {
          state.destinations[i].label = labelEl.value;
          saveState();
        });
        labelEl.addEventListener('blur', function () {
          if (!labelEl.value.trim()) {
            labelEl.value = s.label;
            state.destinations[i].label = s.label;
            saveState();
          }
        });
      }
      if (addrEl) {
        addrEl.addEventListener('input', function () {
          state.destinations[i].address = addrEl.value;
          saveState();
          updateDestSaved();
        });
      }
    });
    $$('[data-show-slot]', host).forEach(function (btn) {
      btn.addEventListener('click', function () { openDestination(parseInt(btn.dataset.showSlot, 10)); });
    });
    $$('[data-clear-slot]', host).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = parseInt(btn.dataset.clearSlot, 10);
        state.destinations[i] = { label: D.slots[i].label, address: '' };
        saveState();
        syncDestUI();
      });
    });
  }

  function normalizeDestinations(arr) {
    return CFG.showThis.destination.slots.map(function (s, i) {
      var def = { label: s.label, address: '' };
      var src = Array.isArray(arr) ? arr[i] : null;
      if (src && typeof src === 'object') {
        if (typeof src.label === 'string' && src.label.trim()) { def.label = src.label; }
        if (typeof src.address === 'string') { def.address = src.address; }
      }
      return def;
    });
  }

  function syncDestUI() {
    var D = CFG.showThis.destination;
    D.slots.forEach(function (s, i) {
      var labelEl = $('#dest-label-' + i);
      var addrEl = $(i === 0 ? '#dest-input' : '#dest-input-' + i);
      var slot = state.destinations[i] || { label: s.label, address: '' };
      if (labelEl) { labelEl.value = slot.label || s.label; }
      if (addrEl) { addrEl.value = slot.address || ''; }
    });
    updateDestSaved();
  }

  function openDestination(i) {
    var D = CFG.showThis.destination;
    var cat = findCategory('taxi');
    var card = cat ? cat.cards.filter(function (x) { return x.special === 'destination'; })[0] : null;
    var slot = state.destinations[i] || { label: D.slots[i].label, address: '' };
    var addr = (slot.address || '').trim();
    var label = (slot.label || '').trim() || D.slots[i].label;
    openOverlay({
      cat: (cat ? cat.icon + ' ' + cat.title : '🚕 Taxi / Directions'),
      sub: label,
      ko: card ? card.ko : '여기로 가 주세요',
      rom: card ? card.rom : 'Yeogiro ga juseyo',
      en: addr ? D.subEn : (card ? card.en : 'Please take me here.'),
      address: addr,
      hint: addr ? 'Show this screen to the driver.' : D.emptyHint
    });
  }

  function updateCustomUI() {
    var C = CFG.showThis.custom;
    var ta = $('#custom-text');
    var btn = $('#custom-show-btn');
    var g = $('#custom-google');
    var p = $('#custom-papago');
    if (!ta || !C || !btn || !g || !p) { return; }
    var text = (state.customText || '').trim();
    btn.disabled = !text;
    g.href = C.google.base + encodeURIComponent(text);
    p.href = C.papago.base + encodeURIComponent(text);
    [g, p].forEach(function (a) {
      a.classList.toggle('is-off', !text);
      a.setAttribute('aria-disabled', text ? 'false' : 'true');
    });
    var hint = $('#custom-translate-hint');
    if (hint) { hint.textContent = text ? C.translateHint : C.translateEmptyHint; }
  }

  function bindCustomCard() {
    var C = CFG.showThis.custom;
    var ta = $('#custom-text');
    if (!ta || !C) { return; }
    ta.value = state.customText || '';
    ta.addEventListener('input', function () {
      state.customText = ta.value;
      saveState();
      updateCustomUI();
    });
    $('#custom-show-btn').addEventListener('click', function () {
      var text = (state.customText || '').trim();
      if (!text) { return; }
      openOverlay({
        cat: C.overlayCat, sub: '', ko: text, rom: '', en: '',
        address: '', hint: C.overlayHint, custom: true
      });
    });
    ['#custom-google', '#custom-papago'].forEach(function (sel) {
      var a = $(sel);
      if (a) { a.addEventListener('click', function (e) { if (!(state.customText || '').trim()) { e.preventDefault(); } }); }
    });
    updateCustomUI();
  }

  function findCategory(id) {
    return CFG.showThis.categories.filter(function (c) { return c.id === id; })[0];
  }

  function updateAllergyPreview() {
    var items = selectedAllergyItems();
    var pko = $('#allergy-preview-ko');
    var pen = $('#allergy-preview-en');
    var btn = $('#show-allergy-btn');
    if (!pko) { return; }
    if (!items.length) {
      pko.textContent = '견과류, 해산물 빼주세요 …';
      pen.textContent = 'Select allergens above — they combine into one card.';
      btn.disabled = true;
      return;
    }
    var s = allergySentence(items);
    pko.textContent = s.ko;
    pen.textContent = s.en;
    btn.disabled = false;
  }

  function updateDestSaved() {
    var D = CFG.showThis.destination;
    D.slots.forEach(function (s, i) {
      var badge = $(i === 0 ? '#dest-saved' : '#dest-saved-' + i);
      if (!badge) { return; }
      var slot = state.destinations[i] || { address: '' };
      var has = !!(slot.address || '').trim();
      badge.textContent = has ? D.savedText : D.notSavedText;
      badge.classList.toggle('off', !has);
    });
  }

  /* ---------------------------------------------------------------- overlay */
  function openOverlay(o) {
    var ov = $('#show-overlay');
    overlayReturnFocus = document.activeElement;
    $('#overlay-cat').textContent = o.cat || 'Show This';
    var sub = $('#overlay-sub');
    if (o.sub) { sub.textContent = o.sub; sub.hidden = false; } else { sub.textContent = ''; sub.hidden = true; }
    $('#overlay-ko').textContent = o.ko || '';
    var romEl = $('#overlay-rom');
    romEl.textContent = o.rom || '';
    romEl.hidden = !o.rom;
    var addr = $('#overlay-address');
    if (o.address) { addr.textContent = o.address; addr.hidden = false; } else { addr.textContent = ''; addr.hidden = true; }
    var enEl = $('#overlay-en');
    enEl.textContent = o.en || '';
    enEl.hidden = !o.en;
    $('#overlay-hint').textContent = o.hint || '';
    ov.classList.toggle('is-custom', !!o.custom);
    ov.hidden = false;
    document.body.classList.add('overlay-open');
    document.documentElement.style.overflow = 'hidden';
    try {
      if (ov.requestFullscreen && !document.fullscreenElement) {
        var p = ov.requestFullscreen();
        if (p && p.catch) { p.catch(function () {}); }
      }
    } catch (e) { /* fullscreen not available — overlay is already fixed full-screen */ }
    var closeBtn = $('#overlay-close');
    if (closeBtn && closeBtn.focus) { closeBtn.focus(); }
  }

  function closeOverlay() {
    var ov = $('#show-overlay');
    if (ov.hidden) { return; }
    ov.hidden = true;
    document.body.classList.remove('overlay-open');
    document.documentElement.style.overflow = '';
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        var p = document.exitFullscreen();
        if (p && p.catch) { p.catch(function () {}); }
      }
    } catch (e) { /* ignore */ }
    if (overlayReturnFocus && overlayReturnFocus.focus) { overlayReturnFocus.focus(); }
  }

  function bindOverlay() {
    $('#overlay-close').addEventListener('click', closeOverlay);
    $('#overlay-close-top').addEventListener('click', closeOverlay);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeOverlay(); }
    });
    document.addEventListener('fullscreenchange', function () {
      // If the user exits fullscreen with Esc, the overlay stays until Close is tapped,
      // except when the browser itself handles Esc — we close the overlay too.
      if (!document.fullscreenElement && !$('#show-overlay').hidden) {
        // do not auto-close on programmatic exit; nothing needed
      }
    });
  }

  /* ------------------------------------------------------------------ tabs */
  function bindTabs() {
    var tabs = $$('.tab');
    function activate(id, focus) {
      tabs.forEach(function (t) {
        var on = t.dataset.tab === id;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        if (on && focus) { t.focus(); }
      });
      var calc = $('#panel-calc'), show = $('#panel-show');
      calc.hidden = id !== 'calc';
      show.hidden = id !== 'show';
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { activate(t.dataset.tab); });
      t.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight') { next = (i + 1) % tabs.length; }
        else if (e.key === 'ArrowLeft') { next = (i - 1 + tabs.length) % tabs.length; }
        else if (e.key === 'Home') { next = 0; }
        else if (e.key === 'End') { next = tabs.length - 1; }
        if (next !== null) { e.preventDefault(); activate(tabs[next].dataset.tab, true); }
      });
    });
  }

  /* ------------------------------------------------------------ service worker */
  function registerSw() {
    if (!('serviceWorker' in navigator)) { return; }
    var local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (location.protocol !== 'https:' && !local) { return; }
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline mode simply unavailable */ });
    });
  }

  /* ------------------------------------------------------------------- init */
  function init() {
    renderStatic();
    cacheCalcEls();
    renderShowThis();

    var saved = loadSaved();
    if (saved) {
      ['days', 'ridesPerDay', 'fare', 'excluded', 'excludedRidesPerDay', 'excludedFare', 'hasTmoney', 'foreignCard', 'currency', 'customText'].forEach(function (k) {
        if (typeof saved[k] !== 'undefined' && saved[k] !== null) { state[k] = saved[k]; }
      });
      if (Array.isArray(saved.destinations)) {
        state.destinations = normalizeDestinations(saved.destinations);
      } else if (typeof saved.destination === 'string' && saved.destination.trim()) {
        /* legacy single destination (v1) → slot 0 */
        state.destinations = normalizeDestinations(null);
        state.destinations[0].address = saved.destination;
      }
      if (Array.isArray(saved.allergies)) {
        allergySelection = {};
        saved.allergies.forEach(function (k) {
          if (allergyItems().some(function (it) { return it.key === k; })) { allergySelection[k] = true; }
        });
        state.allergies = Object.keys(allergySelection);
      }
    }
    applyQuery();

    // sanitize loaded state
    state.days = clampInt(state.days, 1, 30, CFG.defaults.days);
    state.ridesPerDay = clampInt(state.ridesPerDay, 0, 20, CFG.defaults.ridesPerDay);
    state.fare = clampInt(state.fare, 500, 10000, CFG.defaults.fare);
    state.excludedRidesPerDay = clampInt(state.excludedRidesPerDay, 0, 10, CFG.defaults.excludedRidesPerDay);
    state.excludedFare = clampInt(state.excludedFare, 500, 30000, CFG.defaults.excludedFare);
    state.excluded = !!state.excluded;
    state.hasTmoney = !!state.hasTmoney;
    state.foreignCard = !!state.foreignCard;
    if (!currencyList().some(function (c) { return c.code === state.currency; })) {
      state.currency = (CFG.currencies && CFG.currencies.default) || (currencyList()[0] && currencyList()[0].code) || 'USD';
    }
    state.customText = typeof state.customText === 'string' ? state.customText : '';
    state.destinations = normalizeDestinations(state.destinations);

    writeForm();
    recalc();

    // sync saved allergies / destinations / custom card into rendered inputs
    $$('input[data-allergen]').forEach(function (cb) { cb.checked = !!allergySelection[cb.dataset.allergen]; });
    if ($('#custom-text')) { $('#custom-text').value = state.customText; }
    updateAllergyPreview();
    syncDestUI();
    updateCustomUI();

    bindCalc();
    bindTabs();
    bindOverlay();
    registerSw();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* expose a tiny pure API for tests and power users */
  window.SEOULTAP = {
    calc: calc,
    bestPassCombo: bestPassCombo,
    shareUrl: shareUrl,
    config: CFG
  };
})();
