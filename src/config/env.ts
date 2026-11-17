const durationPattern = /^(\d+)(ms|s|m|h|d|w|y)$/;

function validJwtDuration(value: string) {
  const match = durationPattern.exec(value);
  if (!match) return false;
  const amount = Number(match[1]);
  const unitMs: Record<string, number> = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000, y: 31536000000 };
  const milliseconds = amount * unitMs[match[2]];
  return amount > 0 && Number.isSafeInteger(milliseconds) && milliseconds <= 30 * 86400000;
}

export function validateEnvironment(env: NodeJS.ProcessEnv = process.env) {
  const errors: string[] = [];
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) errors.push("DATABASE_URL is required");
  else {
    try {
      const parsed = new URL(databaseUrl);
      if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) errors.push("DATABASE_URL must use PostgreSQL");
    } catch { errors.push("DATABASE_URL must be a valid PostgreSQL URL"); }
  }

  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) errors.push("JWT_SECRET is required");
  else if (Buffer.byteLength(jwtSecret, "utf8") < 32 || /^(change[-_ ]?me|replace|secret|password|test)/i.test(jwtSecret)) {
    errors.push("JWT_SECRET must be a non-default secret of at least 32 bytes");
  }

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push("PORT must be an integer from 1 to 65535");
  if (env.TRUST_PROXY && !["true", "false"].includes(env.TRUST_PROXY.toLowerCase())) errors.push("TRUST_PROXY must be true or false");
  if (env.JWT_EXPIRES_IN && !validJwtDuration(env.JWT_EXPIRES_IN)) errors.push("JWT_EXPIRES_IN must be a positive duration of 30 days or less, such as 15m or 1h");
  if (env.DELIVERY_SERVICE_RADIUS_KM !== undefined && env.DELIVERY_SERVICE_RADIUS_KM !== "") {
    const radius = Number(env.DELIVERY_SERVICE_RADIUS_KM);
    if (!Number.isFinite(radius) || radius <= 0 || radius > 100) errors.push("DELIVERY_SERVICE_RADIUS_KM must be greater than 0 and no more than 100");
  }
  const hasEtaMin = Boolean(env.DELIVERY_ETA_MIN_MINUTES);
  const hasEtaMax = Boolean(env.DELIVERY_ETA_MAX_MINUTES);
  if (hasEtaMin !== hasEtaMax) errors.push("DELIVERY_ETA_MIN_MINUTES and DELIVERY_ETA_MAX_MINUTES must be configured together");
  if ((hasEtaMin || hasEtaMax) && !env.DELIVERY_SERVICE_RADIUS_KM) errors.push("Delivery estimates require DELIVERY_SERVICE_RADIUS_KM coverage configuration");
  if (hasEtaMin && hasEtaMax) {
    const etaMin = Number(env.DELIVERY_ETA_MIN_MINUTES);
    const etaMax = Number(env.DELIVERY_ETA_MAX_MINUTES);
    if (!Number.isInteger(etaMin) || !Number.isInteger(etaMax) || etaMin < 1 || etaMax < etaMin || etaMax > 1440) {
      errors.push("Delivery estimate minutes must be positive integers with max greater than or equal to min and max no more than 1440");
    }
  }
  for (const [name, fallback, max] of [["DB_POOL_MAX", 10, 100], ["DB_CONNECT_TIMEOUT_MS", 5000, 120000], ["DB_IDLE_TIMEOUT_MS", 30000, 600000]] as const) {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > max) errors.push(`${name} must be an integer from 1 to ${max}`);
  }

  if (env.NODE_ENV === "production" && !env.FRONTEND_URL) errors.push("FRONTEND_URL is required in production");
  if (env.FRONTEND_URL) {
    const origins = env.FRONTEND_URL.split(",").map(value => value.trim()).filter(Boolean);
    if (!origins.length) errors.push("FRONTEND_URL must contain at least one origin");
    for (const origin of origins) {
      try {
        const parsed = new URL(origin);
        if (!['http:', 'https:'].includes(parsed.protocol) || (parsed.pathname !== "/" && parsed.pathname !== "") || parsed.search || parsed.hash) {
          errors.push("FRONTEND_URL entries must be HTTP(S) origins without a path");
          break;
        }
        if (env.NODE_ENV === "production" && parsed.protocol !== "https:" && !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
          errors.push("Production FRONTEND_URL origins must use HTTPS");
          break;
        }
      } catch { errors.push("FRONTEND_URL must contain valid comma-separated origins"); break; }
    }
  }

  if ((env.RAZORPAY_KEY_ID && !env.RAZORPAY_KEY_SECRET) || (!env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET)) {
    errors.push("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured together");
  }

  if (errors.length) throw new Error(`Invalid environment configuration: ${errors.join("; ")}`);
}
