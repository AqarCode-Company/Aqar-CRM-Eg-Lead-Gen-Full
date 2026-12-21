import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const vulnerableTarball =
  "https://registry.npmjs.org/xlsx/-/xlsx-0.18.5.tgz";
const expectedAdvisories = [
  "GHSA-4r6h-8v6p-xvw6",
  "GHSA-5pgg-2g8v-p4x9",
];
const probeDirectory = mkdtempSync(join(tmpdir(), "aqar-pnpm-audit-tarball-"));
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

function runPnpm(args) {
  return spawnSync(pnpm, args, {
    cwd: probeDirectory,
    encoding: "utf8",
    shell: process.platform === "win32",
    timeout: 120_000,
    windowsHide: true,
  });
}

function outputOf(result) {
  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
}

try {
  writeFileSync(
    join(probeDirectory, "package.json"),
    JSON.stringify(
      {
        name: "aqar-pnpm-audit-tarball-probe",
        private: true,
        version: "0.0.0",
        dependencies: { xlsx: vulnerableTarball },
      },
      null,
      2,
    ),
  );

  const install = runPnpm([
    "install",
    "--lockfile-only",
    "--ignore-scripts",
    "--registry=https://registry.npmjs.org",
  ]);
  if (install.error || install.status !== 0) {
    throw new Error(
      `Could not create the disposable audit lockfile:\n${outputOf(install)}`,
    );
  }

  const audit = runPnpm([
    "audit",
    "--audit-level=high",
    "--json",
    "--registry=https://registry.npmjs.org",
  ]);
  const report = outputOf(audit);
  if (audit.error) {
    throw new Error(`pnpm audit could not complete:\n${report}`);
  }
  if (audit.status === 0) {
    throw new Error("pnpm audit missed the known high advisories in xlsx@0.18.5.");
  }
  if (!/xlsx/i.test(report)) {
    throw new Error(`pnpm audit failed without reporting the xlsx tarball:\n${report}`);
  }
  const missing = expectedAdvisories.filter((advisory) => !report.includes(advisory));
  if (missing.length > 0) {
    throw new Error(
      `pnpm audit did not report expected advisories ${missing.join(", ")}:\n${report}`,
    );
  }

  console.log("pnpm audit detected both known high advisories in the URL tarball.");
} finally {
  rmSync(probeDirectory, { recursive: true, force: true });
}
