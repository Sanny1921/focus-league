(function () {
  'use strict';

  var CATS = {
    dsa: 'DSA / CP',
    opensource: 'Open source',
    aiml: 'AI / ML',
    speaking: 'Speaking'
  };
  var STORE_DEVICE = 'fl.device';
  var STORE_CAT = 'fl.category';
  var HOUR_MS = 3600 * 1000;
  var MAX_SESSION_MS = 4 * HOUR_MS;

  var el = {
    timerCard: document.getElementById('timerCard'),
    digits: document.getElementById('digits'),
    ringSub: document.getElementById('ringSub'),
    ringFill: document.getElementById('ringFill'),
    cats: document.getElementById('cats'),
    mainBtn: document.getElementById('mainBtn'),
    ctaLabel: document.getElementById('ctaLabel'),
    ctaIcon: document.getElementById('ctaIcon'),
    hint: document.getElementById('hint'),
    statToday: document.getElementById('statToday'),
    statWeek: document.getElementById('statWeek'),
    statStreak: document.getElementById('statStreak'),
    statRank: document.getElementById('statRank'),
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    emptyText: document.getElementById('emptyText'),
    boardMeta: document.getElementById('boardMeta'),
    sheet: document.getElementById('sheet'),
    toast: document.getElementById('toast')
  };

  var state = {
    deviceId: null,
    category: null,
    session: null,
    startedAt: 0,
    period: 'day',
    busy: false,
    lastMilestone: 0,
    tick: null,
    boardTimer: null
  };

  /* ---------- device identity ---------- */

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    var b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = [];
    for (var i = 0; i < 16; i += 1) h.push((b[i] + 0x100).toString(16).slice(1));
    return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
  }

  function loadDevice() {
    var id = null;
    try { id = localStorage.getItem(STORE_DEVICE); } catch (e) { id = null; }
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      id = uuid();
      try { localStorage.setItem(STORE_DEVICE, id); } catch (e) { /* private mode */ }
    }
    state.deviceId = id;
  }

  /* ---------- helpers ---------- */

  function api(path, opts) {
    var options = opts || {};
    return fetch(path, {
      method: options.method || 'GET',
      headers: { 'content-type': 'application/json' },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.message || data.error || 'Request failed');
          err.code = data.error;
          throw err;
        }
        return data;
      });
    });
  }

  function fmtClock(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return pad(h) + ':' + pad(m) + ':' + pad(s);
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function fmtShort(secs) {
    if (!secs) return '0m';
    var h = Math.floor(secs / 3600);
    var m = Math.round((secs % 3600) / 60);
    if (h && m) return h + 'h ' + m + 'm';
    if (h) return h + 'h';
    if (m) return m + 'm';
    return secs + 's';
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 3200);
  }

  /* ---------- timer ---------- */

  function setRunningUI(running) {
    el.timerCard.classList.toggle('is-running', running);
    el.mainBtn.classList.toggle('is-stop', running);
    el.ctaLabel.textContent = running ? 'Stop and log it' : 'Start focus';
    el.ctaIcon.innerHTML = running
      ? '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>'
      : '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>';
    Array.prototype.forEach.call(el.cats.children, function (btn) {
      btn.disabled = running;
    });
    el.hint.textContent = running
      ? 'Keep the tab open. The clock runs on the server, so refreshing is safe.'
      : 'Only work that moves your goals. No assignments, no busy work.';
  }

  function paintTimer() {
    if (!state.session) {
      el.digits.textContent = '00:00:00';
      el.ringSub.textContent = 'ready when you are';
      el.ringFill.style.strokeDashoffset = '552.9';
      return;
    }
    var elapsed = Date.now() - state.startedAt;
    if (elapsed < 0) elapsed = 0;
    el.digits.textContent = fmtClock(elapsed);

    var hourIndex = Math.floor(elapsed / HOUR_MS) + 1;
    var inHour = elapsed % HOUR_MS;
    var ratio = Math.min(1, inHour / HOUR_MS);
    var circumference = 552.9;
    el.ringFill.style.strokeDashoffset = String(circumference * (1 - ratio));
    var catLabel = CATS[state.session.category] || 'Focus';
    el.ringSub.textContent = catLabel + ' · hour ' + hourIndex;

    var milestone = Math.floor(elapsed / (30 * 60 * 1000));
    if (milestone > state.lastMilestone && milestone > 0) {
      state.lastMilestone = milestone;
      toast(fmtShort(Math.floor(elapsed / 1000)) + ' in this session. Still going.');
    }

    if (elapsed >= MAX_SESSION_MS) {
      stopSession(true);
    }
  }

  function startTicker() {
    clearInterval(state.tick);
    state.tick = setInterval(paintTimer, 500);
    paintTimer();
  }

  function clearTicker() {
    clearInterval(state.tick);
    state.tick = null;
  }

  function beginSession(session) {
    state.session = { id: session.id, category: session.category };
    state.startedAt = new Date(session.startedAt).getTime();
    state.lastMilestone = Math.floor((Date.now() - state.startedAt) / (30 * 60 * 1000));
    setRunningUI(true);
    startTicker();
  }

  function endSessionUI() {
    state.session = null;
    state.startedAt = 0;
    clearTicker();
    setRunningUI(false);
    paintTimer();
  }

  /* ---------- actions ---------- */

  function startSession() {
    if (state.busy) return;
    state.busy = true;
    el.mainBtn.disabled = true;
    api('/api/start', { method: 'POST', body: { deviceId: state.deviceId, category: state.category } })
      .then(function (data) {
        beginSession(data.session);
        if (data.resumed) toast('Picked your running session back up.');
        else toast('Clock started. Go do the work.');
        return refreshMe();
      })
      .catch(function (err) {
        toast(err.message || 'Could not start the timer.');
      })
      .then(function () {
        state.busy = false;
        el.mainBtn.disabled = false;
      });
  }

  function stopSession(auto) {
    if (state.busy || !state.session) return;
    state.busy = true;
    el.mainBtn.disabled = true;
    var sessionId = state.session.id;
    api('/api/stop', { method: 'POST', body: { deviceId: state.deviceId, sessionId: sessionId } })
      .then(function (data) {
        endSessionUI();
        if (data.discarded) {
          toast('Under a minute, so it was not counted. Log a real block next time.');
        } else if (data.capped) {
          toast('Session capped at 4 hours and logged.');
        } else {
          toast('Logged ' + fmtShort(data.countedSeconds) + (auto ? ' (auto-stopped at 4h).' : '. Nice.'));
        }
        return Promise.all([refreshMe(), loadBoard()]);
      })
      .catch(function (err) {
        toast(err.message || 'Could not stop the timer.');
      })
      .then(function () {
        state.busy = false;
        el.mainBtn.disabled = false;
      });
  }

  /* ---------- data ---------- */

  function refreshMe() {
    return api('/api/me?deviceId=' + encodeURIComponent(state.deviceId))
      .then(function (me) {
        el.statToday.textContent = fmtShort(me.today);
        el.statWeek.textContent = fmtShort(me.week);
        el.statStreak.textContent = me.streak ? me.streak + 'd' : '0d';
        el.statRank.textContent = me.rankToday ? '#' + me.rankToday : '-';

        if (me.running && !state.session) {
          beginSession(me.running);
        } else if (!me.running && state.session) {
          endSessionUI();
        }
      })
      .catch(function () { /* keep last values */ });
  }

  function loadBoard() {
    return api('/api/board?period=' + state.period + '&deviceId=' + encodeURIComponent(state.deviceId))
      .then(renderBoard)
      .catch(function () {
        el.boardMeta.textContent = 'Could not load the board. It will retry.';
      });
  }

  function renderBoard(data) {
    var entries = data.entries || [];
    var top = entries.length ? entries[0].secs : 0;
    el.rows.innerHTML = '';

    if (!entries.length) {
      el.empty.hidden = false;
      el.emptyText.textContent = state.period === 'day'
        ? 'Nothing logged today yet. Start the clock and take the first spot.'
        : 'No focus hours this week yet. The board is wide open.';
      el.boardMeta.textContent = 'Everyone is anonymous here. Only your own row is marked.';
      return;
    }

    el.empty.hidden = true;
    var meta = data.total + (data.total === 1 ? ' person' : ' people') +
      (state.period === 'day' ? ' on the board today.' : ' on the board this week.');
    if (data.you) {
      if (data.you.rank === 1) {
        meta += ' You are #1. Hold it.';
      } else {
        var above = null;
        for (var i = 0; i < entries.length; i += 1) {
          if (entries[i].rank === data.you.rank - 1) { above = entries[i]; break; }
        }
        meta += ' You are #' + data.you.rank + (above
          ? ', ' + fmtShort(Math.max(0, above.secs - data.you.secs)) + ' behind #' + above.rank + '.'
          : '.');
      }
    }
    el.boardMeta.textContent = meta;

    entries.forEach(function (entry, index) {
      var li = document.createElement('li');
      li.className = 'row' + (entry.you ? ' is-you' : '') + (entry.rank <= 3 ? ' is-top' : '');
      li.style.animationDelay = Math.min(index * 22, 260) + 'ms';

      var bar = document.createElement('div');
      bar.className = 'row-bar';
      bar.style.width = Math.max(3, Math.round((entry.secs / Math.max(top, 1)) * 100)) + '%';

      var rank = document.createElement('div');
      rank.className = 'row-rank';
      rank.textContent = '#' + entry.rank;

      var name = document.createElement('div');
      name.className = 'row-name';
      var label = document.createElement('span');
      label.textContent = 'Anon ' + entry.label;
      name.appendChild(label);
      if (entry.you) {
        var pill = document.createElement('span');
        pill.className = 'you-pill';
        pill.textContent = 'you';
        name.appendChild(pill);
      }

      var time = document.createElement('div');
      time.className = 'row-time';
      time.textContent = fmtShort(entry.secs);

      li.appendChild(bar);
      li.appendChild(rank);
      li.appendChild(name);
      li.appendChild(time);
      el.rows.appendChild(li);
    });
  }

  /* ---------- wiring ---------- */

  function selectCategory(cat) {
    state.category = cat;
    try { localStorage.setItem(STORE_CAT, cat); } catch (e) { /* ignore */ }
    Array.prototype.forEach.call(el.cats.children, function (btn) {
      btn.classList.toggle('is-on', btn.dataset.cat === cat);
    });
  }

  el.cats.addEventListener('click', function (event) {
    var btn = event.target.closest('.cat');
    if (!btn || btn.disabled) return;
    selectCategory(btn.dataset.cat);
  });

  el.mainBtn.addEventListener('click', function () {
    if (state.session) stopSession(false);
    else startSession();
  });

  document.querySelectorAll('.seg-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.dataset.period === state.period) return;
      state.period = btn.dataset.period;
      document.querySelectorAll('.seg-btn').forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      loadBoard();
    });
  });

  function openSheet() { el.sheet.hidden = false; document.body.style.overflow = 'hidden'; }
  function closeSheet() { el.sheet.hidden = true; document.body.style.overflow = ''; }

  document.getElementById('infoBtn').addEventListener('click', openSheet);
  document.getElementById('rulesBtn').addEventListener('click', openSheet);
  document.getElementById('sheetClose').addEventListener('click', closeSheet);
  el.sheet.addEventListener('click', function (event) {
    if (event.target === el.sheet) closeSheet();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !el.sheet.hidden) closeSheet();
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      refreshMe();
      loadBoard();
    }
  });

  /* ---------- boot ---------- */

  loadDevice();
  selectCategory((function () {
    try { return localStorage.getItem(STORE_CAT) || 'dsa'; } catch (e) { return 'dsa'; }
  })());
  setRunningUI(false);
  paintTimer();

  refreshMe().then(loadBoard);
  state.boardTimer = setInterval(function () {
    if (!document.hidden) {
      loadBoard();
      refreshMe();
    }
  }, 60000);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () { /* ignore */ });
    });
  }
}());
