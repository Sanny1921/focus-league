const { getPool, json } = require('../lib/db');

module.exports = async (req, res) => {
  try {
    const db = getPool();
    const { rows } = await db.query('select 1 as ok');
    return json(res, 200, { ok: rows[0].ok === 1, time: new Date().toISOString() });
  } catch (err) {
    return json(res, 500, { ok: false, error: err.message });
  }
};
