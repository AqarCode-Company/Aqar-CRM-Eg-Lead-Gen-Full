/**
 * One workspace per app, seeded once before the first spec runs.
 *
 * The specs reseed their own workspace before they touch a row (the journeys write), so this is the
 * early failure: if the emulator, the database or the seed script is not ready, the run stops here
 * with one clear message instead of a set of confusing test failures.
 */
import { APPS, appFor } from './lib/config.mjs';
import { ensureOwnerAccount, seedWorkspace, waitForEmulator } from './lib/workspace.mjs';

export default async function globalSetup() {
  await waitForEmulator();
  for (const name of Object.keys(APPS)) {
    const app = appFor(name);
    await ensureOwnerAccount(app);
    const { summary, counts } = await seedWorkspace(app);
    console.log(`[next-e2e] ${name}: ${summary} -> ${JSON.stringify(counts)}`);
  }
}
