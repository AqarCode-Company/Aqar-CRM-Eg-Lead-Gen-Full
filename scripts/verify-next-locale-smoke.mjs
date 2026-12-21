import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hostname = '127.0.0.1';
// Every application shell decides lang/dir from the same locale cookie in its root layout.
// The production builds must already exist (CI builds all applications before this step).
const APPS = [
  'venture-studio',
  'market-research',
  'solution-studio',
  'commercial-hub',
  'crm-sales',
  'delivery-success',
  'growth-operations',
];

async function availablePort() {
  const probe = createServer();
  await new Promise((resolveListen, rejectListen) => {
    probe.once('error', rejectListen);
    probe.listen(0, hostname, resolveListen);
  });
  const address = probe.address();
  if (!address || typeof address === 'string') {
    throw new Error('Could not allocate a local port for the Next.js smoke test.');
  }
  await new Promise((resolveClose, rejectClose) => {
    probe.close((error) => (error ? rejectClose(error) : resolveClose()));
  });
  return address.port;
}

function assertHtmlLanguage(html, language, direction) {
  const tag = html.match(/<html\b[^>]*>/i)?.[0] ?? '';
  if (!tag.includes(`lang="${language}"`) || !tag.includes(`dir="${direction}"`)) {
    throw new Error(`Expected <html> to use ${language}/${direction}; received: ${tag}`);
  }
}

async function smokeApp(appName) {
  const appDirectory = join(repositoryRoot, 'apps', appName);
  const nextCli = join(appDirectory, 'node_modules', 'next', 'dist', 'bin', 'next');
  const port = await availablePort();
  const origin = `http://${hostname}:${port}`;
  const server = spawn(
    process.execPath,
    [nextCli, 'start', '--hostname', hostname, '--port', String(port)],
    { cwd: appDirectory, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let serverLog = '';
  const remember = (chunk) => {
    serverLog = (serverLog + chunk.toString()).slice(-12_000);
  };
  server.stdout.on('data', remember);
  server.stderr.on('data', remember);

  async function stopServer() {
    if (server.exitCode !== null || server.signalCode !== null) return;
    server.kill('SIGTERM');
    await Promise.race([once(server, 'exit'), delay(3_000)]);
    if (server.exitCode === null && server.signalCode === null) {
      server.kill('SIGKILL');
      await once(server, 'exit');
    }
  }

  async function waitForPage() {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (server.exitCode !== null || server.signalCode !== null) {
        throw new Error(`Next.js exited before becoming ready.\n${serverLog}`);
      }
      try {
        const response = await fetch(origin);
        if (response.ok) return response;
      } catch {
        // The server is still starting.
      }
      await delay(500);
    }
    throw new Error(`Next.js did not become ready within 30 seconds.\n${serverLog}`);
  }

  try {
    const ready = await waitForPage();
    const arabicHtml = await ready.text();
    assertHtmlLanguage(arabicHtml, 'ar', 'rtl');

    const englishResponse = await fetch(origin, { headers: { cookie: 'locale=en' } });
    if (!englishResponse.ok) {
      throw new Error(`English locale request returned HTTP ${englishResponse.status}.\n${serverLog}`);
    }
    const englishHtml = await englishResponse.text();
    assertHtmlLanguage(englishHtml, 'en', 'ltr');
  } catch (error) {
    throw new Error(`${appName}: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await stopServer();
  }
  process.stdout.write(`${appName}: rendered Arabic RTL by default and English LTR for locale=en.\n`);
}

for (const appName of APPS) {
  await smokeApp(appName);
}
process.stdout.write(`All ${APPS.length} Next.js apps rendered Arabic RTL by default and English LTR for locale=en.\n`);
