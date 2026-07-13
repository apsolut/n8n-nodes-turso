#!/usr/bin/env node
/**
 * Live smoke test for the HTTP pipeline transport (no n8n required).
 * Usage: TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... node test/protocol-smoke.mjs
 * Verifies: typed args round trip, insert affected/rowid, credential test path.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const gf = require('../dist/nodes/Turso/GenericFunctions.js');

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

await gf.testTursoConnection(creds);
console.log('credential test: ok');
console.log('\nALL SMOKE TESTS PASS');
