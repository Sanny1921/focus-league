const {
  CATEGORIES, UUID_RE, getPool, json, ipHash, randomLabel, sweep,
} = require('../lib/db');

const DEFAULT_DEVICES_PER_NETWORK_DAY = 40;

// Reversible: set DEVICE_CAP_PER_NETWORK_DAY in the deploy env to change the cap for a
// group launch, unset it to fall back to the default. The guard itself never goes away.
function devicesPerNetworkDay() {
  const raw = Number.parseInt(process.env.DEVICE_CAP_PER_NETWORK_DAY || '', 10);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 500) return raw;
  return DEFAULT_DEVICES_PER_NETWORK_DAY;
}
const DAILY_SECONDS_CAP = 12 * 3600;
const DAILY_SESSION_CAP = 24;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });

  const body = req.body || {};
  const deviceId = String(body.deviceId || '');
  const category = String(body.category || '');

  if (!UUID_RE.test(deviceId)) return json(res, 400, { error: 'bad_device' });
  if (!CATEGORIES.includes(category)) return json(res, 400, { error: 'bad_category' });

  let db;
  try {
    db = getPool();
    await sweep(db);
    const ip = ipHash(req);

    const existing = await db.query('select id, label from devices where id = $1', [deviceId]);
    if (!existing.rows.length) {
      const ipCount = await db.query(
        "select count(*)::int as n from devices where ip_hash = $1 and created_at > now() - interval '1 day'",
        [ip]
      );
      const cap = devicesPerNetworkDay();
      if (ipCount.rows[0].n >= cap) {
        return json(res, 429, {
          error: 'too_many_devices',
          message: 'Too many new devices from this network today. On shared Wi-Fi? Try mobile data for a minute, or try again later.',
          cap,
        });
      }
      let label = randomLabel();
      for (let i = 0; i < 4; i += 1) {
        const clash = await db.query('select 1 from devices where label = $1', [label]);
        if (!clash.rows.length) break;
        label = randomLabel();
      }
      await db.query(
        'insert into devices (id, label, ip_hash) values ($1, $2, $3) on conflict (id) do nothing',
        [deviceId, label, ip]
      );
    } else {
      await db.query('update devices set last_seen = now() where id = $1', [deviceId]);
    }

    const running = await db.query(
      `select id, category, started_at from sessions
        where device_id = $1 and status = 'running'
        order by started_at desc limit 1`,
      [deviceId]
    );
    if (running.rows.length) {
      const s = running.rows[0];
      return json(res, 200, {
        resumed: true,
        session: { id: s.id, category: s.category, startedAt: s.started_at },
      });
    }

    const today = await db.query(
      `select coalesce(sum(counted_seconds), 0)::int as secs, count(*)::int as n
         from sessions
        where device_id = $1
          and status <> 'running'
          and (started_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date`,
      [deviceId]
    );
    if (today.rows[0].secs >= DAILY_SECONDS_CAP) {
      return json(res, 429, {
        error: 'daily_cap',
        message: 'You have hit the 12 hour daily limit. Rest, then come back tomorrow.',
      });
    }
    if (today.rows[0].n >= DAILY_SESSION_CAP) {
      return json(res, 429, {
        error: 'too_many_sessions',
        message: 'That is a lot of sessions today. Take a break and continue tomorrow.',
      });
    }

    const created = await db.query(
      `insert into sessions (device_id, category, ip_hash)
       values ($1, $2, $3)
       returning id, category, started_at`,
      [deviceId, category, ip]
    );
    const s = created.rows[0];
    return json(res, 200, {
      resumed: false,
      session: { id: s.id, category: s.category, startedAt: s.started_at },
    });
  } catch (err) {
    console.error('start failed', err.message);
    return json(res, 500, { error: 'server_error' });
  }
};
