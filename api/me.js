const { UUID_RE, getPool, json, leaderboard, sweep } = require('../lib/db');

const STREAK_MIN_SECONDS = 25 * 60;

function istDateStr(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

function shiftDays(dateStr, delta) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function weekStartStr(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const offset = (d.getUTCDay() + 6) % 7;
  return shiftDays(dateStr, -offset);
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const deviceId = String(url.searchParams.get('deviceId') || '');
  if (!UUID_RE.test(deviceId)) return json(res, 400, { error: 'bad_device' });

  try {
    const db = getPool();
    await sweep(db);

    const running = await db.query(
      `select id, category, started_at from sessions
        where device_id = $1 and status = 'running'
        order by started_at desc limit 1`,
      [deviceId]
    );

    const days = await db.query(
      `select to_char((started_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as d,
              sum(counted_seconds)::int as secs,
              count(*)::int as n
         from sessions
        where device_id = $1 and status = 'done'
          and started_at >= now() - interval '200 days'
        group by 1`,
      [deviceId]
    );

    const byDay = new Map();
    for (const row of days.rows) {
      const key = String(row.d).slice(0, 10);
      byDay.set(key, { secs: row.secs, n: row.n });
    }

    const today = istDateStr(new Date());
    const wStart = weekStartStr(today);
    let week = 0;
    let best = 0;
    let bestDay = null;
    let totalSessions = 0;
    for (const [day, v] of byDay) {
      if (day >= wStart) week += v.secs;
      if (v.secs > best) { best = v.secs; bestDay = day; }
      totalSessions += v.n;
    }

    let streak = 0;
    let cursor = today;
    const todaySecs = byDay.has(today) ? byDay.get(today).secs : 0;
    if (todaySecs < STREAK_MIN_SECONDS) cursor = shiftDays(today, -1);
    while (true) {
      const entry = byDay.get(cursor);
      if (!entry || entry.secs < STREAK_MIN_SECONDS) break;
      streak += 1;
      cursor = shiftDays(cursor, -1);
    }

    const dayBoard = await leaderboard(db, 'day', deviceId);
    const weekBoard = await leaderboard(db, 'week', deviceId);

    const device = await db.query('select label from devices where id = $1', [deviceId]);

    return json(res, 200, {
      label: device.rows.length ? device.rows[0].label : null,
      today: todaySecs,
      yesterday: byDay.has(shiftDays(today, -1)) ? byDay.get(shiftDays(today, -1)).secs : 0,
      week,
      streak,
      best,
      bestDay,
      sessionsToday: byDay.has(today) ? byDay.get(today).n : 0,
      totalSessions,
      rankToday: dayBoard.you ? dayBoard.you.rank : null,
      rankWeek: weekBoard.you ? weekBoard.you.rank : null,
      participantsToday: dayBoard.total,
      participantsWeek: weekBoard.total,
      running: running.rows.length
        ? {
          id: running.rows[0].id,
          category: running.rows[0].category,
          startedAt: running.rows[0].started_at,
        }
        : null,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('me failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
