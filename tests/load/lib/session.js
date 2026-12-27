/**
 * The one place the load tests talk to the rig.
 *
 * Everything under tests/load/ imports from here, so the sign-in flow, the action path and the target
 * guard are one edit rather than six.
 *
 * The target rules are the point of this file. The default target is the local rig that
 * `scripts/rig-up.sh` starts. A non-loopback target is refused unless ALLOW_REMOTE=1 is set on
 * purpose, and even then the script only ever runs against an environment the operator owns: a
 * production deployment is never a load-test target, because the run would spend real capacity,
 * write real rows and page whoever is on call.
 *
 *   BASE_URL     the app, default http://127.0.0.1:3000
 *   AUTH_URL     the Firebase Auth emulator, default http://127.0.0.1:9099
 *   RIG_EMAIL    the seeded verified user, default rig@aqarcode.test
 *   RIG_PASSWORD default RigPass1234
 *   THINK_SECONDS  pause between a user's actions, default 20
 */
import http from 'k6/http';
import { fail } from 'k6';

const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\]|::1)$/;

export const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';
export const AUTH_URL = __ENV.AUTH_URL || 'http://127.0.0.1:9099';
export const EMAIL = __ENV.RIG_EMAIL || 'rig@aqarcode.test';
export const PASSWORD = __ENV.RIG_PASSWORD || 'RigPass1234';
export const API_KEY = __ENV.FIREBASE_API_KEY || 'fake-api-key';
export const THINK_SECONDS = Number(__ENV.THINK_SECONDS || 20);

/** Host of a URL without depending on the WHATWG URL class. */
function hostOf(url) {
  return /^https?:\/\/([^/:]+)/.exec(url)?.[1] ?? '';
}

/**
 * Refuse to run anywhere but the rig unless the operator said otherwise.
 *
 * `fail()` aborts the run before a single request is sent, which is the behaviour wanted here: a
 * mistyped BASE_URL must not become traffic against something that is not disposable.
 */
export function assertLocalTarget() {
  const remote = [BASE_URL, AUTH_URL].filter((url) => !LOOPBACK.test(hostOf(url)));
  if (remote.length > 0 && __ENV.ALLOW_REMOTE !== '1') {
    fail(
      `Refusing to run: ${remote.join(', ')} is not a loopback address. ` +
        'Load tests run against scripts/rig-up.sh. Set ALLOW_REMOTE=1 only for a disposable ' +
        'environment you own, and never for production.',
    );
  }
}

/**
 * Sign in as the seeded user and return the ID token the API accepts.
 *
 * The emulator answers the same Identity Toolkit endpoints as Google, so this is the flow the
 * browser uses, not a shortcut around it. The token is valid for an hour; `authHeaders` refreshes
 * it before that, which is what makes a soak run possible.
 */
export function signIn() {
  const res = http.post(
    `${AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`,
    JSON.stringify({ email: EMAIL, password: PASSWORD, returnSecureToken: true }),
    { headers: { 'Content-Type': 'application/json' }, tags: { journey: 'sign-in' } },
  );
  if (res.status !== 200) {
    fail(
      `Sign-in failed with ${res.status}. Is the rig up (scripts/rig-up.sh) and is ${EMAIL} created and verified? ${res.body}`,
    );
  }
  const body = res.json();
  if (!body || !body.idToken) fail(`Sign-in returned no idToken: ${res.body}`);
  return body.idToken;
}

// Per-VU cache. k6 gives each VU its own module instance, so this is one token per virtual user.
let token = null;
let refreshAt = 0;

/** Headers for an authenticated action, refreshing the token when it is close to expiring. */
export function authHeaders() {
  if (!token || Date.now() > refreshAt) {
    token = signIn();
    // The emulator's tokens last an hour; refresh well before that so a long run never sends an
    // expired token and counts an auth failure as a slow endpoint.
    refreshAt = Date.now() + 45 * 60 * 1000;
  }
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

/**
 * One action against the data API. The journey tag is what the thresholds select on, so every
 * request must carry the journey it belongs to or it escapes the budget.
 */
export function callAction(action, payload, headers, journey) {
  return http.post(`${BASE_URL}/api/db/${action}`, JSON.stringify(payload), {
    headers,
    tags: { journey, action },
  });
}

/** The public quote catalogue. No token, because the route is public on purpose. */
export function publicPricing(journey) {
  return http.get(`${BASE_URL}/api/db/website-pricing-public`, {
    headers: { Accept: 'application/json' },
    tags: { journey, action: 'website-pricing-public' },
  });
}

/**
 * Write `count` competitors through the app's own write action, so the search journey has rows to
 * search and the plan it exercises is the one a real import produces.
 *
 * The ids are deterministic, so running this twice leaves the same rows instead of a growing table,
 * and the batch stays under the action's 500-operation cap. A row created here matches a search for
 * "competitor" through `display_name`, which is one of the five columns `runCompetitorsPage`
 * normalises and matches.
 */
export function seedCompetitors(count = 40) {
  const headers = { Authorization: `Bearer ${signIn()}`, 'Content-Type': 'application/json' };
  const ops = [];
  for (let i = 0; i < count; i += 1) {
    ops.push({
      op: 'set',
      collection: 'competitors',
      id: `loadtest-competitor-${i}`,
      data: {
        display_name: `Loadtest Competitor ${i}`,
        name_en: `Loadtest Competitor ${i}`,
        name_ar: `منافس اختبار ${i}`,
        normalized_name: `loadtest competitor ${i}`,
        competitor_type: i % 2 === 0 ? 'saas_local' : 'agency',
        classification: i % 3 === 0 ? 'indirect' : 'direct',
        city: i % 2 === 0 ? 'Cairo' : 'Giza',
        country_code: 'EG',
        website: `https://loadtest-${i}.example.test`,
      },
    });
  }
  for (let start = 0; start < ops.length; start += 100) {
    const res = http.post(`${BASE_URL}/api/db/write`, JSON.stringify({ ops: ops.slice(start, start + 100) }), {
      headers,
      tags: { journey: 'seed' },
    });
    if (res.status !== 200) fail(`Seeding competitors failed with ${res.status}: ${res.body}`);
  }
  return count;
}
