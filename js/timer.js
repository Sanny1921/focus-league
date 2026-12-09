(function () {
  'use strict';

  var HOUR_MS = 3600 * 1000;
  var MAX_SESSION_MS = 4 * HOUR_MS;
  var CIRC = 552.9;

  var el = {
    card: document.getElementById('timerCard'),
    digits: document.getElementById('digits'),
    ringSub: document.getElementById('ringSub'),
    ringFill: document.getElementById('ringFill'),
    cats: document.getElementById('cats'),
    btn: document.getElementById('mainBtn'),
    label: document.getElementById('ctaLabel'),
    icon: document.getElementById('ctaIcon'),
    hint: document.getElementById('hint'),
    today: document.getElementById('statToday'),
    week: document.getElementById('statWeek'),
    streak: document.getElementById('statStreak'),
    rank: document.getElementById('statRank'),
    miniRows: document.getElementById('miniRows'),
    miniNote: document.getElementById('miniNote')
  };

  var state = {
    session: null,
    startedAt: 0,
    category: null,
    busy: false,
    lastMilestone: 0,
    tick: null
  };

  function selectCategory(cat) {
    state.category = cat;
    try { localStorage.setItem('fl.category', cat); } catch (e) { /* ignore */ }
    Array.prototype.forEach.call(el.cats.children, function (btn) {
      btn.classList.toggle('is-on', btn.dataset.cat === cat);
    });
  }

  function setRunningUI(running) {
    el.card.classList.toggle('is-running', running);
    el.btn.classList.toggle('is-stop', running);
    el.label.textContent = running ? 'Stop and log it' : 'Start focus';
    el.icon.innerHTML = running
      ? '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>'
      : '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>';
    Array.prototype.forEach.call(el.cats.children, function (btn) { btn.disabled = running; });
    el.hint.textContent = running
      ? 'Keep the tab open. The clock runs on the server, so you can switch pages safely.'
      : 'Only work that moves your goals. No assignments, no busy work.';
  }

  function paint() {
    if (!state.session) {
      el.digits.textContent = '00:00:00';
      el.ringSub.textContent = 'ready when you are';
      el.ringFill.style.strokeDashoffset = String(CIRC);
      return;
    }
    var elapsed = Math.max(0, Date.now() - state.startedAt);
    el.digits.textContent = FL.fmtClock(elapsed);

    var hourIndex = Math.floor(elapsed / HOUR_MS) + 1;
    var ratio = Math.min(1, (elapsed % HOUR_MS) / HOUR_MS);
    el.ringFill.style.strokeDashoffset = String(CIRC * (1 - ratio));
    el.ringSub.textContent = (FL.CATS[state.session.category] || 'Focus') + ' \u00b7 hour ' + hourIndex;

    var milestone = Math.floor(elapsed / (30 * 60 * 1000));
    if (milestone > state.lastMilestone && milestone > 0) {
      state.lastMilestone = milestone;
      FL.toast(FL.fmtShort(Math.floor(elapsed / 1000)) + ' in this session. Still going.');
    }
    if (elapsed >= MAX_SESSION_MS) stop(true);
  }

  function startTicker() {
    clearInterval(state.tick);
    state.tick = setInterval(paint, 500);
    paint();
  }

  function begin(session) {
    state.session = { id: session.id, category: session.category };
    state.startedAt = new Date(session.startedAt).getTime();
    state.lastMilestone = Math.floor((Date.now() - state.startedAt) / (30 * 60 * 1000));
    setRunningUI(true);
    startTicker();
  }

  function endUI() {
    state.session = null;
    state.startedAt = 0;
    clearInterval(state.tick);
    state.tick = null;
    setRunningUI(false);
    paint();
  }

  function startSession() {
    if (state.busy) return;
    state.busy = true;
    el.btn.disabled = true;
    FL.api('/api/start', { method: 'POST', body: { deviceId: FL.deviceId, category: state.category } })
      .then(function (data) {
        begin(data.session);
        FL.toast(data.resumed ? 'Picked your running session back up.' : 'Clock started. Go do the work.');
        return refresh();
      })
      .catch(function (err) { FL.toast(err.message || 'Could not start the timer.'); })
      .then(function () { state.busy = false; el.btn.disabled = false; });
  }

  function stop(auto) {
    if (state.busy || !state.session) return;
    state.busy = true;
    el.btn.disabled = true;
    var id = state.session.id;
    FL.api('/api/stop', { method: 'POST', body: { deviceId: FL.deviceId, sessionId: id } })
      .then(function (data) {
        endUI();
        if (data.discarded) FL.toast('Under a minute, so it was not counted.');
        else if (data.capped) FL.toast('Session capped at 4 hours and logged.');
        else FL.toast('Logged ' + FL.fmtShort(data.countedSeconds) + (auto ? ' (auto-stopped at 4h).' : '. Nice.'));
        return refresh();
      })
      .catch(function (err) { FL.toast(err.message || 'Could not stop the timer.'); })
      .then(function () { state.busy = false; el.btn.disabled = false; });
  }

  function refresh() {
    return FL.api('/api/me?deviceId=' + encodeURIComponent(FL.deviceId))
      .then(function (me) {
        el.today.textContent = FL.fmtShort(me.today);
        el.week.textContent = FL.fmtShort(me.week);
        el.streak.textContent = me.streak ? me.streak + 'd' : '0d';
        el.rank.textContent = me.rankToday ? '#' + me.rankToday : '-';
        if (me.running && !state.session) begin(me.running);
        else if (!me.running && state.session) endUI();
      })
      .catch(function () { /* keep last values */ });
  }

  function refreshMini() {
    return FL.api('/api/board?period=day&deviceId=' + encodeURIComponent(FL.deviceId))
      .then(function (data) {
        var entries = data.entries || [];
        var top = entries.slice(0, 3);
        var you = data.you;
        if (you && !top.some(function (e) { return e.you; })) top.push(you);
        el.miniRows.innerHTML = '';
        if (!entries.length) {
          el.miniNote.textContent = 'Nothing logged today yet. Start the clock and take the first spot.';
          return;
        }
        var max = entries[0].secs || 1;
        top.forEach(function (entry, i) {
          var li = document.createElement('li');
          li.className = 'row' + (entry.you ? ' is-you' : '');
          li.style.animationDelay = (i * 30) + 'ms';

          var bar = document.createElement('div');
          bar.className = 'row-bar';
          bar.style.width = Math.max(4, Math.round((entry.secs / max) * 100)) + '%';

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
          time.textContent = FL.fmtShort(entry.secs);

          li.appendChild(bar);
          li.appendChild(rank);
          li.appendChild(name);
          li.appendChild(time);
          el.miniRows.appendChild(li);
        });
        el.miniNote.textContent = data.total + (data.total === 1 ? ' person' : ' people') + ' on the board today.';
      })
      .catch(function () { el.miniNote.textContent = 'Could not load the board right now.'; });
  }

  el.cats.addEventListener('click', function (event) {
    var btn = event.target.closest('.cat');
    if (!btn || btn.disabled) return;
    selectCategory(btn.dataset.cat);
  });

  el.btn.addEventListener('click', function () {
    if (state.session) stop(false);
    else startSession();
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { refresh(); refreshMini(); }
  });

  selectCategory((function () {
    try { return localStorage.getItem('fl.category') || 'dsa'; } catch (e) { return 'dsa'; }
  })());
  setRunningUI(false);
  paint();
  refresh().then(refreshMini);

  setInterval(function () {
    if (!document.hidden) { refresh(); refreshMini(); }
  }, 60000);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () { /* ignore */ });
    });
  }
}());
