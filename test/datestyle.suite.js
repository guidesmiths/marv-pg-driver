const { Suite, Test } = require('zunit');
const { strictEqual: eq, deepStrictEqual: deq, ok } = require('node:assert');
const marv = require('marv/api/promise');
const pg = require('pg');
const driver = require('..');

// node-pg only parses ISO dates and timestamps. A database or role may default to another DateStyle,
// which these tests simulate for their own sessions with the startup options. They never alter the server.
const styles = ['German,DMY', 'SQL,MDY', 'Postgres,DMY'];
const timestamp = new Date('2026-02-03T04:05:06.789Z');

const suite = new Suite('DateStyle Tests');

styles.forEach((style) => {
  suite.add(
    new Test(`should migrate twice when the session DateStyle is ${style}`, async (t) => {
      await reset(t);
      const migrations = [migration(1, 'SELECT 1')];

      await marv.migrate(migrations, driver(config(t, `-c datestyle=${style}`)));
      await marv.migrate(migrations, driver(config(t, `-c datestyle=${style}`)));
    })
  );

  suite.add(
    new Test(`should return migration timestamps as dates when the session DateStyle is ${style}`, async (t) => {
      await reset(t);
      const instance = promisify(driver(config(t, `-c datestyle=${style}`)));
      await instance.connect();
      try {
        await instance.ensureMigrations();
        await instance.runMigration({
          ...migration(1, 'SELECT 1'),
          timestamp,
          checksum: 'a0f1b790bf394cf6493425c1d7e33b0a',
        });
        const migrations = await instance.getMigrations();

        eq(migrations.length, 1);
        ok(migrations[0].timestamp instanceof Date, `timestamp was ${migrations[0].timestamp}`);
        eq(migrations[0].timestamp.toISOString(), '2026-02-03T04:05:06.789Z');
      } finally {
        await instance.disconnect();
      }
    })
  );
});

suite.add(
  new Test('should format dates as ISO text in migration scripts whatever the session DateStyle', async (t) => {
    await reset(t);
    const script = 'CREATE TABLE datestyle_test AS SELECT make_date(2026, 2, 3)::text AS value';

    await marv.migrate([migration(1, script)], driver(config(t, '-c datestyle=German,DMY')));

    deq(await query(t, 'SELECT value FROM datestyle_test'), [{ value: '2026-02-03' }]);
  })
);

suite.add(
  new Test('should keep the field order of the session DateStyle when migration scripts read dates', async (t) => {
    await reset(t);
    const script = "CREATE TABLE datestyle_test AS SELECT to_char('03.02.2026'::date, 'YYYY-MM-DD') AS value";

    await marv.migrate([migration(1, script)], driver(config(t, '-c datestyle=German,DMY')));

    deq(await query(t, 'SELECT value FROM datestyle_test'), [{ value: '2026-02-03' }]);
  })
);

suite.add(
  new Test('should use the ISO DateStyle and keep the user options on every client', async (t) => {
    const clients = [];
    class RecordingClient extends pg.Client {
      constructor(...args) {
        super(...args);
        clients.push(this);
      }
    }
    const options = '-c datestyle=German,DMY -c application_name=marv-datestyle-test -c statement_timeout=54321';
    const instance = promisify(driver({ ...config(t, options), pg: { Client: RecordingClient } }));
    await instance.connect();
    try {
      eq(clients.length, 3);
      for (const client of clients) {
        const { rows } = await client.query(
          "SELECT current_setting('datestyle') AS datestyle, current_setting('application_name') AS application_name, current_setting('statement_timeout') AS statement_timeout"
        );
        deq(rows, [{ datestyle: 'ISO, DMY', application_name: 'marv-datestyle-test', statement_timeout: '54321ms' }]);
      }
    } finally {
      await instance.disconnect();
    }
  })
);

function config(t, options) {
  const base = t.locals.get('config');
  return { ...base, connection: { ...base.connection, options } };
}

// As marv.scan would return it. marv takes a migration which has a timestamp to be already applied.
function migration(level, script) {
  return { level, comment: 'datestyle', script };
}

// Uses a session with the default (ISO) DateStyle
async function query(t, sql) {
  const client = new pg.Client(t.locals.get('config').connection);
  await client.connect();
  try {
    const { rows } = await client.query(sql);
    return rows;
  } finally {
    await client.end();
  }
}

async function reset(t) {
  const { table } = t.locals.get('config');
  await query(t, `DROP TABLE IF EXISTS ${table}, ${table}_lock, datestyle_test`);
}

function promisify(instance) {
  const promisified = {};
  for (const [name, fn] of Object.entries(instance)) {
    promisified[name] = (...args) =>
      new Promise((resolve, reject) => {
        fn(...args, (err, result) => (err ? reject(err) : resolve(result)));
      });
  }
  return promisified;
}

module.exports = suite;
