import { spawn } from 'node:child_process';

const port = 3000;
const baseUrl = `http://127.0.0.1:${port}`;
const child = spawn('bun', ['run', 'start'], {
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
child.stdout.on('data', (chunk) => { output += chunk.toString(); });
child.stderr.on('data', (chunk) => { output += chunk.toString(); });

const timeout = Date.now() + 15_000;
let response;

try {
  while (Date.now() < timeout) {
    if (child.exitCode !== null) {
      throw new Error(`Production server exited early (code ${child.exitCode}).\n${output}`);
    }

    try {
      response = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(1_000),
      });
      if (response.ok) break;
    } catch {
      // The server may still be starting; retry until the bounded deadline.
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  if (!response?.ok) {
    throw new Error(`Production API health endpoint did not become ready.\n${output}`);
  }

  const body = await response.json();
  if (body?.status !== 'ok' || body?.service !== 'aqarcode-crm') {
    throw new Error(`Unexpected production health response: ${JSON.stringify(body)}`);
  }

  console.log('Production API smoke test passed: /api/health returned the expected payload.');
} finally {
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      resolve();
    }, 2_000);
  });
}
