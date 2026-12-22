#!/usr/bin/env node
/**
 * Verify the API contract against the running app.
 *
 * A contract document that nobody tests is a wish. This calls the app and asserts what
 * docs/architecture/api-contract-conventions.md and docs/architecture/api-contract.md say: the unauthenticated statuses, the
 * unknown action, the wrong method, the envelope of a real read, the rejection of an unknown
 * collection, and that the served OpenAPI document describes the endpoint that actually exists.
 *
 *   scripts/rig-up.sh
 *   . /tmp/rig.env
 *   node scripts/verify-api-contract.mjs
 *
 * Exits 0 only when every assertion holds.
 */
import { readFileSync } from 'node:fs';

const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const AUTH_EMULATOR = process.env.RIG_AUTH_EMULATOR ?? 'http://127.0.0.1:9099';
const EMAIL = process.env.RIG_EMAIL ?? 'rig@aqarcode.test';
const PASSWORD = process.env.RIG_PASSWORD ?? 'RigPass1234';

const contract = JSON.parse(readFileSync('docs/architecture/api-contract.json', 'utf8'));
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function call(path, options = {}) {
  const response = await fetch(APP_URL + path, options);
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text.slice(0, 200);
  }
  return { status: response.status, body };
}

async function main() {
  const signIn = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, returnSecureToken: true }),
    },
  );
  if (!signIn.ok) throw new Error(`the auth emulator refused the rig user: ${signIn.status}`);
  const token = (await signIn.json()).idToken;

  const post = (path, body, headers = {}) =>
    call(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  // 1. No credentials.
  const anonymous = await post('/api/db/query', { collection: 'companies' });
  check(
    'an unauthenticated call is 401 with the documented message',
    anonymous.status === 401 && anonymous.body?.error === 'Authentication required.',
    `${anonymous.status} ${JSON.stringify(anonymous.body)}`,
  );

  // 2. A token that is not a session.
  const badToken = await post('/api/db/query', { collection: 'companies' }, { Authorization: 'Bearer not-a-token' });
  check(
    'an invalid token is 401 "Invalid or expired session."',
    badToken.status === 401 && badToken.body?.error === 'Invalid or expired session.',
    `${badToken.status} ${JSON.stringify(badToken.body)}`,
  );

  // 3. An action that does not exist.
  const unknown = await post('/api/db/this-action-does-not-exist', {}, { Authorization: `Bearer ${token}` });
  check(
    'an unknown action is 404 "Unknown action: <name>"',
    unknown.status === 404 && String(unknown.body?.error ?? '').startsWith('Unknown action:'),
    `${unknown.status} ${JSON.stringify(unknown.body)}`,
  );

  // 4. The wrong method.
  const wrongMethod = await call('/api/db/query', { headers: { Authorization: `Bearer ${token}` } });
  check(
    'GET on the action endpoint is 405 "Use POST."',
    wrongMethod.status === 405 && wrongMethod.body?.error === 'Use POST.',
    `${wrongMethod.status} ${JSON.stringify(wrongMethod.body)}`,
  );

  // 5. A real read answers with the envelope the document describes.
  const query = await post('/api/db/query', { collection: 'companies', limit: 1 }, { Authorization: `Bearer ${token}` });
  const envelopeOk =
    query.status === 200 && Array.isArray(query.body?.docs) && query.body.docs.every((doc) => 'id' in doc && 'data' in doc);
  check('query answers 200 with {docs:[{id,data}]}', envelopeOk, `${query.status} keys=${Object.keys(query.body ?? {}).join(',')}`);

  // 6. A collection that is not in the allow-list is refused, not queried.
  const badCollection = await post('/api/db/query', { collection: 'pg_catalog' }, { Authorization: `Bearer ${token}` });
  check(
    'an unknown collection is refused',
    badCollection.status === 400 || badCollection.status === 404,
    `${badCollection.status} ${JSON.stringify(badCollection.body).slice(0, 120)}`,
  );

  // 7. A page action answers with the page envelope.
  const page = await post('/api/db/companies-page', { limit: 1 }, { Authorization: `Bearer ${token}` });
  check(
    'companies-page answers 200 with {items:[...]}',
    page.status === 200 && Array.isArray(page.body?.items),
    `${page.status} keys=${Object.keys(page.body ?? {}).join(',')}`,
  );

  // 8. The served OpenAPI document describes the endpoint that exists, not one that does not.
  const spec = await call('/api/v1/openapi.json');
  const specText = JSON.stringify(spec.body);
  const describesRealSurface = spec.status === 200 && specText.includes('/api/db/{action}');
  const noFiction = !/Firestore/.test(specText) && !/PATCH/.test(specText);
  check('the OpenAPI document describes POST /api/db/{action}', describesRealSurface, `status ${spec.status}`);
  check('the OpenAPI document no longer describes an API that does not exist', noFiction, noFiction ? 'no Firestore, no PATCH routes' : 'still mentions Firestore or PATCH');

  // 9. The generated document and the code agree on the action list.
  const generatedActions = contract.actions.map((action) => action.action);
  const probe = generatedActions.filter((name) => name !== 'website-pricing-public').slice(0, 12);
  let mismatched = [];
  for (const action of probe) {
    const answer = await post(`/api/db/${action}`, {}, { Authorization: `Bearer ${token}` });
    if (answer.status === 404 && String(answer.body?.error ?? '').startsWith('Unknown action:')) mismatched.push(action);
  }
  check(
    'every sampled action in the generated document exists in the app',
    mismatched.length === 0,
    mismatched.length ? `missing: ${mismatched.join(', ')}` : `${probe.length} actions sampled`,
  );

  const failed = results.filter((result) => !result.ok);
  console.log(JSON.stringify({ assertions: results.length, failed: failed.length }, null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
