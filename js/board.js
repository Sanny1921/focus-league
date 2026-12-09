(function () {
  'use strict';

  var el = {
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    emptyText: document.getElementById('emptyText'),
    meta: document.getElementById('boardMeta'),
    count: document.getElementById('boardCount')
  };

  var params = new URLSearchParams(window.location.search);
  var period = params.get('period') === 'week' ? 'week' : 'day';
  var first = true;

  function setPeriod(next) {
    period = next;
    document.querySelectorAll('.seg-btn').forEach(function (b) {
      var on = b.dataset.period === next;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var url = new URL(window.location.href);
    if (next === 'week') url.searchParams.set('period', 'week');
    else url.searchParams.delete('period');
    window.history.replaceState({}, '', url);
    load();
  }

  function load() {
    if (first) {
      el.rows.innerHTML = FL.skeleton(5);
      el.empty.hidden = true;
      first = false;
    }
    el.meta.textContent = 'Loading the board.';
    FL.api('/api/board?period=' + period + '&deviceId=' + encodeURIComponent(FL.deviceId))
      .then(render)
      .catch(function () { el.meta.textContent = 'Could not load the board. It will retry.'; });
  }

  function row(entry, max, index) {
    var li = document.createElement('li');
    li.className = 'row' + (entry.you ? ' is-you' : '') + (entry.rank <= 3 ? ' is-top' : '');
    li.style.animationDelay = Math.min(index * 24, 300) + 'ms';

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

    var bar = document.createElement('div');
    bar.className = 'row-bar';
    bar.style.width = Math.max(3, Math.round((entry.secs / Math.max(max, 1)) * 92)) + '%';

    li.appendChild(rank);
    li.appendChild(name);
    li.appendChild(time);
    li.appendChild(bar);
    return li;
  }

  function render(data) {
    var entries = data.entries || [];
    var max = entries.length ? entries[0].secs : 1;
    el.rows.innerHTML = '';
    el.count.textContent = data.total ? data.total + (data.total === 1 ? ' person' : ' people') : '';

    if (!entries.length) {
      el.empty.hidden = false;
      el.emptyText.textContent = period === 'day'
        ? 'Nothing logged today yet. Start the clock and take the first spot.'
        : 'No focus hours this week yet. The board is wide open.';
      el.meta.textContent = 'Everyone is anonymous here. Only your own row is marked.';
      return;
    }

    el.empty.hidden = true;
    var meta = '';
    if (data.you) {
      if (data.you.rank === 1) {
        meta = 'You are #1 ' + (period === 'day' ? 'today' : 'this week') + '. Hold it.';
      } else {
        var above = null;
        for (var i = 0; i < entries.length; i += 1) {
          if (entries[i].rank === data.you.rank - 1) { above = entries[i]; break; }
        }
        meta = 'You are #' + data.you.rank + (above
          ? ', ' + FL.fmtShort(Math.max(0, above.secs - data.you.secs)) + ' behind #' + above.rank + '.'
          : '.');
      }
    } else {
      meta = 'You are not on the board yet. Log a session to join.';
    }
    el.meta.textContent = meta;

    entries.forEach(function (entry, index) { el.rows.appendChild(row(entry, max, index)); });
  }

  document.querySelectorAll('.seg-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.dataset.period !== period) setPeriod(btn.dataset.period);
    });
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load();
  });

  setPeriod(period);
  setInterval(function () {
    if (!document.hidden) load();
  }, 60000);
}());
