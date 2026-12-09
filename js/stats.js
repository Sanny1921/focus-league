(function () {
  'use strict';

  var el = {
    tag: document.getElementById('myTag'),
    today: document.getElementById('statToday'),
    week: document.getElementById('statWeek'),
    streak: document.getElementById('statStreak'),
    best: document.getElementById('statBest'),
    chart: document.getElementById('chart'),
    weekNote: document.getElementById('weekNote'),
    sessions: document.getElementById('sessions'),
    sessionCount: document.getElementById('sessionCount'),
    empty: document.getElementById('empty')
  };

  var DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  function load() {
    return Promise.all([
      FL.api('/api/me?deviceId=' + encodeURIComponent(FL.deviceId)),
      FL.api('/api/history?deviceId=' + encodeURIComponent(FL.deviceId))
    ]).then(function (res) {
      renderMe(res[0]);
      renderHistory(res[1]);
    }).catch(function () {
      el.weekNote.textContent = 'Could not load right now.';
    });
  }

  function renderMe(me) {
    el.tag.textContent = me.label ? 'Anon ' + me.label : 'anonymous';
    el.today.textContent = FL.fmtShort(me.today);
    el.week.textContent = FL.fmtShort(me.week);
    el.streak.textContent = me.streak ? me.streak + 'd' : '0d';
    el.best.textContent = FL.fmtShort(me.best);
    el.weekNote.textContent = me.rankToday ? 'Rank #' + me.rankToday + ' today' : 'no rank yet';
  }

  function renderHistory(data) {
    var byDay = {};
    (data.days || []).forEach(function (d) { byDay[d.d] = d.secs; });

    var days = data.last7 || [];
    var weekTotal = 0;
    days.forEach(function (d) { weekTotal += byDay[d] || 0; });
    if (!weekTotal) el.weekNote.textContent = 'nothing logged yet';
    var max = 1;
    days.forEach(function (d) { if (byDay[d] > max) max = byDay[d]; });

    el.chart.innerHTML = '';
    days.forEach(function (date) {
      var secs = byDay[date] || 0;
      var col = document.createElement('div');
      col.className = 'bar-col' + (date === data.today ? ' is-today' : '');

      var value = document.createElement('span');
      value.className = 'bar-value';
      value.textContent = secs ? FL.fmtShort(secs) : '';

      var bar = document.createElement('div');
      bar.className = 'bar';
      bar.style.height = Math.max(4, Math.round((secs / max) * 92)) + 'px';

      var label = document.createElement('span');
      label.className = 'bar-day';
      label.textContent = DAY_LETTERS[new Date(date + 'T00:00:00Z').getUTCDay()];

      col.appendChild(value);
      col.appendChild(bar);
      col.appendChild(label);
      el.chart.appendChild(col);
    });

    var sessions = data.sessions || [];
    el.sessions.innerHTML = '';
    el.sessionCount.textContent = sessions.length ? 'Last ' + sessions.length : '';
    if (!sessions.length) {
      el.empty.hidden = false;
      return;
    }
    el.empty.hidden = true;
    sessions.forEach(function (s) {
      var li = document.createElement('li');
      li.className = 'session' + (s.countedSeconds ? '' : ' is-dropped');

      var icon = document.createElement('span');
      icon.className = 'session-icon';
      icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (FL.CAT_ICONS[s.category] || '') + '</svg>';

      var main = document.createElement('div');
      main.className = 'session-main';
      var cat = document.createElement('span');
      cat.className = 'session-cat';
      cat.textContent = FL.CATS[s.category] || 'Focus';
      var when = document.createElement('span');
      when.className = 'session-when';
      when.textContent = s.status === 'running' ? 'running now' : FL.timeAgo(s.startedAt);
      main.appendChild(cat);
      main.appendChild(when);

      var time = document.createElement('span');
      time.className = 'session-time';
      time.textContent = s.status === 'running' ? 'live' : (s.countedSeconds ? FL.fmtShort(s.countedSeconds) : 'dropped');

      li.appendChild(icon);
      li.appendChild(main);
      li.appendChild(time);
      el.sessions.appendChild(li);
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load();
  });

  load();
}());
