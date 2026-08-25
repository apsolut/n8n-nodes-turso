#!/usr/bin/env node
/**
 * Live smoke test for the HTTP pipeline transport (no n8n required).
 * Usage: TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... node test/protocol-smoke.mjs
 * Verifies: typed args round trip, insert affected/rowid, credential test path.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const gf = require('../dist/nodes/Turso/GenericFunctions.js');

// Local checks (no server needed) run first.
if (gf.quoteIdentifier('users') !== '"users"') throw new Error('quoteIdentifier plain failed');
if (gf.quoteIdentifier('we"ird') !== '"we""ird"') throw new Error('quoteIdentifier escape failed');
const bigInt = gf.fromPipelineCell({ type: 'integer', value: '9007199254740993' });
if (bigInt !== '9007199254740993') {
  throw new Error('big integer should decode as string, got: ' + JSON.stringify(bigInt));
}
const smallInt = gf.fromPipelineCell({ type: 'integer', value: '42' });
if (smallInt !== 42) throw new Error('safe integer should decode as number');
console.log('local checks (quoteIdentifier, int64 precision): ok');

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  console.error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (build first: npm run build)');
  process.exit(1);
}
const creds = { url, authToken };

const ctx = {
  helpers: {
    async httpRequest(opts) {
      const r = await fetch(opts.url, {
        method: opts.method,
        headers: opts.headers,
        body: JSON.stringify(opts.body),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
      return r.json();
    },
  },
};

const params = gf.parseQueryParameters('[42, "hello, world", null, true]');
const [r1] = await gf.tursoExecute(ctx, creds, [
  { sql: 'SELECT ? AS a, ? AS b, ? AS c, ? AS d', args: params },
]);
const row = r1.rows[0];
if (row.a !== 42 || row.b !== 'hello, world' || row.c !== null || row.d !== 1) {
  throw new Error('typed-args round trip mismatch: ' + JSON.stringify(row));
}
console.log('typed args round trip: ok');

const [, ins, sel] = await gf.tursoExecute(ctx, creds, [
  { sql: 'CREATE TABLE IF NOT EXISTS _pkg_smoke (id INTEGER PRIMARY KEY AUTOINCREMENT, v TEXT)' },
  { sql: 'INSERT INTO _pkg_smoke (v) VALUES (?)', args: ['smoke'] },
  { sql: 'SELECT v FROM _pkg_smoke ORDER BY id DESC LIMIT 1' },
]);
if (ins.rowsAffected !== 1 || sel.rows[0].v !== 'smoke') throw new Error('write round trip failed');
await gf.tursoExecute(ctx, creds, [{ sql: 'DROP TABLE _pkg_smoke' }]);
console.log('insert/select/drop: ok (rowsAffected=1, lastInsertRowid=' + ins.lastInsertRowid + ')');

// Transaction: happy path commits both writes.
await gf.tursoExecute(ctx, creds, [
  { sql: 'CREATE TABLE IF NOT EXISTS _pkg_txn (id INTEGER PRIMARY KEY, v TEXT)' },
]);
await gf.tursoExecute(
  ctx,
  creds,
  [
    { sql: 'INSERT INTO _pkg_txn (v) VALUES (?)', args: ['a'] },
    { sql: 'INSERT INTO _pkg_txn (v) VALUES (?)', args: ['b'] },
  ],
  { transaction: true },
);
const [count1] = await gf.tursoExecute(ctx, creds, [{ sql: 'SELECT COUNT(*) AS n FROM _pkg_txn' }]);
if (count1.rows[0].n !== 2) throw new Error('transaction commit failed: ' + count1.rows[0].n);

// Transaction: a failing statement rolls back the whole batch.
let txnThrew = false;
try {
  await gf.tursoExecute(
    ctx,
    creds,
    [
      { sql: 'INSERT INTO _pkg_txn (v) VALUES (?)', args: ['c'] },
      { sql: 'INSERT INTO _no_such_table (v) VALUES (?)', args: ['x'] },
    ],
    { transaction: true },
  );
} catch (error) {
  txnThrew = true;
  if (!/rolled back/.test(error.message)) {
    throw new Error('rollback error message unexpected: ' + error.message);
  }
}
if (!txnThrew) throw new Error('failing transaction did not throw');
const [count2] = await gf.tursoExecute(ctx, creds, [{ sql: 'SELECT COUNT(*) AS n FROM _pkg_txn' }]);
if (count2.rows[0].n !== 2) {
  throw new Error('rollback failed — partial write persisted: ' + count2.rows[0].n);
}
await gf.tursoExecute(ctx, creds, [{ sql: 'DROP TABLE _pkg_txn' }]);
console.log('transaction commit + rollback: ok');

await gf.testTursoConnection(creds);
console.log('credential test: ok');
console.log('\nALL SMOKE TESTS PASS');
