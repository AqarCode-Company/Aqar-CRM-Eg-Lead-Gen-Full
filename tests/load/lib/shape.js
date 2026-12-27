/**
 * The five test types, as k6 scenarios.
 *
 * Each type answers one question, and the shape is what makes the answer mean something: a load
 * test that ramps and holds says whether the system meets its budget at expected peak, a stress test
 * that steps past peak says where it stops, a soak holds a fraction of peak for hours so a leak has
 * time to show, and a spike jumps and drops so recovery is observable.
 *
 *   TEST_TYPE   smoke | load | stress | soak | spike, default smoke
 *   VUS         expected concurrent users at peak, default 20
 *   DURATION    the hold, default 10m for load, 1m for smoke, 2h for soak
 *
 * The numbers are the caller's: VUS is the capacity worksheet's per-instance figure until a run
 * says otherwise, and a run that passes at 20 says nothing about 200.
 */

const TEST_TYPES = ['smoke', 'load', 'stress', 'soak', 'spike'];

export function testType() {
  const type = __ENV.TEST_TYPE || 'smoke';
  if (!TEST_TYPES.includes(type)) {
    throw new Error(`TEST_TYPE must be one of ${TEST_TYPES.join(', ')}; got "${type}".`);
  }
  return type;
}

export function peakUsers() {
  return Math.max(1, Number(__ENV.VUS || 20));
}

/** The scenario for a test type. Returned as `scenarios` so a journey file spreads it into options. */
export function scenario(type = testType()) {
  const vus = peakUsers();
  switch (type) {
    case 'smoke':
      // One user, long enough to catch a broken script or a dead rig rather than a slow system.
      return { smoke: { executor: 'constant-vus', vus: 1, duration: __ENV.DURATION || '1m' } };
    case 'load':
      // Ramp, hold at expected peak, ramp down. The hold is the part that is compared.
      return {
        load: {
          executor: 'ramping-vus',
          startVUs: 1,
          stages: [
            { duration: '2m', target: vus },
            { duration: __ENV.DURATION || '10m', target: vus },
            { duration: '1m', target: 0 },
          ],
        },
      };
    case 'stress':
      // Step past peak until something gives. The thresholds abort the run when it does, so the
      // breaking point is the last stage that held rather than the whole table after the fact.
      return {
        stress: {
          executor: 'ramping-vus',
          startVUs: 1,
          stages: [
            { duration: '2m', target: vus },
            { duration: '5m', target: vus * 2 },
            { duration: '5m', target: vus * 4 },
            { duration: '2m', target: 0 },
          ],
        },
      };
    case 'soak':
      // 70% of peak, held long enough for a leak or a drifting pool to show.
      return {
        soak: {
          executor: 'constant-vus',
          vus: Math.max(1, Math.round(vus * 0.7)),
          duration: __ENV.DURATION || '2h',
        },
      };
    case 'spike':
      // Ten times peak in ten seconds, held, then dropped: the question is recovery, not the peak.
      return {
        spike: {
          executor: 'ramping-vus',
          startVUs: 1,
          stages: [
            { duration: '1m', target: 1 },
            { duration: '10s', target: vus * 10 },
            { duration: '1m', target: vus * 10 },
            { duration: '10s', target: 1 },
            { duration: '2m', target: 0 },
          ],
        },
      };
    default:
      throw new Error(`Unknown test type "${type}".`);
  }
}

/** Options shared by every journey: the scenario, the summary stats, and no response bodies at load. */
export function baseOptions(type = testType()) {
  return {
    scenarios: scenario(type),
    // A load run reads status codes, not payloads. Keeping bodies out of memory is what lets one
    // generator drive thousands of iterations without the client becoming the bottleneck.
    discardResponseBodies: type !== 'smoke',
    summaryTrendStats: ['avg', 'min', 'med', 'p(50)', 'p(90)', 'p(95)', 'p(99)', 'max'],
    // Keep connections alive: a fresh TCP and TLS handshake per iteration measures the generator's
    // handshake cost, not the server's work.
    noConnectionReuse: false,
  };
}
