const { Suite, Test } = require('zunit');
const { strictEqual: eq, deepStrictEqual: deq, match } = require('node:assert');
const marv = require('marv');
const path = require('node:path');
const pg = require('pg');
const driver = require('..');
const fs = require('node:fs');
const async = require('async');

const shouldRunMigration = new Test('should run migration', (t, done) => {
  const dropTables = load(t, ['sql', 'drop-tables.sql']);
  const client = new pg.Client(t.locals.get('config').connection);
  client.connect((err) => {
    if (err) throw err;
    client.query(dropTables, (err) => {
      if (err) throw err;
      marv.scan(path.join(__dirname, 'migrations'), (err, migrations) => {
        if (err) throw err;
        marv.migrate(migrations, t.locals.get('driver1'), (err) => {
          if (err) throw err;
          client.query('SELECT * FROM foo', (err, result) => {
            if (err) throw err;
            eq(result.rows.length, 1);
            eq(result.rows[0].id, 1);
            eq(result.rows[0].value, 'foo');

            client.query('SELECT * FROM bar', (err, result) => {
              if (err) throw err;
              eq(result.rows.length, 1);
              eq(result.rows[0].id, 1);
              eq(result.rows[0].value, 'bar');
              client.end();
              done();
            });
          });
        });
      });
    });
  });
});

const shouldEnsureNamespaceColumn = new Test('should ensure namespace column', (t, done) => {
  const dropTables = load(t, ['sql', 'drop-tables.sql']);
  const ensureLegacyMigrations = load(t, ['sql', 'ensure-legacy-migrations-table.sql']);
  const checkNamespace = load(t, ['..', 'sql', 'check-namespace-column.sql']);
  const client = new pg.Client(t.locals.get('config').connection);
  client.connect((err) => {
    if (err) throw err;
    async.series([client.query.bind(client, dropTables), client.query.bind(client, ensureLegacyMigrations)], (err) => {
      if (err) throw err;
      marv.scan(path.join(__dirname, 'migrations'), (err) => {
        if (err) throw err;
        marv.migrate([], t.locals.get('driver1'), (err) => {
          if (err) throw err;
          client.query(checkNamespace, (err, result) => {
            if (err) throw err;
            eq(result.rows.length, 1);
            match(result.rows[0].column_default, /^'default'/);
            client.end();
            done();
          });
        });
      });
    });
  });
});

const shouldEndConnectedClients = new Test(
  'should end connected clients when a later client fails to connect',
  (_t, done) => {
    const stub = stubPg({ connect: [null, null, new Error('too many connections')] });
    driver({ pg: stub }).connect((err) => {
      eq(err.message, 'too many connections');
      deq(stub.ended, [0, 1]);
      done();
    });
  }
);

const shouldReportConnectError = new Test(
  'should report the connect error when ending a client also fails',
  (_t, done) => {
    const stub = stubPg({
      connect: [null, null, new Error('too many connections')],
      end: [new Error('end failed')],
    });
    driver({ pg: stub }).connect((err) => {
      eq(err.message, 'too many connections');
      deq(stub.ended, [0, 1]);
      done();
    });
  }
);

const shouldEndAllClients = new Test('should end all clients on disconnect and report the first error', (_t, done) => {
  const stub = stubPg({ end: [new Error('first'), new Error('second')] });
  const instance = driver({ pg: stub });
  instance.connect((err) => {
    if (err) throw err;
    instance.disconnect((err) => {
      eq(err.message, 'first');
      deq(stub.ended, [0, 1, 2]);
      done();
    });
  });
});

const shouldFailToConnectWhenDateStyleFails = new Test(
  'should fail to connect and end connected clients when setting the DateStyle fails',
  (_t, done) => {
    const stub = stubPg({ query: [null, new Error('set failed')] });
    driver({ pg: stub }).connect((err) => {
      eq(err?.message, 'set failed');
      deq(stub.connected, [0, 1]);
      deq(stub.ended, [0, 1]);
      done();
    });
  }
);

const shouldNotMigrateWhenDateStyleFails = new Test(
  'should not run migrations when setting the DateStyle fails',
  (_t, done) => {
    const stub = stubPg({ query: [null, null, new Error('set failed')] });
    const migration = { level: 1, comment: 'never run', script: 'SELECT 1' };
    marv.migrate([migration], driver({ pg: stub }), (err) => {
      eq(err?.message, 'set failed');
      deq(stub.queries, [
        { id: 0, sql: 'SET datestyle = ISO' },
        { id: 1, sql: 'SET datestyle = ISO' },
        { id: 2, sql: 'SET datestyle = ISO' },
      ]);
      deq(stub.ended, [0, 1, 2]);
      done();
    });
  }
);

// Clients are numbered in the order they are created. The connect, query and end options hold the error for each, if any.
function stubPg({ connect = [], query = [], end = [] }) {
  const connected = [];
  const queries = [];
  const ended = [];
  let count = 0;
  class Client {
    id = count++;
    connectionParameters = {};

    connect(cb) {
      if (!connect[this.id]) connected.push(this.id);
      setImmediate(cb, connect[this.id]);
    }

    query(sql, cb) {
      queries.push({ id: this.id, sql });
      setImmediate(cb, query[this.id], { rows: [] });
    }

    end(cb) {
      ended.push(this.id);
      setImmediate(cb, end[this.id]);
    }
  }
  return { Client, connected, queries, ended };
}

function load(t, location) {
  return fs
    .readFileSync(path.join.apply(null, [__dirname].concat(location)), 'utf-8')
    .replace(/migrations/g, t.locals.get('config').table);
}

module.exports = new Suite('Driver Tests')
  .add(shouldRunMigration)
  .add(shouldEnsureNamespaceColumn)
  .add(shouldEndConnectedClients)
  .add(shouldReportConnectError)
  .add(shouldEndAllClients)
  .add(shouldFailToConnectWhenDateStyleFails)
  .add(shouldNotMigrateWhenDateStyleFails);
