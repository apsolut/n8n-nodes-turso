# TODO — @apsolut/n8n-nodes-turso

Status snapshot (last worked: 2026-07-16). Local git only, on `main`, nothing pushed.

## ✅ Done
- Renamed package to `@apsolut/n8n-nodes-turso` (v0.3.0) — unscoped `n8n-nodes-turso`
  is owned by another author (`vvonkledge`) on npm, so the scope was required.
- Node is now a superset of the competing node (zero runtime deps, HTTP pipeline API).
  Operations: Execute Query, Execute Batch, Insert, Select, Update, Delete, List Tables.
- README + release workflow comment updated to the scoped name.
- Build ✓ and lint ✓ (clean). Committed on `main` (commit 9353cce).

## ▶️ Next up (publish path)

Release plumbing is fixed as of 2026-08-11: workflow renamed `release.yml` → `publish.yml`
(the name is load-bearing — `n8n-node release` probes that exact path and npm trusted
publishers register by filename), tag filter now matches both `0.3.0` and `v0.3.0`,
`npm run release` script added, `publishConfig.access=public` added (scoped packages
default to restricted and the CI publish passes no `--access` flag).

Steps only the account owner can do:
- [ ] Create the GitHub repo `apsolut/n8n-nodes-turso` (origin remote already configured).
- [ ] `git push -u origin main` — release-it requires an upstream + clean tree.
- [ ] Repo Settings → Secrets → add `NPM_TOKEN` (npm **granular access token**, read+write
      on `@apsolut/*`). Trusted/OIDC publishing can only be configured after the package
      exists, so token first, OIDC later.
- [ ] `npm run release` → lint, build, version bump prompt, changelog, commit, tag, push.
      The tag push triggers `.github/workflows/publish.yml`.
      Needs `gh` installed + authenticated (or `GITHUB_TOKEN` set) for `--github.release`.
- [ ] Verify published package: `npx @n8n/scan-community-package @apsolut/n8n-nodes-turso`.
- [ ] Submit for verification at https://creators.n8n.io/nodes.

## 🔍 Verify the new operations end-to-end (before/after publishing)
- [ ] Smoke-test Update, Delete, Execute Batch, List Tables against a real Turso DB.
      Extend `test/protocol-smoke.mjs` or import an updated example workflow.
- [ ] Add the new operations to `examples/turso-smoke.workflow.json` (currently only
      covers the original ops).

## 🧹 Optional polish (non-blocking)
- [ ] `GenericFunctions.ts` `testTursoConnection` uses global `fetch` (fine on Node ≥20,
      credential-test time only). Could switch to n8n's `httpRequest` helper for
      consistency with the rest of the node.
- [ ] Consider typed column definitions for Insert (competitor supports `id:int,name:text`)
      — currently everything binds as text/integer/float inferred from the JS value.
- [ ] `select` / `listTables` / `executeBatch` run once against item 0 (don't fan out
      per input item). Decide if per-item fan-out is wanted for any of them.

## Notes / gotchas
- Verified nodes may NOT have runtime dependencies — keep `dependencies` empty.
- Duplicate-service risk is low: the competing `n8n-nodes-turso` (vvonkledge, 0.5.0) ships
  runtime deps (`@libsql/client`, `n8n-core`, `n8n-workflow`), so it cannot be verified.
  The guideline "MUST not be an existing node" targets built-in/verified nodes.
- Package name must start with `n8n-nodes-` or `@scope/n8n-nodes-`. `n8n-node-turso`
  (singular) would be rejected.
- Publishing must go through GitHub Actions with provenance (mandatory since 2026-05-01).
  Local `npm publish` is not accepted for verification.
- `@n8n/node-cli` must stay ≥ 0.23.0 (currently 0.37.4) for the provenance flag.
