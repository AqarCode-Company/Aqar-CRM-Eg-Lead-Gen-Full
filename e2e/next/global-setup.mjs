/**
 * One workspace, seeded once before the first spec runs.
 *
 * The specs reseed themselves before they touch a row (the journey writes), so this is the early
 * failure: if the emulator, the database or the seed script is not ready, the run stops here with
 * one clear message instead of three confusing test failures.
 */
import { ensureOwnerAccount, seedWorkspace, waitForEmulator } from './lib/workspace.mjs';

export default async function globalSetup() {
  await waitForEmulator();
  await ensureOwnerAccount();
  const { summary, counts } = await seedWorkspace();
  console.log(`[next-e2e] seeded workspace: ${summary} -> ${JSON.stringify(counts)}`);
}
