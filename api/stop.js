const { UUID_RE, getPool, json, leaderboard, sweep } = require('../lib/db');

const MAX_SESSION_SECONDS = 4 * 3600;
const MIN_COUNTED_SECONDS = 60;
const DAILY_SECONDS_CAP = 12 * 3600;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const body = req.body || {};
  const deviceId = String(body.deviceId || '');
  const sessionId = String(body.sessionId || '');

  if (!UUID_RE.test(deviceId) || !UUID_RE.test(sessionId)) {
    return json(res, 400, { error: 'bad_request' });
  }

  try {
    const db = getPool();
    await sweep(db);

    const found = await db.query(
      'select id, started_at, status, seconds, counted_seconds, capped from sessions where id = $1 and device_id = $2',
      [sessionId, deviceId]
    );
    if (!found.rows.length) return json(res, 404, { error: 'not_found' });
    const session = found.rows[0];

    if (session.status !== 'running') {
      const board = await leaderboard(db, 'day', deviceId);
      return json(res, 200, {
        alreadyStopped: true,
        seconds: session.seconds || 0,
        countedSeconds: session.counted_seconds || 0,
        capped: session.capped,
        discarded: (session.counted_seconds || 0) === 0,
        you: board.you,
        total: board.total,
      });
    }

    const elapsed = await db.query(
      "select greatest(0, floor(extract(epoch from (now() - $1::timestamptz))))::int as secs",
      [session.started_at]
    );
    const rawSeconds = elapsed.rows[0].secs;

    const today = await db.query(
      `select coalesce(sum(counted_seconds), 0)::int as secs
         from sessions
        where device_id = $1
          and status = 'done'
          and (started_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date`,
      [deviceId]
    );
    const already = today.rows[0].secs;
    const remaining = Math.max(0, DAILY_SECONDS_CAP - already);
    const capped = rawSeconds > MAX_SESSION_SECONDS;
    const seconds = Math.min(rawSeconds, MAX_SESSION_SECONDS);
    const counted = seconds < MIN_COUNTED_SECONDS ? 0 : Math.min(seconds, remaining);
    const discarded = counted === 0;

    await db.query(
      `update sessions
          set status = 'done', ended_at = now(), seconds = $2, counted_seconds = $3, capped = $4
        where id = $1`,
      [sessionId, seconds, counted, capped]
    );
    await db.query('update devices set last_seen = now() where id = $1', [deviceId]);

    const board = await leaderboard(db, 'day', deviceId);
    return json(res, 200, {
      alreadyStopped: false,
      seconds,
      countedSeconds: counted,
      capped,
      discarded,
      discardedReason: discarded ? 'under_a_minute' : null,
      you: board.you,
      total: board.total,
    });
  } catch (err) {
    console.error('stop failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
