/**
 * Full system check: verifies build, TypeScript, critical routes and notification flows.
 * Run: npx tsx scripts/full-system-check.ts
 *
 * Requires: .env.local with MONGODB_URI (for notification test).
 * Optional: SKIP_BUILD=1 to skip Next.js build (faster), SKIP_NOTIFICATIONS=1 to skip DB test.
 */

import { execSync, spawnSync } from "child_process";
import { existsSync } from "fs";
import { resolve } from "path";

const ROOT = resolve(process.cwd());
const results: { name: string; ok: boolean; output?: string; error?: string }[] = [];

function run(name: string, command: string, opts?: { timeout?: number; cwd?: string }): boolean {
  try {
    const result = spawnSync(command, {
      shell: true,
      cwd: opts?.cwd ?? ROOT,
      timeout: opts?.timeout ?? 120_000,
      encoding: "utf-8",
    });
    const ok = result.status === 0;
    results.push({
      name,
      ok,
      output: result.stdout?.slice(-500),
      error: result.stderr?.slice(-500),
    });
    return ok;
  } catch (e: any) {
    results.push({ name, ok: false, error: e.message });
    return false;
  }
}

async function main() {
  console.log("Full system check\n");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

  // 1) Critical files exist
  const criticalPaths = [
    "src/app/layout.tsx",
    "src/app/page.tsx",
    "src/lib/db/connection.ts",
    "src/lib/db/models/User.ts",
    "src/lib/db/models/Notification.ts",
    "src/app/api/auth/login/route.ts",
    "src/app/api/auth/forgot-password/route.ts",
    "src/app/api/auth/reset-password/[token]/route.ts",
    "src/app/api/notifications/route.ts",
    "src/app/api/reports/[reportType]/route.ts",
    "src/app/api/reports/export/route.ts",
  ];
  let filesOk = true;
  for (const p of criticalPaths) {
    const full = resolve(ROOT, p);
    if (!existsSync(full)) {
      console.log(`  ❌ Missing: ${p}`);
      filesOk = false;
    }
  }
  if (filesOk) {
    console.log("  ✅ Critical files present");
  }
  results.push({ name: "Critical files", ok: filesOk });

  // 2) TypeScript (no emit)
  console.log("\n2. TypeScript (tsc --noEmit)...");
  const tscOk = run("TypeScript", "npx tsc --noEmit", { timeout: 60_000 });
  console.log(tscOk ? "  ✅ Passed" : "  ❌ Failed");

  // 3) Next.js build (optional)
  if (process.env.SKIP_BUILD !== "1") {
    console.log("\n3. Next.js build...");
    const buildOk = run("Next.js build", "npm run build", { timeout: 300_000 });
    console.log(buildOk ? "  ✅ Passed" : "  ❌ Failed");
  } else {
    console.log("\n3. Next.js build (skipped, SKIP_BUILD=1)");
    results.push({ name: "Next.js build", ok: true });
  }

  // 4) ESLint
  console.log("\n4. ESLint...");
  const lintOk = run("ESLint", "npm run lint", { timeout: 90_000 });
  // Lint can pass with warnings; Next.js lint typically exits 0 for warnings
  console.log(lintOk ? "  ✅ Passed (warnings only are ok)" : "  ❌ Failed");

  // 5) Notification flows (optional, needs DB)
  if (process.env.SKIP_NOTIFICATIONS !== "1") {
    console.log("\n5. Notification flows test...");
    const notifOk = run("Notification flows", "npx tsx scripts/test-notification-flows.ts", {
      timeout: 30_000,
    });
    console.log(notifOk ? "  ✅ Passed" : "  ❌ Failed (check MONGODB_URI in .env.local)");
  } else {
    console.log("\n5. Notification flows (skipped, SKIP_NOTIFICATIONS=1)");
    results.push({ name: "Notification flows", ok: true });
  }

  // Summary
  const failed = results.filter((r) => !r.ok);
  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  if (failed.length === 0) {
    console.log("Result: All checks passed.");
  } else {
    console.log(`Result: ${failed.length} check(s) failed:`);
    failed.forEach((f) => {
      console.log(`  - ${f.name}`);
      if (f.error) console.log(`    ${f.error.slice(0, 200)}`);
    });
  }
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
