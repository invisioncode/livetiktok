#!/usr/bin/env node
/**
 * Cloudflare & Client Deployment Preflight Validator
 *
 * Detects:
 * - Placeholder D1 database_id / KV namespace IDs (00000000-...)
 * - Placeholder hostnames (.example, replace-with-...)
 * - Localhost URLs in staging / production configs
 * - Missing CORS origins matching client origins
 * - Staging resources accidentally reused in production
 * - Missing or placeholder secrets in local .dev.vars or CI env
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const envIdx = args.indexOf("--env");
const targetEnv = envIdx >= 0 ? (args[envIdx + 1] ?? "staging") : "staging";

if (!["development", "staging", "production"].includes(targetEnv)) {
  console.error(`Invalid --env "${targetEnv}". Expected development | staging | production.`);
  process.exit(1);
}

const wranglerPath = path.resolve(process.cwd(), "apps/api/wrangler.jsonc");
if (!fs.existsSync(wranglerPath)) {
  console.error(`Missing ${wranglerPath}`);
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(wranglerPath, "utf8"));
const envBlock = targetEnv === "development" ? config : config.env?.[targetEnv];

const errors = [];
const warnings = [];

if (!envBlock) {
  errors.push(`Environment block env.${targetEnv} is missing in apps/api/wrangler.jsonc`);
} else {
  const vars = envBlock.vars ?? {};
  const d1 = envBlock.d1_databases?.[0];
  const kv = envBlock.kv_namespaces?.[0];
  const r2 = envBlock.r2_buckets?.[0];
  const doBinding = envBlock.durable_objects?.bindings?.[0];

  if (vars.ENVIRONMENT !== targetEnv) {
    errors.push(`vars.ENVIRONMENT is "${vars.ENVIRONMENT}", expected "${targetEnv}".`);
  }

  if (!doBinding || doBinding.class_name !== "RoomDO") {
    errors.push(`Missing Durable Object RoomDO binding for ${targetEnv}.`);
  }

  if (!d1?.database_id || (targetEnv !== "development" && /^0+$/.test(d1.database_id.replace(/-/g, "")))) {
    errors.push(`D1 database_id for ${targetEnv} is still a placeholder (${d1?.database_id ?? "missing"}).`);
  }

  if (!kv?.id || (targetEnv !== "development" && /^0+$/.test(kv.id.replace(/-/g, "")))) {
    errors.push(`KV namespace id for ${targetEnv} is still a placeholder (${kv?.id ?? "missing"}).`);
  }

  if (!r2?.bucket_name) {
    errors.push(`R2 bucket_name is missing for ${targetEnv}.`);
  }

  // Prevent staging resource reuse in production
  if (targetEnv === "production" && config.env?.staging) {
    const stg = config.env.staging;
    if (d1?.database_id && d1.database_id === stg.d1_databases?.[0]?.database_id && !/^0+$/.test(d1.database_id.replace(/-/g, ""))) {
      errors.push("Production D1 database_id matches Staging D1 database_id.");
    }
    if (kv?.id && kv.id === stg.kv_namespaces?.[0]?.id && !/^0+$/.test(kv.id.replace(/-/g, ""))) {
      errors.push("Production KV namespace id matches Staging KV namespace id.");
    }
    if (r2?.bucket_name && r2.bucket_name === stg.r2_buckets?.[0]?.bucket_name) {
      errors.push("Production R2 bucket_name matches Staging R2 bucket_name.");
    }
  }

  const cors = String(vars.CORS_ALLOWED_ORIGINS ?? "").trim();
  if (!cors) {
    errors.push(`CORS_ALLOWED_ORIGINS is empty for ${targetEnv}.`);
  } else {
    const origins = cors.split(",").map((s) => s.trim()).filter(Boolean);
    if (origins.includes("*")) {
      errors.push(`Wildcard "*" CORS origin is forbidden in ${targetEnv}.`);
    }
    for (const origin of origins) {
      if (targetEnv !== "development" && (/localhost|127\.0\.0\.1/i.test(origin) || !origin.startsWith("https://"))) {
        errors.push(`Invalid non-HTTPS or localhost CORS origin "${origin}" in ${targetEnv}.`);
      }
      if (/\.example$/i.test(new URL(origin).hostname)) {
        errors.push(`Placeholder CORS domain "${origin}" detected in ${targetEnv}.`);
      }
    }
  }
}

// Validate client API URLs when passed via CI or shell environment
const clientUrls = [
  ["EXPO_PUBLIC_API_BASE_URL", process.env.EXPO_PUBLIC_API_BASE_URL],
  ["VITE_API_BASE_URL", process.env.VITE_API_BASE_URL],
];
for (const [name, val] of clientUrls) {
  if (!val) {
    if (targetEnv !== "development") {
      warnings.push(`${name} is not set in environment; ensure it is provided during ${targetEnv} frontend/mobile build.`);
    }
    continue;
  }
  if (targetEnv !== "development" && (/localhost|127\.0\.0\.1/i.test(val) || !val.startsWith("https://"))) {
    errors.push(`${name}="${val}" is invalid for ${targetEnv} (must be HTTPS and not localhost).`);
  }
  if (/example|replace-with/i.test(val)) {
    errors.push(`${name}="${val}" contains placeholder text.`);
  }
}

// Check secrets readiness (local .dev.vars for dev, env vars for CI check)
if (targetEnv === "development") {
  const devVarsPath = path.resolve(process.cwd(), "apps/api/.dev.vars");
  if (!fs.existsSync(devVarsPath)) {
    warnings.push("apps/api/.dev.vars missing (copy from apps/api/.dev.vars.example).");
  } else {
    const raw = fs.readFileSync(devVarsPath, "utf8");
    for (const key of ["SFU_APP_ID", "SFU_APP_SECRET", "JWT_SECRET", "ROOM_TOKEN_SECRET"]) {
      const m = raw.match(new RegExp(`^${key}=(.*)$`, "m"));
      if (!m || !m[1].trim() || /replace-with/i.test(m[1])) {
        warnings.push(`apps/api/.dev.vars ${key} is unset or placeholder (real SFU staging media calls will fail).`);
      }
    }
  }
} else {
  const requiredSecrets = ["SFU_APP_ID", "SFU_APP_SECRET", "TURN_KEY_ID", "TURN_KEY_API_TOKEN", "JWT_SECRET", "ROOM_TOKEN_SECRET"];
  for (const key of requiredSecrets) {
    const val = process.env[key];
    if (!val) {
      warnings.push(`Secret ${key} not in shell env (required in Cloudflare Worker secrets for ${targetEnv}).`);
    } else if (/replace-with|dev-only/i.test(val)) {
      errors.push(`Secret ${key} contains a dev/placeholder value in ${targetEnv}!`);
    }
  }
}

for (const w of warnings) {
  console.warn(`[WARN] ${w}`);
}
if (errors.length > 0) {
  for (const e of errors) {
    console.error(`[FAIL] ${e}`);
  }
  console.error(`\nPreflight failed for "${targetEnv}" (${errors.length} error(s), ${warnings.length} warning(s)).`);
  process.exit(1);
}

console.log(`[PASS] Preflight config validation passed for "${targetEnv}" (${warnings.length} warning(s)).`);
