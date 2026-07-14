const crypto = require("node:crypto");
const admin = require("firebase-admin");
const {getFirestore} = require("firebase-admin/firestore");
const {setGlobalOptions} = require("firebase-functions/v2");
const {onRequest} = require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const logger = require("firebase-functions/logger");

if (!admin.apps.length) {
  admin.initializeApp();
}

setGlobalOptions({region: "asia-southeast2", maxInstances: 10});

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_WARNING_DAYS = 2;
const DEFAULT_DELETE_DAYS = 3;
const ACTIVE_PRESENCE_STALE_MS = 15 * 1000;
const ROOMS_PATH = "wheelRooms";
const ERROR_REPORTS_COLLECTION = "error_reports";
const ERROR_GROUPS_COLLECTION = "error_groups";
const ERROR_METRICS_COLLECTION = "error_metrics";
const ERROR_MONITORING_ROOT_PATH = "errorMonitoring";
const ERROR_ENDPOINT_ALLOWED_METHODS = "POST,OPTIONS";
const SUPER_ADMIN_ALLOWED_METHODS = "GET,OPTIONS";
const SUPER_ADMIN_UPDATE_ALLOWED_METHODS = "POST,OPTIONS";
const SUPER_ADMIN_SESSION_ALLOWED_METHODS = "POST,OPTIONS";
const ERROR_MAX_TAGS = 12;
const ERROR_MAX_CONTEXT_ENTRIES = 20;
const DEFAULT_OVERVIEW_HOURS = 24;
const MAX_OVERVIEW_HOURS = 168;
const DEFAULT_GROUP_LIST_LIMIT = 30;
const MAX_GROUP_LIST_LIMIT = 100;
const DEFAULT_REPORT_LIST_LIMIT = 50;
const MAX_REPORT_LIST_LIMIT = 200;
const SUPER_ADMIN_ROOM_LIST_LIMIT = 20;
const SUPER_ADMIN_SESSION_LIST_LIMIT = 20;
const SUPER_ADMIN_SPIN_LIST_LIMIT = 20;
const SUPER_ADMIN_FEEDBACK_LIST_LIMIT = 40;
const SUPER_ADMIN_SESSION_EXPIRING_SOON_MS = 60 * 60 * 1000;
const DEFAULT_FIRESTORE_DATABASE_ID = "default";
const SUPER_ADMIN_DEFAULT_ALLOWED_EMAILS = "krisferial@gmail.com";
const SUPER_ADMIN_PIN_DIGITS = 4;
const SUPER_ADMIN_MAX_PIN_ATTEMPTS = 5;
const SUPER_ADMIN_PIN_LOCK_WINDOW_MS = 10 * 60 * 1000;
const SUPER_ADMIN_DEFAULT_SESSION_DURATION_MS = 12 * 60 * 60 * 1000;
const SUPER_ADMIN_SESSIONS_PATH = "superAdminSessions";
const SUPER_ADMIN_AUTH_ATTEMPTS_PATH = "superAdminAuthAttempts";
const ROOM_ACCESS_KEY_PARAM = "key";
const TELEMETRY_FALLBACK_BASE_URL = "https://wheel.invalid/";

function toPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value;
}

function getFirestoreDb() {
  const configuredDatabaseId = String(
      process.env.FIRESTORE_DATABASE_ID || DEFAULT_FIRESTORE_DATABASE_ID,
  ).trim();
  const databaseId = configuredDatabaseId || DEFAULT_FIRESTORE_DATABASE_ID;
  return getFirestore(databaseId);
}

function toPositiveNumber(value) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) {
    return 0;
  }
  return numberValue;
}

function getRoomIdFromPath(roomPathId) {
  const text = String(roomPathId || "").trim();
  if (!text) {
    return "";
  }
  const separatorIndex = text.indexOf("--");
  if (separatorIndex <= 0) {
    return text;
  }
  return text.slice(0, separatorIndex);
}

function getLatestPresenceTimestamp(room) {
  const candidates = [
    room && room.adminPresence ? room.adminPresence.lastSeen : 0,
    room && room.displayPresence ? room.displayPresence.lastSeen : 0,
    room && room.activeAdmin ? room.activeAdmin.lastSeen : 0,
    room && room.activeRenderer ? room.activeRenderer.lastSeen : 0,
  ].map(toPositiveNumber);
  return Math.max.apply(Math, candidates);
}

function getLastActivityTimestamp(room, latestPresenceAt) {
  const metaLastActivityAt = toPositiveNumber(room && room.meta ? room.meta.lastActivityAt : 0);
  const spinFinishedAt = toPositiveNumber(room && room.spinResult ? room.spinResult.finishedAt : 0);
  return Math.max(metaLastActivityAt, spinFinishedAt, toPositiveNumber(latestPresenceAt));
}

function upsertMetaPatch(updates, roomPathId, patch, counters) {
  const keys = Object.keys(patch);
  for (const key of keys) {
    updates[`${ROOMS_PATH}/${roomPathId}/meta/${key}`] = patch[key];
    counters.updatedPaths += 1;
  }
}

function toBoundedString(value, maxLength) {
  const text = String(value == null ? "" : value)
      .replace(/\u0000/g, "")
      .trim();
  if (!text) {
    return "";
  }
  if (text.length <= maxLength) {
    return text;
  }
  return text.slice(0, maxLength);
}

function toBoundedText(value, maxLength) {
  const text = String(value == null ? "" : value).replace(/\u0000/g, "");
  if (!text.trim()) {
    return "";
  }
  if (text.length <= maxLength) {
    return text;
  }
  return text.slice(0, maxLength);
}

function sanitizeCounterKey(value, fallback) {
  const normalized = String(value == null ? "" : value)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
  if (!normalized) {
    return fallback || "";
  }
  return normalized.slice(0, 64);
}

function sanitizeProvidedFingerprint(value) {
  const normalized = String(value == null ? "" : value)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._:-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  if (!normalized) {
    return "";
  }
  return normalized.slice(0, 128);
}

function isSensitiveTelemetryQueryParamName(paramName) {
  const normalized = String(paramName == null ? "" : paramName).trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return (
    normalized === ROOM_ACCESS_KEY_PARAM ||
    normalized === "accesskey" ||
    normalized === "access_key" ||
    normalized === "authkey" ||
    normalized === "token" ||
    normalized === "api_key" ||
    normalized === "apikey"
  );
}

function sanitizeTelemetryUrl(rawValue, options) {
  const text = String(rawValue == null ? "" : rawValue).trim();
  if (!text) {
    return "";
  }
  const opts = toPlainObject(options);
  const keepOrigin = opts.keepOrigin !== false;
  const keepSearch = opts.keepSearch !== false;
  const keepHash = Boolean(opts.keepHash);
  const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(text);

  try {
    const parsed = new URL(text, TELEMETRY_FALLBACK_BASE_URL);
    const keys = Array.from(parsed.searchParams.keys());
    for (const key of keys) {
      if (isSensitiveTelemetryQueryParamName(key)) {
        parsed.searchParams.delete(key);
      }
    }
    if (!keepSearch) {
      parsed.search = "";
    }
    if (!keepHash) {
      parsed.hash = "";
    }
    if (isAbsolute && keepOrigin) {
      return parsed.toString();
    }
    return `${parsed.pathname}${keepSearch ? parsed.search : ""}${keepHash ? parsed.hash : ""}`;
  } catch (error) {
    const noHash = keepHash ? text : text.split("#")[0];
    const parts = noHash.split("?");
    if (parts.length <= 1) {
      return noHash;
    }
    const pathPart = parts.shift() || "";
    if (!keepSearch) {
      return pathPart;
    }
    const queryText = parts.join("?");
    const rawParams = queryText.split("&");
    const sanitizedParams = [];
    for (const rawParam of rawParams) {
      if (!rawParam) {
        continue;
      }
      const separatorIndex = rawParam.indexOf("=");
      const rawKey = separatorIndex >= 0 ? rawParam.slice(0, separatorIndex) : rawParam;
      let decodedKey = rawKey;
      try {
        decodedKey = decodeURIComponent(rawKey.replace(/\+/g, "%20"));
      } catch (decodeError) {
        decodedKey = rawKey;
      }
      if (isSensitiveTelemetryQueryParamName(decodedKey)) {
        continue;
      }
      sanitizedParams.push(rawParam);
    }
    return sanitizedParams.length ? `${pathPart}?${sanitizedParams.join("&")}` : pathPart;
  }
}

function normalizeTelemetryRoute(rawValue) {
  return toBoundedString(
      sanitizeTelemetryUrl(rawValue, {
        keepOrigin: false,
        keepSearch: false,
        keepHash: false,
      }),
      300,
  );
}

function normalizeTelemetryPage(rawValue) {
  return toBoundedString(
      sanitizeTelemetryUrl(rawValue, {
        keepOrigin: true,
        keepSearch: true,
        keepHash: false,
      }),
      500,
  );
}

function normalizeTelemetryPageForFingerprint(rawValue) {
  return toBoundedString(
      sanitizeTelemetryUrl(rawValue, {
        keepOrigin: true,
        keepSearch: false,
        keepHash: false,
      }),
      500,
  );
}

function normalizeSeverity(value) {
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (normalized === "critical" || normalized === "fatal") {
    return "critical";
  }
  if (normalized === "warning" || normalized === "warn") {
    return "warning";
  }
  if (normalized === "info" || normalized === "notice" || normalized === "debug") {
    return "info";
  }
  return "error";
}

function normalizeStatus(value) {
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (
    normalized === "new" ||
    normalized === "investigating" ||
    normalized === "fixed" ||
    normalized === "ignored"
  ) {
    return normalized;
  }
  return "new";
}

function normalizeSource(value) {
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (
    normalized === "backend" ||
    normalized === "api" ||
    normalized === "server" ||
    normalized === "function"
  ) {
    return "backend";
  }
  if (
    normalized === "frontend" ||
    normalized === "browser" ||
    normalized === "client" ||
    normalized === "display" ||
    normalized === "admin"
  ) {
    return "frontend";
  }
  return "unknown";
}

function normalizeOccurredAt(value, nowMs) {
  let candidateMs = 0;
  if (typeof value === "number") {
    candidateMs = value;
  } else if (typeof value === "string") {
    const numericValue = Number(value);
    if (Number.isFinite(numericValue)) {
      candidateMs = numericValue;
    } else {
      candidateMs = Date.parse(value);
    }
  } else if (value instanceof Date) {
    candidateMs = value.getTime();
  }
  if (!Number.isFinite(candidateMs) || candidateMs <= 0) {
    return nowMs;
  }
  if (candidateMs > 0 && candidateMs < 1e12) {
    candidateMs *= 1000;
  }
  const minMs = nowMs - (90 * DAY_MS);
  const maxMs = nowMs + (5 * 60 * 1000);
  if (candidateMs < minMs || candidateMs > maxMs) {
    return nowMs;
  }
  return Math.round(candidateMs);
}

function getRequestBody(req) {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    return req.body;
  }
  if (typeof req.body === "string") {
    try {
      const parsed = JSON.parse(req.body);
      return toPlainObject(parsed);
    } catch (error) {
      return {};
    }
  }
  return {};
}

function getPeriodInfo(timestampMs) {
  const date = new Date(timestampMs);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const dayKey = `${year}${month}${day}`;
  const hourKey = `${dayKey}${hour}`;
  const dayStartAtMs = Date.UTC(year, date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0);
  const hourStartAtMs = Date.UTC(year, date.getUTCMonth(), date.getUTCDate(), date.getUTCHours(), 0, 0, 0);
  return {
    dayKey,
    hourKey,
    dayStartAtMs,
    hourStartAtMs,
  };
}

function sanitizeTags(value) {
  if (!Array.isArray(value) || !value.length) {
    return [];
  }
  const output = [];
  const seen = new Set();
  for (const entry of value) {
    if (output.length >= ERROR_MAX_TAGS) {
      break;
    }
    const normalized = sanitizeCounterKey(entry, "");
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    output.push(normalized);
  }
  return output;
}

function sanitizeContext(value) {
  const source = toPlainObject(value);
  const output = {};
  for (const key of Object.keys(source).slice(0, ERROR_MAX_CONTEXT_ENTRIES)) {
    const normalizedKey = sanitizeCounterKey(key, "");
    if (!normalizedKey) {
      continue;
    }
    const rawValue = source[key];
    if (rawValue == null) {
      continue;
    }
    if (typeof rawValue === "boolean") {
      output[normalizedKey] = rawValue;
      continue;
    }
    if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
      output[normalizedKey] = rawValue;
      continue;
    }
    if (typeof rawValue === "string") {
      const normalizedValue = toBoundedString(rawValue, 300);
      if (normalizedValue) {
        output[normalizedKey] = normalizedValue;
      }
    }
  }
  return output;
}

function getIpHash(req) {
  const forwarded = String(req.get("x-forwarded-for") || "").split(",")[0].trim();
  const fallback = String(req.ip || "").trim();
  const ipAddress = forwarded || fallback;
  if (!ipAddress) {
    return "";
  }
  return crypto.createHash("sha256").update(ipAddress).digest("hex").slice(0, 24);
}

function createErrorFingerprint(payload, providedFingerprint) {
  const sanitizedProvidedFingerprint = sanitizeProvidedFingerprint(providedFingerprint);
  if (sanitizedProvidedFingerprint) {
    return sanitizedProvidedFingerprint;
  }
  const normalizedRoute = normalizeTelemetryRoute(payload.route);
  const normalizedPage = normalizeTelemetryPageForFingerprint(payload.page);
  const stackHead = payload.stack
    ? payload.stack.split("\n").slice(0, 3).join("|")
    : "";
  const fingerprintSeed = [
    payload.source,
    payload.errorName,
    payload.message,
    stackHead,
    normalizedRoute,
    normalizedPage,
    payload.release,
    payload.platform,
  ].join("|").toLowerCase();
  return crypto.createHash("sha256").update(fingerprintSeed).digest("hex").slice(0, 40);
}

function normalizeErrorPayload(req) {
  const body = getRequestBody(req);
  const nowMs = Date.now();
  const errorName = toBoundedString(body.errorName || body.name, 120);
  const message = toBoundedString(body.message || body.error || body.reason, 1000);
  const stack = toBoundedText(body.stack, 12000);

  if (!errorName && !message && !stack) {
    throw new Error("Payload harus menyertakan minimal message/name/stack.");
  }

  const source = normalizeSource(body.source);
  const severity = normalizeSeverity(body.severity);
  const status = normalizeStatus(body.status);
  const occurredAtMs = normalizeOccurredAt(body.occurredAt || body.timestamp, nowMs);
  const receivedAtMs = nowMs;
  const userAgent = toBoundedString(body.userAgent || req.get("user-agent"), 500);
  const route = normalizeTelemetryRoute(body.route);
  const page = normalizeTelemetryPage(body.page || body.url || body.pathname);
  const release = toBoundedString(body.release || body.appVersion || body.version, 120);
  const platform = toBoundedString(body.platform, 120);
  const sessionId = toBoundedString(body.sessionId, 128);
  const roomId = toBoundedString(body.roomId, 128);
  const roomPathId = toBoundedString(body.roomPathId, 160);
  const eventId = toBoundedString(body.eventId, 128);
  const userId = toBoundedString(body.userId, 128);
  const anonymousId = toBoundedString(body.anonymousId, 128);
  const requestTraceId = toBoundedString(req.get("x-cloud-trace-context"), 200).split("/")[0];
  const tags = sanitizeTags(body.tags);
  const context = sanitizeContext(body.context || body.metadata);
  const releaseKey = sanitizeCounterKey(release, "");
  const platformKey = sanitizeCounterKey(platform, "");
  const periodInfo = getPeriodInfo(occurredAtMs);
  const payload = {
    errorName,
    message,
    stack,
    source,
    severity,
    status,
    occurredAtMs,
    receivedAtMs,
    userAgent,
    route,
    page,
    release,
    platform,
    releaseKey,
    platformKey,
    sessionId,
    roomId,
    roomPathId,
    eventId,
    userId,
    anonymousId,
    requestTraceId,
    ipHash: getIpHash(req),
    tags,
    context,
    dayKey: periodInfo.dayKey,
    hourKey: periodInfo.hourKey,
    dayStartAtMs: periodInfo.dayStartAtMs,
    hourStartAtMs: periodInfo.hourStartAtMs,
  };
  payload.fingerprint = createErrorFingerprint(payload, body.fingerprint);
  return payload;
}

function addMapIncrement(target, mapField, key, amount) {
  if (!key || !amount) {
    return;
  }
  if (!target[mapField]) {
    target[mapField] = {};
  }
  target[mapField][key] = admin.firestore.FieldValue.increment(amount);
}

function buildMetricPatch(options) {
  const patch = {
    metricType: options.metricType,
    periodKey: options.periodKey,
    periodStartAt: admin.firestore.Timestamp.fromMillis(options.periodStartAtMs),
    periodEndAt: admin.firestore.Timestamp.fromMillis(options.periodEndAtMs),
    updatedAt: options.updatedAt,
    totalReports: admin.firestore.FieldValue.increment(1),
  };
  if (options.isNewGroup) {
    patch.newFingerprints = admin.firestore.FieldValue.increment(1);
  }
  addMapIncrement(patch, "severityCounts", options.severity, 1);
  addMapIncrement(patch, "sourceCounts", options.source, 1);
  addMapIncrement(patch, "statusCounts", options.status, 1);
  addMapIncrement(patch, "releaseCounts", options.releaseKey, 1);
  addMapIncrement(patch, "platformCounts", options.platformKey, 1);
  return patch;
}

function buildSummaryPatch(payload, isNewGroup, receivedAt) {
  const patch = {
    metricType: "summary",
    updatedAt: receivedAt,
    lastOccurredAt: admin.firestore.Timestamp.fromMillis(payload.occurredAtMs),
    lastSeverity: payload.severity,
    lastSource: payload.source,
    totalReports: admin.firestore.FieldValue.increment(1),
  };
  if (isNewGroup) {
    patch.totalFingerprints = admin.firestore.FieldValue.increment(1);
  }
  addMapIncrement(patch, "severityCounts", payload.severity, 1);
  addMapIncrement(patch, "sourceCounts", payload.source, 1);
  addMapIncrement(patch, "statusCounts", payload.status, 1);
  addMapIncrement(patch, "releaseCounts", payload.releaseKey, 1);
  addMapIncrement(patch, "platformCounts", payload.platformKey, 1);
  return patch;
}

function buildNewGroupDoc(payload, reportId, occurredAt, receivedAt) {
  const doc = {
    fingerprint: payload.fingerprint,
    title: payload.message || payload.errorName || "unknown_error",
    firstSeenAt: receivedAt,
    lastSeenAt: receivedAt,
    firstOccurredAt: occurredAt,
    lastOccurredAt: occurredAt,
    firstSeverity: payload.severity,
    lastSeverity: payload.severity,
    firstSource: payload.source,
    lastSource: payload.source,
    firstReportId: reportId,
    lastReportId: reportId,
    status: "new",
    totalReports: 1,
    sampleMessage: payload.message,
    sampleStack: payload.stack,
    sampleRoute: payload.route,
    samplePage: payload.page,
    updatedAt: receivedAt,
    createdAt: receivedAt,
    severityCounts: {[payload.severity]: 1},
    sourceCounts: {[payload.source]: 1},
    statusCounts: {[payload.status]: 1},
  };
  if (payload.releaseKey) {
    doc.releaseCounts = {[payload.releaseKey]: 1};
  }
  if (payload.platformKey) {
    doc.platformCounts = {[payload.platformKey]: 1};
  }
  return doc;
}

function buildExistingGroupPatch(payload, reportId, occurredAt, receivedAt) {
  const patch = {
    lastSeenAt: receivedAt,
    lastOccurredAt: occurredAt,
    lastSeverity: payload.severity,
    lastSource: payload.source,
    lastReportId: reportId,
    sampleMessage: payload.message,
    sampleStack: payload.stack,
    sampleRoute: payload.route,
    samplePage: payload.page,
    updatedAt: receivedAt,
    totalReports: admin.firestore.FieldValue.increment(1),
  };
  addMapIncrement(patch, "severityCounts", payload.severity, 1);
  addMapIncrement(patch, "sourceCounts", payload.source, 1);
  addMapIncrement(patch, "statusCounts", payload.status, 1);
  addMapIncrement(patch, "releaseCounts", payload.releaseKey, 1);
  addMapIncrement(patch, "platformCounts", payload.platformKey, 1);
  return patch;
}

function setErrorCorsHeaders(res) {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", ERROR_ENDPOINT_ALLOWED_METHODS);
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.set("Access-Control-Max-Age", "3600");
}

function parseBoundedInteger(value, defaultValue, minValue, maxValue) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return defaultValue;
  }
  return Math.min(maxValue, Math.max(minValue, Math.round(numericValue)));
}

function normalizeStatusFilter(value) {
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (!normalized) {
    return "";
  }
  if (normalized === "open") {
    return "open";
  }
  if (
    normalized === "new" ||
    normalized === "investigating" ||
    normalized === "fixed" ||
    normalized === "ignored"
  ) {
    return normalized;
  }
  return "";
}

function normalizeSeverityFilter(value) {
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (!normalized) {
    return "";
  }
  if (
    normalized === "critical" ||
    normalized === "error" ||
    normalized === "warning" ||
    normalized === "warn" ||
    normalized === "info"
  ) {
    return normalizeSeverity(normalized);
  }
  return "";
}

function normalizeSourceFilter(value) {
  const normalized = String(value == null ? "" : value).trim().toLowerCase();
  if (!normalized) {
    return "";
  }
  if (normalized === "frontend" || normalized === "backend" || normalized === "unknown") {
    return normalized;
  }
  return "";
}

function getConfiguredSuperAdminKeys() {
  const rawValue = String(
      process.env.SUPER_ADMIN_ACCESS_KEYS || process.env.SUPER_ADMIN_ACCESS_KEY || "",
  ).trim();
  if (!rawValue) {
    return [];
  }
  return rawValue
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .slice(0, 10);
}

function getConfiguredSuperAdminAllowedEmails() {
  const rawValue = String(
      process.env.SUPER_ADMIN_ALLOWED_EMAILS || SUPER_ADMIN_DEFAULT_ALLOWED_EMAILS,
  ).trim();
  if (!rawValue) {
    return [];
  }
  return rawValue
      .split(",")
      .map((entry) => String(entry || "").trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 20);
}

function getConfiguredSuperAdminPin() {
  return toBoundedString(process.env.SUPER_ADMIN_PIN || "", SUPER_ADMIN_PIN_DIGITS);
}

function getSuperAdminSessionDurationMs() {
  const configuredMinutes = parseBoundedInteger(
      process.env.SUPER_ADMIN_SESSION_DURATION_MINUTES,
      Math.round(SUPER_ADMIN_DEFAULT_SESSION_DURATION_MS / (60 * 1000)),
      15,
      24 * 60,
  );
  return configuredMinutes * 60 * 1000;
}

function isValidFourDigitPin(value) {
  return /^[0-9]{4}$/.test(String(value || "").trim());
}

function hashToHex(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function getSuperAdminSessionTokenFromRequest(req) {
  return toBoundedString(
      req.get("x-super-admin-session") || (req.query ? req.query.sessionToken : ""),
      400,
  );
}

function parseSuperAdminSessionToken(token) {
  const text = String(token || "").trim();
  const parts = text.split(".");
  if (parts.length !== 3 || parts[0] !== "sa") {
    return null;
  }
  const sessionId = String(parts[1] || "").trim();
  const secret = String(parts[2] || "").trim();
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(sessionId) || !/^[a-f0-9]{32,80}$/i.test(secret)) {
    return null;
  }
  return {
    sessionId,
    secret: secret.toLowerCase(),
  };
}

function getSuperAdminAttemptKey(email, ipHash) {
  return hashToHex(`${String(email || "").trim().toLowerCase()}|${String(ipHash || "")}`).slice(0, 40);
}

async function assertPinAttemptAllowed(email, ipHash) {
  const nowMs = Date.now();
  const attemptKey = getSuperAdminAttemptKey(email, ipHash);
  const attemptRef = admin.database().ref(`${SUPER_ADMIN_AUTH_ATTEMPTS_PATH}/${attemptKey}`);
  const snapshot = await attemptRef.once("value");
  const value = snapshot.val();
  const lockedUntilMs = value && typeof value === "object" ? toPositiveNumber(value.lockedUntilMs) : 0;
  if (lockedUntilMs > nowMs) {
    return {
      allowed: false,
      retryAfterMs: Math.max(1, lockedUntilMs - nowMs),
      attemptKey,
    };
  }
  return {
    allowed: true,
    retryAfterMs: 0,
    attemptKey,
  };
}

async function recordPinFailure(email, ipHash) {
  const nowMs = Date.now();
  const attemptKey = getSuperAdminAttemptKey(email, ipHash);
  const attemptRef = admin.database().ref(`${SUPER_ADMIN_AUTH_ATTEMPTS_PATH}/${attemptKey}`);
  await attemptRef.transaction((currentValue) => {
    const nextValue = currentValue && typeof currentValue === "object" ? currentValue : {};
    const windowStartedAtMs = toPositiveNumber(nextValue.windowStartedAtMs);
    if (!windowStartedAtMs || nowMs - windowStartedAtMs > SUPER_ADMIN_PIN_LOCK_WINDOW_MS) {
      nextValue.windowStartedAtMs = nowMs;
      nextValue.failureCount = 0;
      nextValue.lockedUntilMs = 0;
    }
    nextValue.failureCount = toPositiveNumber(nextValue.failureCount) + 1;
    nextValue.lastFailedAtMs = nowMs;
    if (nextValue.failureCount >= SUPER_ADMIN_MAX_PIN_ATTEMPTS) {
      nextValue.lockedUntilMs = nowMs + SUPER_ADMIN_PIN_LOCK_WINDOW_MS;
    }
    return nextValue;
  });
  const latestSnapshot = await attemptRef.once("value");
  const latestValue = latestSnapshot.val();
  const failureCount = latestValue && typeof latestValue === "object" ?
    toPositiveNumber(latestValue.failureCount) : 0;
  const lockedUntilMs = latestValue && typeof latestValue === "object" ?
    toPositiveNumber(latestValue.lockedUntilMs) : 0;
  return {
    failureCount,
    lockedUntilMs,
  };
}

async function clearPinFailures(email, ipHash) {
  const attemptKey = getSuperAdminAttemptKey(email, ipHash);
  await admin.database().ref(`${SUPER_ADMIN_AUTH_ATTEMPTS_PATH}/${attemptKey}`).remove();
}

async function verifySuperAdminSessionToken(req) {
  const rawToken = getSuperAdminSessionTokenFromRequest(req);
  const parsedToken = parseSuperAdminSessionToken(rawToken);
  if (!parsedToken) {
    return null;
  }
  const sessionRef = admin.database().ref(`${SUPER_ADMIN_SESSIONS_PATH}/${parsedToken.sessionId}`);
  const snapshot = await sessionRef.once("value");
  if (!snapshot.exists()) {
    return null;
  }
  const sessionValue = snapshot.val();
  const nowMs = Date.now();
  const expectedTokenHash = String(
      sessionValue && typeof sessionValue === "object" ? sessionValue.tokenHash || "" : "",
  ).trim().toLowerCase();
  const providedTokenHash = hashToHex(parsedToken.secret).toLowerCase();
  if (!expectedTokenHash || !safeSecretEquals(expectedTokenHash, providedTokenHash)) {
    return null;
  }
  const revokedAtMs = sessionValue && typeof sessionValue === "object" ?
    toPositiveNumber(sessionValue.revokedAtMs) : 0;
  if (revokedAtMs > 0) {
    return null;
  }
  const expiresAtMs = sessionValue && typeof sessionValue === "object" ?
    toPositiveNumber(sessionValue.expiresAtMs) : 0;
  if (!expiresAtMs || nowMs >= expiresAtMs) {
    return null;
  }
  const lastUsedAtMs = sessionValue && typeof sessionValue === "object" ?
    toPositiveNumber(sessionValue.lastUsedAtMs) : 0;
  if (!lastUsedAtMs || nowMs - lastUsedAtMs >= 2 * 60 * 1000) {
    await sessionRef.child("lastUsedAtMs").set(nowMs);
  }
  return {
    method: "session_token",
    sessionId: parsedToken.sessionId,
    uid: toBoundedString(sessionValue.uid, 128),
    email: toBoundedString(sessionValue.email, 220).toLowerCase(),
  };
}

function safeSecretEquals(expectedValue, candidateValue) {
  const expected = String(expectedValue || "");
  const candidate = String(candidateValue || "");
  if (!expected || !candidate) {
    return false;
  }
  const expectedBuffer = Buffer.from(expected);
  const candidateBuffer = Buffer.from(candidate);
  if (expectedBuffer.length !== candidateBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuffer, candidateBuffer);
}

async function authenticateSuperAdminRequest(req) {
  const providedKey = toBoundedString(
      req.get("x-super-admin-key") || (req.query ? req.query.accessKey : ""),
      256,
  );
  const configuredKeys = getConfiguredSuperAdminKeys();
  if (providedKey && configuredKeys.length) {
    for (const configuredKey of configuredKeys) {
      if (safeSecretEquals(configuredKey, providedKey)) {
        return {
          method: "access_key",
        };
      }
    }
  }

  const sessionAuthContext = await verifySuperAdminSessionToken(req);
  if (sessionAuthContext) {
    return sessionAuthContext;
  }

  const authHeader = toBoundedString(req.get("authorization"), 800);
  if (authHeader && /^bearer\s+/i.test(authHeader)) {
    const idToken = authHeader.replace(/^bearer\s+/i, "").trim();
    if (idToken) {
      try {
        const decodedToken = await admin.auth().verifyIdToken(idToken);
        const email = toBoundedString(decodedToken.email, 220).toLowerCase();
        const emailAllowlist = getConfiguredSuperAdminAllowedEmails();
        const roles = Array.isArray(decodedToken.roles)
          ? decodedToken.roles.map((value) => String(value || "").trim().toLowerCase())
          : [];
        const isSuperAdmin = (
          decodedToken.superAdmin === true ||
          decodedToken.super_admin === true ||
          decodedToken.isSuperAdmin === true ||
          roles.includes("super_admin") ||
          roles.includes("superadmin") ||
          (email && emailAllowlist.includes(email))
        );
        if (isSuperAdmin) {
          return {
            method: "id_token",
            uid: toBoundedString(decodedToken.uid, 128),
            email,
          };
        }
      } catch (error) {
        logger.warn("super admin token validation failed", {
          structuredData: true,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
  return null;
}

function setSuperAdminCorsHeaders(res) {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.set(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Super-Admin-Key, X-Super-Admin-Session",
  );
  res.set("Access-Control-Max-Age", "3600");
}

function timestampToMillis(value) {
  if (value && typeof value.toMillis === "function") {
    return toPositiveNumber(value.toMillis());
  }
  if (value instanceof Date) {
    return toPositiveNumber(value.getTime());
  }
  return toPositiveNumber(value);
}

function timestampToIso(value) {
  const timestampMs = timestampToMillis(value);
  if (!timestampMs) {
    return "";
  }
  try {
    return new Date(timestampMs).toISOString();
  } catch (error) {
    return "";
  }
}

function sanitizeCountsMap(value, maxEntries) {
  const source = toPlainObject(value);
  const entries = [];
  for (const [key, rawCount] of Object.entries(source)) {
    const normalizedKey = sanitizeCounterKey(key, "");
    const count = toPositiveNumber(rawCount);
    if (!normalizedKey || !count) {
      continue;
    }
    entries.push([normalizedKey, count]);
  }
  entries.sort((a, b) => b[1] - a[1]);
  const output = {};
  for (const [key, count] of entries.slice(0, Math.max(1, maxEntries || 12))) {
    output[key] = count;
  }
  return output;
}

function createHourlySlots(nowMs, totalHours) {
  const slots = [];
  const roundedNowMs = Math.floor(nowMs / (60 * 60 * 1000)) * 60 * 60 * 1000;
  for (let offset = totalHours - 1; offset >= 0; offset -= 1) {
    const startAtMs = roundedNowMs - (offset * 60 * 60 * 1000);
    const periodInfo = getPeriodInfo(startAtMs);
    slots.push({
      periodKey: periodInfo.hourKey,
      startAtMs,
      endAtMs: startAtMs + (60 * 60 * 1000),
      docId: `hourly_${periodInfo.hourKey}`,
    });
  }
  return slots;
}

function createDailySlots(nowMs, totalDays) {
  const slots = [];
  const nowDate = new Date(nowMs);
  const todayStartMs = Date.UTC(
      nowDate.getUTCFullYear(),
      nowDate.getUTCMonth(),
      nowDate.getUTCDate(),
      0,
      0,
      0,
      0,
  );
  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    const startAtMs = todayStartMs - (offset * DAY_MS);
    const periodInfo = getPeriodInfo(startAtMs);
    slots.push({
      periodKey: periodInfo.dayKey,
      startAtMs,
      endAtMs: startAtMs + DAY_MS,
      docId: `daily_${periodInfo.dayKey}`,
    });
  }
  return slots;
}

function serializeMetricSnapshot(snapshot, fallbackSlot) {
  const data = snapshot && snapshot.exists ? toPlainObject(snapshot.data()) : {};
  const periodStartAtMs = (
    timestampToMillis(data.periodStartAt) ||
    toPositiveNumber(data.periodStartAtMs) ||
    fallbackSlot.startAtMs
  );
  const periodEndAtMs = (
    timestampToMillis(data.periodEndAt) ||
    toPositiveNumber(data.periodEndAtMs) ||
    fallbackSlot.endAtMs
  );
  return {
    metricType: toBoundedString(data.metricType || "", 24) || (
      fallbackSlot.docId.indexOf("hourly_") === 0 ? "hourly" : "daily"
    ),
    periodKey: toBoundedString(data.periodKey || fallbackSlot.periodKey, 24),
    periodStartAt: timestampToIso(periodStartAtMs),
    periodStartAtMs,
    periodEndAt: timestampToIso(periodEndAtMs),
    periodEndAtMs,
    totalReports: toPositiveNumber(data.totalReports),
    newFingerprints: toPositiveNumber(data.newFingerprints),
    severityCounts: sanitizeCountsMap(data.severityCounts, 8),
    sourceCounts: sanitizeCountsMap(data.sourceCounts, 8),
    statusCounts: sanitizeCountsMap(data.statusCounts, 8),
    releaseCounts: sanitizeCountsMap(data.releaseCounts, 8),
    platformCounts: sanitizeCountsMap(data.platformCounts, 8),
  };
}

function serializeErrorGroupDocument(docId, data) {
  const lastSeenAtMs = timestampToMillis(data.lastSeenAt) || toPositiveNumber(data.lastSeenAtMs);
  const firstSeenAtMs = timestampToMillis(data.firstSeenAt) || toPositiveNumber(data.firstSeenAtMs);
  const firstOccurredAtMs = (
    timestampToMillis(data.firstOccurredAt) ||
    toPositiveNumber(data.firstOccurredAtMs)
  );
  const lastOccurredAtMs = (
    timestampToMillis(data.lastOccurredAt) ||
    toPositiveNumber(data.lastOccurredAtMs)
  );
  return {
    fingerprint: toBoundedString(docId, 128),
    title: toBoundedString(data.title || data.sampleMessage || data.sampleRoute || "", 220),
    status: normalizeStatus(data.status || data.workflowStatus),
    totalReports: toPositiveNumber(data.totalReports),
    firstSeenAt: timestampToIso(firstSeenAtMs),
    firstSeenAtMs,
    lastSeenAt: timestampToIso(lastSeenAtMs),
    lastSeenAtMs,
    firstOccurredAt: timestampToIso(firstOccurredAtMs),
    firstOccurredAtMs,
    lastOccurredAt: timestampToIso(lastOccurredAtMs),
    lastOccurredAtMs,
    firstSeverity: normalizeSeverity(data.firstSeverity),
    lastSeverity: normalizeSeverity(data.lastSeverity),
    firstSource: normalizeSource(data.firstSource),
    lastSource: normalizeSource(data.lastSource),
    sampleMessage: toBoundedString(data.sampleMessage, 1000),
    sampleRoute: toBoundedString(data.sampleRoute, 300),
    samplePage: toBoundedString(data.samplePage, 500),
    releaseCounts: sanitizeCountsMap(data.releaseCounts, 6),
    platformCounts: sanitizeCountsMap(data.platformCounts, 6),
    severityCounts: sanitizeCountsMap(data.severityCounts, 6),
    sourceCounts: sanitizeCountsMap(data.sourceCounts, 6),
    statusCounts: sanitizeCountsMap(data.statusCounts, 6),
  };
}

function serializeErrorReportDocument(docSnapshot) {
  const data = toPlainObject(docSnapshot.data());
  const occurredAtMs = timestampToMillis(data.occurredAt) || toPositiveNumber(data.occurredAtMs);
  const receivedAtMs = timestampToMillis(data.receivedAt) || toPositiveNumber(data.receivedAtMs);
  return {
    id: docSnapshot.id,
    fingerprint: toBoundedString(data.fingerprint, 128),
    errorName: toBoundedString(data.errorName, 120),
    message: toBoundedString(data.message, 1000),
    stack: toBoundedText(data.stack, 5000),
    source: normalizeSource(data.source),
    severity: normalizeSeverity(data.severity),
    status: normalizeStatus(data.status),
    route: toBoundedString(data.route, 300),
    page: toBoundedString(data.page, 500),
    release: toBoundedString(data.release, 120),
    platform: toBoundedString(data.platform, 120),
    roomId: toBoundedString(data.roomId, 128),
    roomPathId: toBoundedString(data.roomPathId, 160),
    sessionId: toBoundedString(data.sessionId, 128),
    eventId: toBoundedString(data.eventId, 128),
    userId: toBoundedString(data.userId, 128),
    anonymousId: toBoundedString(data.anonymousId, 128),
    requestTraceId: toBoundedString(data.requestTraceId, 200),
    userAgent: toBoundedString(data.userAgent, 500),
    tags: sanitizeTags(data.tags),
    context: sanitizeContext(data.context),
    occurredAt: timestampToIso(occurredAtMs),
    occurredAtMs,
    receivedAt: timestampToIso(receivedAtMs),
    receivedAtMs,
  };
}

function matchesGroupFilters(docId, data, filters) {
  if (filters.status) {
    const statusValue = normalizeStatus(data.status);
    if (filters.status === "open") {
      if (statusValue !== "new" && statusValue !== "investigating") {
        return false;
      }
    } else if (statusValue !== filters.status) {
      return false;
    }
  }
  if (filters.severity) {
    const severityCounts = toPlainObject(data.severityCounts);
    const hasSeverityCount = toPositiveNumber(severityCounts[filters.severity]) > 0;
    const lastSeverity = normalizeSeverity(data.lastSeverity);
    if (!hasSeverityCount && lastSeverity !== filters.severity) {
      return false;
    }
  }
  if (filters.source) {
    const sourceCounts = toPlainObject(data.sourceCounts);
    const hasSourceCount = toPositiveNumber(sourceCounts[filters.source]) > 0;
    const lastSource = normalizeSource(data.lastSource);
    if (!hasSourceCount && lastSource !== filters.source) {
      return false;
    }
  }
  if (filters.minLastSeenAtMs > 0) {
    const lastSeenAtMs = timestampToMillis(data.lastSeenAt) || toPositiveNumber(data.lastSeenAtMs);
    if (!lastSeenAtMs || lastSeenAtMs < filters.minLastSeenAtMs) {
      return false;
    }
  }
  if (filters.search) {
    const haystack = [
      docId,
      data.title,
      data.sampleMessage,
      data.sampleRoute,
      data.samplePage,
      data.lastSeverity,
      data.lastSource,
    ].map((value) => String(value || "").toLowerCase()).join(" ");
    if (haystack.indexOf(filters.search) < 0) {
      return false;
    }
  }
  return true;
}

function isFirestoreUnavailableError(error) {
  const message = String(error && error.message ? error.message : "").toLowerCase();
  const code = Number(error && error.code);
  return (
    code === 5 ||
    code === 7 ||
    message.indexOf("cloud firestore api has not been used") >= 0 ||
    message.indexOf("firestore.googleapis.com") >= 0 ||
    message.indexOf("permission_denied: cloud firestore api") >= 0 ||
    message.indexOf("not_found") >= 0 ||
    message.indexOf("database (default)") >= 0
  );
}

function incrementMutableCounterMap(target, mapField, key, amount) {
  if (!target || typeof target !== "object" || !key || !amount) {
    return;
  }
  if (!target[mapField] || typeof target[mapField] !== "object" || Array.isArray(target[mapField])) {
    target[mapField] = {};
  }
  const currentValue = toPositiveNumber(target[mapField][key]);
  target[mapField][key] = currentValue + amount;
}

function createSnapshotLike(data) {
  const value = data && typeof data === "object" && !Array.isArray(data) ? data : null;
  return {
    exists: Boolean(value),
    data: () => {
      return value || {};
    },
  };
}

function createDocSnapshotLike(id, data) {
  const value = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  return {
    id,
    data: () => {
      return value;
    },
  };
}

async function updateRealtimeMetricRecord(metricRef, options) {
  await metricRef.transaction((currentValue) => {
    const nextValue = currentValue && typeof currentValue === "object" ? currentValue : {};
    nextValue.metricType = options.metricType;
    nextValue.periodKey = options.periodKey;
    nextValue.periodStartAtMs = options.periodStartAtMs;
    nextValue.periodEndAtMs = options.periodEndAtMs;
    nextValue.updatedAtMs = options.updatedAtMs;
    nextValue.totalReports = toPositiveNumber(nextValue.totalReports) + 1;
    if (options.isNewGroup) {
      nextValue.newFingerprints = toPositiveNumber(nextValue.newFingerprints) + 1;
    }
    incrementMutableCounterMap(nextValue, "severityCounts", options.severity, 1);
    incrementMutableCounterMap(nextValue, "sourceCounts", options.source, 1);
    incrementMutableCounterMap(nextValue, "statusCounts", options.status, 1);
    incrementMutableCounterMap(nextValue, "releaseCounts", options.releaseKey, 1);
    incrementMutableCounterMap(nextValue, "platformCounts", options.platformKey, 1);
    return nextValue;
  });
}

async function updateRealtimeSummaryRecord(summaryRef, payload, isNewGroup) {
  await summaryRef.transaction((currentValue) => {
    const nextValue = currentValue && typeof currentValue === "object" ? currentValue : {};
    nextValue.metricType = "summary";
    nextValue.updatedAtMs = payload.receivedAtMs;
    nextValue.lastOccurredAtMs = payload.occurredAtMs;
    nextValue.lastSeverity = payload.severity;
    nextValue.lastSource = payload.source;
    nextValue.totalReports = toPositiveNumber(nextValue.totalReports) + 1;
    if (isNewGroup) {
      nextValue.totalFingerprints = toPositiveNumber(nextValue.totalFingerprints) + 1;
    }
    incrementMutableCounterMap(nextValue, "severityCounts", payload.severity, 1);
    incrementMutableCounterMap(nextValue, "sourceCounts", payload.source, 1);
    incrementMutableCounterMap(nextValue, "statusCounts", payload.status, 1);
    incrementMutableCounterMap(nextValue, "releaseCounts", payload.releaseKey, 1);
    incrementMutableCounterMap(nextValue, "platformCounts", payload.platformKey, 1);
    return nextValue;
  });
}

async function persistErrorReportToRealtimeDb(payload) {
  const db = admin.database();
  const reportsRootRef = db.ref(`${ERROR_MONITORING_ROOT_PATH}/reports`);
  const reportId = reportsRootRef.push().key || `report_${payload.hourKey}_${Date.now()}`;
  const reportRef = reportsRootRef.child(reportId);
  const groupRef = db.ref(`${ERROR_MONITORING_ROOT_PATH}/groups/${payload.fingerprint}`);
  const hourlyMetricRef = db.ref(`${ERROR_MONITORING_ROOT_PATH}/metrics/hourly/${payload.hourKey}`);
  const dailyMetricRef = db.ref(`${ERROR_MONITORING_ROOT_PATH}/metrics/daily/${payload.dayKey}`);
  const summaryRef = db.ref(`${ERROR_MONITORING_ROOT_PATH}/metrics/summary`);

  const reportDoc = {
    fingerprint: payload.fingerprint,
    errorName: payload.errorName,
    message: payload.message,
    stack: payload.stack,
    source: payload.source,
    severity: payload.severity,
    status: payload.status,
    route: payload.route,
    page: payload.page,
    release: payload.release,
    platform: payload.platform,
    sessionId: payload.sessionId,
    roomId: payload.roomId,
    roomPathId: payload.roomPathId,
    eventId: payload.eventId,
    userId: payload.userId,
    anonymousId: payload.anonymousId,
    requestTraceId: payload.requestTraceId,
    ipHash: payload.ipHash,
    userAgent: payload.userAgent,
    tags: payload.tags,
    context: payload.context,
    dayKey: payload.dayKey,
    hourKey: payload.hourKey,
    occurredAtMs: payload.occurredAtMs,
    receivedAtMs: payload.receivedAtMs,
    createdAtMs: payload.receivedAtMs,
  };
  await reportRef.set(reportDoc);

  const existingGroupSnapshot = await groupRef.once("value");
  const isNewGroup = !existingGroupSnapshot.exists();
  await groupRef.transaction((currentValue) => {
    if (!currentValue || typeof currentValue !== "object") {
      const initialGroup = {
        fingerprint: payload.fingerprint,
        title: payload.message || payload.errorName || "unknown_error",
        firstSeenAtMs: payload.receivedAtMs,
        lastSeenAtMs: payload.receivedAtMs,
        firstOccurredAtMs: payload.occurredAtMs,
        lastOccurredAtMs: payload.occurredAtMs,
        firstSeverity: payload.severity,
        lastSeverity: payload.severity,
        firstSource: payload.source,
        lastSource: payload.source,
        firstReportId: reportId,
        lastReportId: reportId,
        status: "new",
        totalReports: 1,
        sampleMessage: payload.message,
        sampleStack: payload.stack,
        sampleRoute: payload.route,
        samplePage: payload.page,
        updatedAtMs: payload.receivedAtMs,
        createdAtMs: payload.receivedAtMs,
        severityCounts: {},
        sourceCounts: {},
        statusCounts: {},
        releaseCounts: {},
        platformCounts: {},
      };
      incrementMutableCounterMap(initialGroup, "severityCounts", payload.severity, 1);
      incrementMutableCounterMap(initialGroup, "sourceCounts", payload.source, 1);
      incrementMutableCounterMap(initialGroup, "statusCounts", payload.status, 1);
      incrementMutableCounterMap(initialGroup, "releaseCounts", payload.releaseKey, 1);
      incrementMutableCounterMap(initialGroup, "platformCounts", payload.platformKey, 1);
      return initialGroup;
    }

    const nextValue = currentValue;
    nextValue.lastSeenAtMs = payload.receivedAtMs;
    nextValue.lastOccurredAtMs = payload.occurredAtMs;
    nextValue.lastSeverity = payload.severity;
    nextValue.lastSource = payload.source;
    nextValue.lastReportId = reportId;
    nextValue.sampleMessage = payload.message;
    nextValue.sampleStack = payload.stack;
    nextValue.sampleRoute = payload.route;
    nextValue.samplePage = payload.page;
    nextValue.updatedAtMs = payload.receivedAtMs;
    nextValue.totalReports = toPositiveNumber(nextValue.totalReports) + 1;
    incrementMutableCounterMap(nextValue, "severityCounts", payload.severity, 1);
    incrementMutableCounterMap(nextValue, "sourceCounts", payload.source, 1);
    incrementMutableCounterMap(nextValue, "statusCounts", payload.status, 1);
    incrementMutableCounterMap(nextValue, "releaseCounts", payload.releaseKey, 1);
    incrementMutableCounterMap(nextValue, "platformCounts", payload.platformKey, 1);
    return nextValue;
  });

  await Promise.all([
    updateRealtimeMetricRecord(hourlyMetricRef, {
      metricType: "hourly",
      periodKey: payload.hourKey,
      periodStartAtMs: payload.hourStartAtMs,
      periodEndAtMs: payload.hourStartAtMs + (60 * 60 * 1000),
      updatedAtMs: payload.receivedAtMs,
      isNewGroup,
      severity: payload.severity,
      source: payload.source,
      status: payload.status,
      releaseKey: payload.releaseKey,
      platformKey: payload.platformKey,
    }),
    updateRealtimeMetricRecord(dailyMetricRef, {
      metricType: "daily",
      periodKey: payload.dayKey,
      periodStartAtMs: payload.dayStartAtMs,
      periodEndAtMs: payload.dayStartAtMs + DAY_MS,
      updatedAtMs: payload.receivedAtMs,
      isNewGroup,
      severity: payload.severity,
      source: payload.source,
      status: payload.status,
      releaseKey: payload.releaseKey,
      platformKey: payload.platformKey,
    }),
    updateRealtimeSummaryRecord(summaryRef, payload, isNewGroup),
  ]);

  return {
    reportId,
    fingerprint: payload.fingerprint,
    isNewGroup,
    storageEngine: "realtime-database",
  };
}

async function loadErrorOverviewFromRealtimeDb(hours) {
  const db = admin.database();
  const nowMs = Date.now();
  const hourlySlots = createHourlySlots(nowMs, hours);
  const totalDays = Math.min(14, Math.max(3, Math.ceil(hours / 24)));
  const dailySlots = createDailySlots(nowMs, totalDays);

  const summaryRef = db.ref(`${ERROR_MONITORING_ROOT_PATH}/metrics/summary`);
  const groupsRef = db
      .ref(`${ERROR_MONITORING_ROOT_PATH}/groups`)
      .orderByChild("lastSeenAtMs")
      .limitToLast(200);
  const hourlyRefs = hourlySlots.map((slot) => {
    return db.ref(`${ERROR_MONITORING_ROOT_PATH}/metrics/hourly/${slot.periodKey}`);
  });
  const dailyRefs = dailySlots.map((slot) => {
    return db.ref(`${ERROR_MONITORING_ROOT_PATH}/metrics/daily/${slot.periodKey}`);
  });

  const [summarySnapshot, groupsSnapshot, hourlySnapshots, dailySnapshots] = await Promise.all([
    summaryRef.once("value"),
    groupsRef.once("value"),
    Promise.all(hourlyRefs.map((ref) => ref.once("value"))),
    Promise.all(dailyRefs.map((ref) => ref.once("value"))),
  ]);

  const summaryData = toPlainObject(summarySnapshot.val());
  const summaryLastOccurredAtMs = (
    timestampToMillis(summaryData.lastOccurredAt) ||
    toPositiveNumber(summaryData.lastOccurredAtMs)
  );
  const summary = {
    totalReports: toPositiveNumber(summaryData.totalReports),
    totalFingerprints: toPositiveNumber(summaryData.totalFingerprints),
    lastOccurredAt: timestampToIso(summaryLastOccurredAtMs),
    lastOccurredAtMs: summaryLastOccurredAtMs,
    lastSeverity: normalizeSeverity(summaryData.lastSeverity),
    lastSource: normalizeSource(summaryData.lastSource),
    severityCounts: sanitizeCountsMap(summaryData.severityCounts, 8),
    sourceCounts: sanitizeCountsMap(summaryData.sourceCounts, 8),
    statusCounts: sanitizeCountsMap(summaryData.statusCounts, 8),
    releaseCounts: sanitizeCountsMap(summaryData.releaseCounts, 8),
    platformCounts: sanitizeCountsMap(summaryData.platformCounts, 8),
  };

  const hourly = hourlySlots.map((slot, index) => {
    return serializeMetricSnapshot(createSnapshotLike(hourlySnapshots[index].val()), slot);
  });
  const daily = dailySlots.map((slot, index) => {
    return serializeMetricSnapshot(createSnapshotLike(dailySnapshots[index].val()), slot);
  });

  const groupEntries = [];
  groupsSnapshot.forEach((childSnapshot) => {
    groupEntries.push({
      id: childSnapshot.key,
      data: toPlainObject(childSnapshot.val()),
    });
  });
  groupEntries.sort((a, b) => {
    return toPositiveNumber(b.data.lastSeenAtMs) - toPositiveNumber(a.data.lastSeenAtMs);
  });
  const topGroups = groupEntries.slice(0, 10).map((entry) => {
    return serializeErrorGroupDocument(entry.id, entry.data);
  });

  return {
    summary,
    hourly,
    daily,
    topGroups,
  };
}

async function loadErrorGroupsFromRealtimeDb(filters) {
  const db = admin.database();
  const scanLimit = Math.min(Math.max(filters.limit * 8, 120), 500);
  const groupsSnapshot = await db
      .ref(`${ERROR_MONITORING_ROOT_PATH}/groups`)
      .orderByChild("lastSeenAtMs")
      .limitToLast(scanLimit)
      .once("value");

  const groupEntries = [];
  groupsSnapshot.forEach((childSnapshot) => {
    groupEntries.push({
      id: childSnapshot.key,
      data: toPlainObject(childSnapshot.val()),
    });
  });
  groupEntries.sort((a, b) => {
    return toPositiveNumber(b.data.lastSeenAtMs) - toPositiveNumber(a.data.lastSeenAtMs);
  });

  const groups = [];
  for (const entry of groupEntries) {
    if (!matchesGroupFilters(entry.id, entry.data, filters)) {
      continue;
    }
    groups.push(serializeErrorGroupDocument(entry.id, entry.data));
    if (groups.length >= filters.limit) {
      break;
    }
  }
  return groups;
}

async function loadReportsForFingerprintFromRealtimeDb(fingerprint, limit) {
  const normalizedFingerprint = sanitizeProvidedFingerprint(fingerprint);
  if (!normalizedFingerprint) {
    return {
      group: null,
      reports: [],
    };
  }

  const db = admin.database();
  const groupSnapshot = await db
      .ref(`${ERROR_MONITORING_ROOT_PATH}/groups/${normalizedFingerprint}`)
      .once("value");
  const group = groupSnapshot.exists()
    ? serializeErrorGroupDocument(normalizedFingerprint, toPlainObject(groupSnapshot.val()))
    : null;

  const scanLimit = Math.min(Math.max(limit * 10, 200), 1000);
  const reportsSnapshot = await db
      .ref(`${ERROR_MONITORING_ROOT_PATH}/reports`)
      .orderByChild("occurredAtMs")
      .limitToLast(scanLimit)
      .once("value");

  const reportEntries = [];
  reportsSnapshot.forEach((childSnapshot) => {
    const data = toPlainObject(childSnapshot.val());
    if (sanitizeProvidedFingerprint(data.fingerprint) !== normalizedFingerprint) {
      return;
    }
    reportEntries.push({
      id: childSnapshot.key,
      data,
    });
  });
  reportEntries.sort((a, b) => {
    return toPositiveNumber(b.data.occurredAtMs) - toPositiveNumber(a.data.occurredAtMs);
  });
  const reports = reportEntries.slice(0, limit).map((entry) => {
    return serializeErrorReportDocument(createDocSnapshotLike(entry.id, entry.data));
  });
  return {
    group,
    reports,
  };
}

async function updateErrorGroupStatusInRealtimeDb(updatePayload, authContext) {
  const db = admin.database();
  const groupRef = db.ref(`${ERROR_MONITORING_ROOT_PATH}/groups/${updatePayload.fingerprint}`);
  const groupSnapshot = await groupRef.once("value");
  if (!groupSnapshot.exists()) {
    return {
      found: false,
      updatedAtMs: 0,
    };
  }

  const nowMs = Date.now();
  const updatePatch = {
    status: updatePayload.status,
    statusUpdatedAtMs: nowMs,
    statusUpdatedBy: authContext.uid || authContext.method || "unknown",
    updatedAtMs: nowMs,
  };
  if (updatePayload.note) {
    updatePatch.statusNote = updatePayload.note;
  }
  await groupRef.update(updatePatch);
  return {
    found: true,
    updatedAtMs: nowMs,
  };
}

async function loadErrorOverviewData(hours) {
  try {
    const db = getFirestoreDb();
    const nowMs = Date.now();
    const hourlySlots = createHourlySlots(nowMs, hours);
    const totalDays = Math.min(14, Math.max(3, Math.ceil(hours / 24)));
    const dailySlots = createDailySlots(nowMs, totalDays);

    const summaryRef = db.collection(ERROR_METRICS_COLLECTION).doc("summary");
    const hourlyRefs = hourlySlots.map((slot) => db.collection(ERROR_METRICS_COLLECTION).doc(slot.docId));
    const dailyRefs = dailySlots.map((slot) => db.collection(ERROR_METRICS_COLLECTION).doc(slot.docId));
    const topGroupsRef = db.collection(ERROR_GROUPS_COLLECTION).orderBy("lastSeenAt", "desc").limit(10);

    const [summarySnapshot, topGroupsSnapshot, hourlySnapshots, dailySnapshots] = await Promise.all([
      summaryRef.get(),
      topGroupsRef.get(),
      hourlyRefs.length ? db.getAll(...hourlyRefs) : Promise.resolve([]),
      dailyRefs.length ? db.getAll(...dailyRefs) : Promise.resolve([]),
    ]);

    const summaryData = summarySnapshot.exists ? toPlainObject(summarySnapshot.data()) : {};
    const summaryLastOccurredAtMs = (
      timestampToMillis(summaryData.lastOccurredAt) ||
      toPositiveNumber(summaryData.lastOccurredAtMs)
    );
    const summary = {
      totalReports: toPositiveNumber(summaryData.totalReports),
      totalFingerprints: toPositiveNumber(summaryData.totalFingerprints),
      lastOccurredAt: timestampToIso(summaryLastOccurredAtMs),
      lastOccurredAtMs: summaryLastOccurredAtMs,
      lastSeverity: normalizeSeverity(summaryData.lastSeverity),
      lastSource: normalizeSource(summaryData.lastSource),
      severityCounts: sanitizeCountsMap(summaryData.severityCounts, 8),
      sourceCounts: sanitizeCountsMap(summaryData.sourceCounts, 8),
      statusCounts: sanitizeCountsMap(summaryData.statusCounts, 8),
      releaseCounts: sanitizeCountsMap(summaryData.releaseCounts, 8),
      platformCounts: sanitizeCountsMap(summaryData.platformCounts, 8),
    };

    const hourly = hourlySlots.map((slot, index) => {
      return serializeMetricSnapshot(hourlySnapshots[index], slot);
    });
    const daily = dailySlots.map((slot, index) => {
      return serializeMetricSnapshot(dailySnapshots[index], slot);
    });
    const topGroups = topGroupsSnapshot.docs.map((snapshot) => {
      return serializeErrorGroupDocument(snapshot.id, toPlainObject(snapshot.data()));
    });

    return {
      summary,
      hourly,
      daily,
      topGroups,
    };
  } catch (error) {
    if (!isFirestoreUnavailableError(error)) {
      throw error;
    }
    logger.warn("loadErrorOverviewData fallback to realtime db", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
    });
    return loadErrorOverviewFromRealtimeDb(hours);
  }
}

async function loadErrorGroupsData(filters) {
  try {
    const db = getFirestoreDb();
    const scanLimit = Math.min(Math.max(filters.limit * 8, 120), 500);
    const snapshot = await db
        .collection(ERROR_GROUPS_COLLECTION)
        .orderBy("lastSeenAt", "desc")
        .limit(scanLimit)
        .get();

    const groups = [];
    for (const docSnapshot of snapshot.docs) {
      const data = toPlainObject(docSnapshot.data());
      if (!matchesGroupFilters(docSnapshot.id, data, filters)) {
        continue;
      }
      groups.push(serializeErrorGroupDocument(docSnapshot.id, data));
      if (groups.length >= filters.limit) {
        break;
      }
    }
    return groups;
  } catch (error) {
    if (!isFirestoreUnavailableError(error)) {
      throw error;
    }
    logger.warn("loadErrorGroupsData fallback to realtime db", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
    });
    return loadErrorGroupsFromRealtimeDb(filters);
  }
}

async function loadReportsForFingerprint(fingerprint, limit) {
  const normalizedFingerprint = sanitizeProvidedFingerprint(fingerprint);
  if (!normalizedFingerprint) {
    return {
      group: null,
      reports: [],
    };
  }

  try {
    const db = getFirestoreDb();
    const groupRef = db.collection(ERROR_GROUPS_COLLECTION).doc(normalizedFingerprint);
    const groupSnapshot = await groupRef.get();
    const group = groupSnapshot.exists
      ? serializeErrorGroupDocument(groupSnapshot.id, toPlainObject(groupSnapshot.data()))
      : null;

    let reportSnapshots = [];
    try {
      const directQuerySnapshot = await db
          .collection(ERROR_REPORTS_COLLECTION)
          .where("fingerprint", "==", normalizedFingerprint)
          .orderBy("occurredAt", "desc")
          .limit(limit)
          .get();
      reportSnapshots = directQuerySnapshot.docs;
    } catch (error) {
      const errorMessage = String(error && error.message ? error.message : "").toLowerCase();
      const shouldFallback = (
        errorMessage.indexOf("index") >= 0 ||
        errorMessage.indexOf("failed-precondition") >= 0
      );
      if (!shouldFallback) {
        throw error;
      }
      const scanLimit = Math.min(Math.max(limit * 10, 200), 1000);
      const fallbackSnapshot = await db
          .collection(ERROR_REPORTS_COLLECTION)
          .orderBy("occurredAt", "desc")
          .limit(scanLimit)
          .get();
      reportSnapshots = fallbackSnapshot.docs.filter((snapshot) => {
        const data = toPlainObject(snapshot.data());
        return sanitizeProvidedFingerprint(data.fingerprint) === normalizedFingerprint;
      }).slice(0, limit);
    }

    const reports = reportSnapshots.map((snapshot) => serializeErrorReportDocument(snapshot));
    return {
      group,
      reports,
    };
  } catch (error) {
    if (!isFirestoreUnavailableError(error)) {
      throw error;
    }
    logger.warn("loadReportsForFingerprint fallback to realtime db", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
    });
    return loadReportsForFingerprintFromRealtimeDb(normalizedFingerprint, limit);
  }
}

function createEmptySuperAdminOperationsData(nowMs, hours) {
  const normalizedHours = Math.max(1, Math.round(toPositiveNumber(hours) || DEFAULT_OVERVIEW_HOURS));
  return {
    generatedAt: timestampToIso(nowMs),
    generatedAtMs: nowMs,
    rooms: {
      totalRooms: 0,
      activePresenceRooms: 0,
      warningRooms: 0,
      deleteDueRooms: 0,
      staleRooms: 0,
      recentlyActiveRooms: 0,
      connectedDisplayRooms: 0,
      connectedAdminRooms: 0,
      items: [],
    },
    sessions: {
      totalSessions: 0,
      activeSessions: 0,
      expiringSoonSessions: 0,
      expiredSessions: 0,
      uniqueEmails: 0,
      items: [],
    },
    users: {
      uniqueActiveUsers: 0,
      uniqueAdminUsers: 0,
      uniqueDisplayUsers: 0,
    },
    spins: {
      totalSpins: 0,
      recentWindowCount: 0,
      windowHours: normalizedHours,
      items: [],
    },
    feedback: {
      totalReports: 0,
      recentWindowCount: 0,
      windowHours: normalizedHours,
      items: [],
    },
  };
}

function serializeRoomOperationalEntry(roomPathId, room, nowMs) {
  const roomData = toPlainObject(room);
  const roomMeta = toPlainObject(roomData.meta);
  const roomAdminState = toPlainObject(roomData.adminState);
  const roomSpinResult = toPlainObject(roomData.spinResult);

  const latestPresenceAtMs = getLatestPresenceTimestamp(roomData);
  const adminPresenceAtMs = toPositiveNumber(roomData.adminPresence && roomData.adminPresence.lastSeen);
  const displayPresenceAtMs = toPositiveNumber(roomData.displayPresence && roomData.displayPresence.lastSeen);
  const activeAdminAtMs = toPositiveNumber(roomData.activeAdmin && roomData.activeAdmin.lastSeen);
  const activeRendererAtMs = toPositiveNumber(roomData.activeRenderer && roomData.activeRenderer.lastSeen);

  const hasActivePresence = (
    latestPresenceAtMs > 0 &&
    nowMs - latestPresenceAtMs <= ACTIVE_PRESENCE_STALE_MS
  );
  const displayPresenceActive = (
    displayPresenceAtMs > 0 &&
    nowMs - displayPresenceAtMs <= ACTIVE_PRESENCE_STALE_MS
  );
  const adminPresenceActive = (
    adminPresenceAtMs > 0 &&
    nowMs - adminPresenceAtMs <= ACTIVE_PRESENCE_STALE_MS
  );

  const lastActivityAtMs = getLastActivityTimestamp(roomData, latestPresenceAtMs);
  const lastActivityAgeMs = lastActivityAtMs > 0 ? Math.max(0, nowMs - lastActivityAtMs) : 0;
  const warningDays = Math.max(
      1,
      Math.round(toPositiveNumber(roomMeta.retentionWarningAfterDays) || DEFAULT_WARNING_DAYS),
  );
  const hardDeleteDays = Math.max(
      warningDays + 1,
      Math.round(toPositiveNumber(roomMeta.retentionHardDeleteAfterDays) || DEFAULT_DELETE_DAYS),
  );
  const warningThresholdMs = warningDays * DAY_MS;
  const hardDeleteThresholdMs = hardDeleteDays * DAY_MS;
  const cleanupStageRaw = toBoundedString(roomMeta.cleanupStage, 32).toLowerCase();

  let cleanupStage = "active";
  if (lastActivityAtMs > 0 && lastActivityAgeMs >= hardDeleteThresholdMs) {
    cleanupStage = "delete_due";
  } else if (lastActivityAtMs > 0 && lastActivityAgeMs >= warningThresholdMs) {
    cleanupStage = "warning";
  } else if (cleanupStageRaw === "warning") {
    cleanupStage = "warning";
  }

  const entriesCount = (
    Array.isArray(roomAdminState.entries) ? roomAdminState.entries.length : 0
  ) || Math.max(
      toPositiveNumber(roomData.displayPresence && roomData.displayPresence.entriesCount),
      toPositiveNumber(roomSpinResult.entriesCount),
  );
  const winnerHistoryCount = Array.isArray(roomAdminState.winnerHistory) ?
    roomAdminState.winnerHistory.length : 0;
  const spinFinishedAtMs = toPositiveNumber(roomSpinResult.finishedAt);

  return {
    roomPathId: toBoundedString(roomPathId, 160),
    roomId: toBoundedString(getRoomIdFromPath(roomPathId), 128),
    cleanupStage,
    cleanupStageRaw,
    hasActivePresence,
    displayPresenceActive,
    adminPresenceActive,
    lastActivityAt: timestampToIso(lastActivityAtMs),
    lastActivityAtMs,
    lastActivityAgeMs,
    latestPresenceAt: timestampToIso(latestPresenceAtMs),
    latestPresenceAtMs,
    adminPresenceAt: timestampToIso(adminPresenceAtMs),
    adminPresenceAtMs,
    displayPresenceAt: timestampToIso(displayPresenceAtMs),
    displayPresenceAtMs,
    activeAdminAt: timestampToIso(activeAdminAtMs),
    activeAdminAtMs,
    activeRendererAt: timestampToIso(activeRendererAtMs),
    activeRendererAtMs,
    warningAfterDays: warningDays,
    hardDeleteAfterDays: hardDeleteDays,
    warningIssuedAt: timestampToIso(toPositiveNumber(roomMeta.warningIssuedAt)),
    warningIssuedAtMs: toPositiveNumber(roomMeta.warningIssuedAt),
    entriesCount: toPositiveNumber(entriesCount),
    winnerHistoryCount: toPositiveNumber(winnerHistoryCount),
    displayClientLabel: toBoundedString(
        roomData.displayPresence && roomData.displayPresence.clientLabel,
        80,
    ),
    adminPresenceClientId: toBoundedString(
        roomData.adminPresence && roomData.adminPresence.clientId,
        128,
    ),
    displayPresenceClientId: toBoundedString(
        roomData.displayPresence && roomData.displayPresence.clientId,
        128,
    ),
    activeAdminClientId: toBoundedString(
        roomData.activeAdmin && roomData.activeAdmin.clientId,
        128,
    ),
    activeRendererClientId: toBoundedString(
        roomData.activeRenderer && roomData.activeRenderer.clientId,
        128,
    ),
    activeAdminSessionId: toBoundedString(roomData.activeAdmin && roomData.activeAdmin.sessionId, 128),
    activeRendererSessionId: toBoundedString(
        roomData.activeRenderer && roomData.activeRenderer.sessionId,
        128,
    ),
    lastSpinAt: timestampToIso(spinFinishedAtMs),
    lastSpinAtMs: spinFinishedAtMs,
    lastWinnerName: toBoundedString(roomSpinResult.winnerName, 160),
    lastWinnerCategory: toBoundedString(roomSpinResult.winnerCategory, 120),
    lastWinnerPrize: toBoundedString(roomSpinResult.winnerPrize, 160),
    lastSpinError: toBoundedString(roomSpinResult.error, 200),
  };
}

function serializeSuperAdminSessionEntry(sessionId, sessionData, nowMs) {
  const data = toPlainObject(sessionData);
  const createdAtMs = toPositiveNumber(data.createdAtMs);
  const lastUsedAtMs = toPositiveNumber(data.lastUsedAtMs);
  const expiresAtMs = toPositiveNumber(data.expiresAtMs);
  const remainingMs = expiresAtMs > nowMs ? (expiresAtMs - nowMs) : 0;
  const isExpired = !expiresAtMs || expiresAtMs <= nowMs;

  return {
    sessionId: toBoundedString(sessionId, 80),
    uid: toBoundedString(data.uid, 128),
    email: toBoundedString(data.email, 220).toLowerCase(),
    authMethod: toBoundedString(data.authMethod, 40),
    createdAt: timestampToIso(createdAtMs),
    createdAtMs,
    lastUsedAt: timestampToIso(lastUsedAtMs),
    lastUsedAtMs,
    expiresAt: timestampToIso(expiresAtMs),
    expiresAtMs,
    remainingMs,
    isExpired,
  };
}

function serializeRoomSpinEntry(roomPathId, roomData) {
  const room = toPlainObject(roomData);
  const spinResult = toPlainObject(room.spinResult);
  const finishedAtMs = toPositiveNumber(spinResult.finishedAt);
  if (!finishedAtMs) {
    return null;
  }
  return {
    roomPathId: toBoundedString(roomPathId, 160),
    roomId: toBoundedString(getRoomIdFromPath(roomPathId), 128),
    finishedAt: timestampToIso(finishedAtMs),
    finishedAtMs,
    spinId: toBoundedString(spinResult.spinId, 120),
    winnerName: toBoundedString(spinResult.winnerName, 160),
    winnerCategory: toBoundedString(spinResult.winnerCategory, 120),
    winnerPrize: toBoundedString(spinResult.winnerPrize, 160),
    error: toBoundedString(spinResult.error, 220),
    entriesCount: toPositiveNumber(spinResult.entriesCount),
    adminSessionId: toBoundedString(spinResult.adminSessionId, 128),
    displaySessionId: toBoundedString(spinResult.displaySessionId, 128),
  };
}

function normalizeFeedbackTimestamp(value, nowMs) {
  let timestampMs = toPositiveNumber(value);
  if (!timestampMs && typeof value === "string") {
    const numericValue = Number(value);
    if (Number.isFinite(numericValue) && numericValue > 0) {
      timestampMs = numericValue;
    } else {
      const parsedMs = Date.parse(value);
      if (Number.isFinite(parsedMs) && parsedMs > 0) {
        timestampMs = parsedMs;
      }
    }
  }
  if (!timestampMs) {
    return 0;
  }
  if (timestampMs > 0 && timestampMs < 1e12) {
    timestampMs *= 1000;
  }
  const minMs = nowMs - (180 * DAY_MS);
  const maxMs = nowMs + (5 * 60 * 1000);
  if (timestampMs < minMs || timestampMs > maxMs) {
    return 0;
  }
  return Math.round(timestampMs);
}

function serializeRoomFeedbackEntries(roomPathId, roomData, nowMs) {
  const room = toPlainObject(roomData);
  const roomFeedbackRoot = toPlainObject(room.adminFeedbackReports);
  const roomEntries = [];
  const resolvedRoomPathId = toBoundedString(roomPathId, 160);
  const resolvedRoomId = toBoundedString(getRoomIdFromPath(roomPathId), 128);

  for (const feedbackId of Object.keys(roomFeedbackRoot)) {
    const rawFeedback = toPlainObject(roomFeedbackRoot[feedbackId]);
    if (!Object.keys(rawFeedback).length) {
      continue;
    }

    const message = toBoundedText(
        rawFeedback.message || rawFeedback.text || rawFeedback.description,
        500,
    );
    if (!message) {
      continue;
    }
    const submittedAtMs = normalizeFeedbackTimestamp(
        rawFeedback.submittedAt || rawFeedback.submittedAtMs ||
        rawFeedback.createdAt || rawFeedback.timestamp,
        nowMs,
    ) || nowMs;

    roomEntries.push({
      id: toBoundedString(rawFeedback.id || feedbackId, 120),
      roomPathId: resolvedRoomPathId,
      roomId: toBoundedString(rawFeedback.roomId || resolvedRoomId, 128),
      reporterName: toBoundedString(
          rawFeedback.reporterName || rawFeedback.name || rawFeedback.reportedBy || "Anonim",
          80,
      ) || "Anonim",
      message,
      messageLength: message.length,
      submittedAt: timestampToIso(submittedAtMs),
      submittedAtMs,
      source: toBoundedString(rawFeedback.source || "admin_panel", 48).toLowerCase(),
      adminSessionId: toBoundedString(rawFeedback.adminSessionId, 128),
      adminClientId: toBoundedString(rawFeedback.adminClientId, 128),
    });
  }

  return roomEntries;
}

async function loadSuperAdminOperationsData(hours) {
  const nowMs = Date.now();
  const fallback = createEmptySuperAdminOperationsData(nowMs, hours);
  const windowHours = Math.max(1, Math.round(toPositiveNumber(hours) || DEFAULT_OVERVIEW_HOURS));
  const windowMs = windowHours * 60 * 60 * 1000;

  try {
    const db = admin.database();
    const [roomsSnapshot, sessionsSnapshot] = await Promise.all([
      db.ref(ROOMS_PATH).once("value"),
      db.ref(SUPER_ADMIN_SESSIONS_PATH).once("value"),
    ]);

    const roomsRoot = toPlainObject(roomsSnapshot.val());
    const roomItems = [];
    const spinItems = [];
    const feedbackItems = [];

    let totalRooms = 0;
    let activePresenceRooms = 0;
    let warningRooms = 0;
    let deleteDueRooms = 0;
    let staleRooms = 0;
    let recentlyActiveRooms = 0;
    let connectedDisplayRooms = 0;
    let connectedAdminRooms = 0;
    let totalFeedbackReports = 0;
    const uniqueAdminUsers = new Set();
    const uniqueDisplayUsers = new Set();
    const uniqueActiveUsers = new Set();

    for (const roomPathId of Object.keys(roomsRoot)) {
      const roomData = toPlainObject(roomsRoot[roomPathId]);
      if (!Object.keys(roomData).length) {
        continue;
      }
      totalRooms += 1;

      const roomEntry = serializeRoomOperationalEntry(roomPathId, roomData, nowMs);
      roomItems.push(roomEntry);

      if (roomEntry.hasActivePresence) {
        activePresenceRooms += 1;
      }
      if (roomEntry.cleanupStage === "warning") {
        warningRooms += 1;
        staleRooms += 1;
      } else if (roomEntry.cleanupStage === "delete_due") {
        deleteDueRooms += 1;
        staleRooms += 1;
      }
      if (roomEntry.displayPresenceActive) {
        connectedDisplayRooms += 1;
        const displayIdentity = toBoundedString(
            roomEntry.displayPresenceClientId ||
            roomEntry.activeRendererClientId ||
            roomEntry.activeRendererSessionId,
            128,
        ).toLowerCase();
        if (displayIdentity) {
          uniqueDisplayUsers.add(`display:${displayIdentity}`);
          uniqueActiveUsers.add(displayIdentity);
        }
      }
      if (roomEntry.adminPresenceActive) {
        connectedAdminRooms += 1;
        const adminIdentity = toBoundedString(
            roomEntry.adminPresenceClientId ||
            roomEntry.activeAdminClientId ||
            roomEntry.activeAdminSessionId,
            128,
        ).toLowerCase();
        if (adminIdentity) {
          uniqueAdminUsers.add(`admin:${adminIdentity}`);
          uniqueActiveUsers.add(adminIdentity);
        }
      }
      if (roomEntry.lastActivityAtMs > 0 && nowMs - roomEntry.lastActivityAtMs <= windowMs) {
        recentlyActiveRooms += 1;
      }

      const spinEntry = serializeRoomSpinEntry(roomPathId, roomData);
      if (spinEntry) {
        spinItems.push(spinEntry);
      }
      const roomFeedbackEntries = serializeRoomFeedbackEntries(roomPathId, roomData, nowMs);
      if (roomFeedbackEntries.length) {
        totalFeedbackReports += roomFeedbackEntries.length;
        feedbackItems.push(...roomFeedbackEntries);
      }
    }

    roomItems.sort((a, b) => b.lastActivityAtMs - a.lastActivityAtMs);
    spinItems.sort((a, b) => b.finishedAtMs - a.finishedAtMs);
    feedbackItems.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
    const recentWindowCount = spinItems.filter((entry) => {
      return entry.finishedAtMs > 0 && nowMs - entry.finishedAtMs <= windowMs;
    }).length;
    const recentFeedbackWindowCount = feedbackItems.filter((entry) => {
      return entry.submittedAtMs > 0 && nowMs - entry.submittedAtMs <= windowMs;
    }).length;

    const sessionsRoot = toPlainObject(sessionsSnapshot.val());
    const sessionItems = [];
    const uniqueEmails = new Set();
    let totalSessions = 0;
    let activeSessions = 0;
    let expiringSoonSessions = 0;
    let expiredSessions = 0;

    for (const sessionId of Object.keys(sessionsRoot)) {
      const sessionData = toPlainObject(sessionsRoot[sessionId]);
      if (!Object.keys(sessionData).length) {
        continue;
      }
      totalSessions += 1;
      const sessionEntry = serializeSuperAdminSessionEntry(sessionId, sessionData, nowMs);
      sessionItems.push(sessionEntry);
      if (sessionEntry.email) {
        uniqueEmails.add(sessionEntry.email);
      }
      if (sessionEntry.isExpired) {
        expiredSessions += 1;
      } else {
        activeSessions += 1;
        if (sessionEntry.remainingMs > 0 && sessionEntry.remainingMs <= SUPER_ADMIN_SESSION_EXPIRING_SOON_MS) {
          expiringSoonSessions += 1;
        }
      }
    }

    sessionItems.sort((a, b) => {
      return (
        toPositiveNumber(b.lastUsedAtMs) - toPositiveNumber(a.lastUsedAtMs) ||
        toPositiveNumber(b.createdAtMs) - toPositiveNumber(a.createdAtMs)
      );
    });

    return {
      generatedAt: timestampToIso(nowMs),
      generatedAtMs: nowMs,
      rooms: {
        totalRooms,
        activePresenceRooms,
        warningRooms,
        deleteDueRooms,
        staleRooms,
        recentlyActiveRooms,
        connectedDisplayRooms,
        connectedAdminRooms,
        items: roomItems.slice(0, SUPER_ADMIN_ROOM_LIST_LIMIT),
      },
      sessions: {
        totalSessions,
        activeSessions,
        expiringSoonSessions,
        expiredSessions,
        uniqueEmails: uniqueEmails.size,
        items: sessionItems.slice(0, SUPER_ADMIN_SESSION_LIST_LIMIT),
      },
      users: {
        uniqueActiveUsers: uniqueActiveUsers.size,
        uniqueAdminUsers: uniqueAdminUsers.size,
        uniqueDisplayUsers: uniqueDisplayUsers.size,
      },
      spins: {
        totalSpins: spinItems.length,
        recentWindowCount,
        windowHours,
        items: spinItems.slice(0, SUPER_ADMIN_SPIN_LIST_LIMIT),
      },
      feedback: {
        totalReports: totalFeedbackReports,
        recentWindowCount: recentFeedbackWindowCount,
        windowHours,
        items: feedbackItems.slice(0, SUPER_ADMIN_FEEDBACK_LIST_LIMIT),
      },
    };
  } catch (error) {
    logger.warn("loadSuperAdminOperationsData failed", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
    });
    return fallback;
  }
}

function parseSuperAdminMonitorRequest(req) {
  const query = req && req.query ? req.query : {};
  const hours = parseBoundedInteger(query.hours, DEFAULT_OVERVIEW_HOURS, 1, MAX_OVERVIEW_HOURS);
  const opsHours = parseBoundedInteger(query.opsHours, hours, 1, MAX_OVERVIEW_HOURS);
  return {
    hours,
    opsHours,
    groupsLimit: parseBoundedInteger(query.limit, DEFAULT_GROUP_LIST_LIMIT, 1, MAX_GROUP_LIST_LIMIT),
    reportsLimit: parseBoundedInteger(
        query.reportLimit,
        DEFAULT_REPORT_LIST_LIMIT,
        1,
        MAX_REPORT_LIST_LIMIT,
    ),
    status: normalizeStatusFilter(query.status),
    severity: normalizeSeverityFilter(query.severity),
    source: normalizeSourceFilter(query.source),
    search: toBoundedString(query.search, 120).toLowerCase(),
    fingerprint: sanitizeProvidedFingerprint(query.fingerprint),
    minLastSeenAtMs: Date.now() - (hours * 60 * 60 * 1000),
  };
}

function parseSuperAdminStatusUpdateRequest(req) {
  const body = getRequestBody(req);
  const fingerprint = sanitizeProvidedFingerprint(body.fingerprint);
  const requestedStatus = normalizeStatusFilter(body.status);
  const note = toBoundedString(body.note, 500);
  if (!fingerprint) {
    throw new Error("Fingerprint wajib diisi.");
  }
  if (!requestedStatus || requestedStatus === "open") {
    throw new Error("Status tidak valid.");
  }
  return {
    fingerprint,
    status: requestedStatus,
    note,
  };
}

function parseCreateSuperAdminSessionRequest(req) {
  const body = getRequestBody(req);
  const idToken = toBoundedString(body.idToken, 6000);
  const pin = toBoundedString(body.pin, 16);
  if (!idToken) {
    throw new Error("idToken wajib diisi.");
  }
  if (!isValidFourDigitPin(pin)) {
    throw new Error("PIN harus 4 digit.");
  }
  return {
    idToken,
    pin,
  };
}

function parseRevokeSuperAdminSessionRequest(req) {
  const body = getRequestBody(req);
  const sessionToken = toBoundedString(
      body.sessionToken || getSuperAdminSessionTokenFromRequest(req),
      400,
  );
  const parsedToken = parseSuperAdminSessionToken(sessionToken);
  if (!parsedToken) {
    throw new Error("sessionToken tidak valid.");
  }
  return parsedToken;
}

async function createSuperAdminSession(req, payload) {
  const decodedToken = await admin.auth().verifyIdToken(payload.idToken);
  const uid = toBoundedString(decodedToken.uid, 128);
  const email = toBoundedString(decodedToken.email, 220).toLowerCase();
  const isEmailVerified = decodedToken.email_verified === true;
  const provider = toBoundedString(
      decodedToken.firebase && decodedToken.firebase.sign_in_provider,
      40,
  ).toLowerCase();
  const allowlist = getConfiguredSuperAdminAllowedEmails();
  if (!uid || !email || !isEmailVerified) {
    throw new Error("Akun Google belum terverifikasi.");
  }
  if (!allowlist.includes(email)) {
    throw new Error("Email tidak termasuk super admin allowlist.");
  }
  if (provider !== "google.com") {
    throw new Error("Hanya login Google yang diizinkan.");
  }

  const configuredPin = getConfiguredSuperAdminPin();
  if (!isValidFourDigitPin(configuredPin)) {
    throw new Error("SUPER_ADMIN_PIN belum dikonfigurasi dengan benar.");
  }
  const ipHash = getIpHash(req);
  const pinAllowance = await assertPinAttemptAllowed(email, ipHash);
  if (!pinAllowance.allowed) {
    const retryMinutes = Math.max(1, Math.ceil(pinAllowance.retryAfterMs / (60 * 1000)));
    throw new Error(`Terlalu banyak percobaan PIN. Coba lagi dalam ${retryMinutes} menit.`);
  }

  if (!safeSecretEquals(configuredPin, payload.pin)) {
    const failureState = await recordPinFailure(email, ipHash);
    const lockedUntilMs = toPositiveNumber(failureState.lockedUntilMs);
    if (lockedUntilMs > Date.now()) {
      const retryMinutes = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / (60 * 1000)));
      throw new Error(`PIN salah. Akses dikunci ${retryMinutes} menit.`);
    }
    throw new Error("PIN salah.");
  }
  await clearPinFailures(email, ipHash);

  const sessionId = crypto.randomBytes(16).toString("hex");
  const sessionSecret = crypto.randomBytes(24).toString("hex");
  const sessionToken = `sa.${sessionId}.${sessionSecret}`;
  const sessionTokenHash = hashToHex(sessionSecret);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + getSuperAdminSessionDurationMs();
  await admin.database().ref(`${SUPER_ADMIN_SESSIONS_PATH}/${sessionId}`).set({
    uid,
    email,
    tokenHash: sessionTokenHash,
    authMethod: "google_pin",
    createdAtMs: nowMs,
    lastUsedAtMs: nowMs,
    expiresAtMs,
    createdByIpHash: ipHash,
  });
  return {
    uid,
    email,
    sessionId,
    sessionToken,
    createdAtMs: nowMs,
    expiresAtMs,
  };
}

async function persistErrorReport(payload) {
  try {
    const db = getFirestoreDb();
    const reportRef = db.collection(ERROR_REPORTS_COLLECTION).doc();
    const groupRef = db.collection(ERROR_GROUPS_COLLECTION).doc(payload.fingerprint);
    const hourlyMetricRef = db
        .collection(ERROR_METRICS_COLLECTION)
        .doc(`hourly_${payload.hourKey}`);
    const dailyMetricRef = db
        .collection(ERROR_METRICS_COLLECTION)
        .doc(`daily_${payload.dayKey}`);
    const summaryRef = db.collection(ERROR_METRICS_COLLECTION).doc("summary");
    const occurredAt = admin.firestore.Timestamp.fromMillis(payload.occurredAtMs);
    const receivedAt = admin.firestore.Timestamp.fromMillis(payload.receivedAtMs);

    const reportDoc = {
      fingerprint: payload.fingerprint,
      errorName: payload.errorName,
      message: payload.message,
      stack: payload.stack,
      source: payload.source,
      severity: payload.severity,
      status: payload.status,
      route: payload.route,
      page: payload.page,
      release: payload.release,
      platform: payload.platform,
      sessionId: payload.sessionId,
      roomId: payload.roomId,
      roomPathId: payload.roomPathId,
      eventId: payload.eventId,
      userId: payload.userId,
      anonymousId: payload.anonymousId,
      requestTraceId: payload.requestTraceId,
      ipHash: payload.ipHash,
      userAgent: payload.userAgent,
      tags: payload.tags,
      context: payload.context,
      dayKey: payload.dayKey,
      hourKey: payload.hourKey,
      occurredAt,
      receivedAt,
      createdAt: receivedAt,
    };

    let isNewGroup = false;
    await db.runTransaction(async (transaction) => {
      const groupSnapshot = await transaction.get(groupRef);
      isNewGroup = !groupSnapshot.exists;

      transaction.set(reportRef, reportDoc);

      if (isNewGroup) {
        transaction.set(
            groupRef,
            buildNewGroupDoc(payload, reportRef.id, occurredAt, receivedAt),
            {merge: true},
        );
      } else {
        transaction.set(
            groupRef,
            buildExistingGroupPatch(payload, reportRef.id, occurredAt, receivedAt),
            {merge: true},
        );
      }

      transaction.set(
          hourlyMetricRef,
          buildMetricPatch({
            metricType: "hourly",
            periodKey: payload.hourKey,
            periodStartAtMs: payload.hourStartAtMs,
            periodEndAtMs: payload.hourStartAtMs + (60 * 60 * 1000),
            updatedAt: receivedAt,
            isNewGroup,
            severity: payload.severity,
            source: payload.source,
            status: payload.status,
            releaseKey: payload.releaseKey,
            platformKey: payload.platformKey,
          }),
          {merge: true},
      );

      transaction.set(
          dailyMetricRef,
          buildMetricPatch({
            metricType: "daily",
            periodKey: payload.dayKey,
            periodStartAtMs: payload.dayStartAtMs,
            periodEndAtMs: payload.dayStartAtMs + DAY_MS,
            updatedAt: receivedAt,
            isNewGroup,
            severity: payload.severity,
            source: payload.source,
            status: payload.status,
            releaseKey: payload.releaseKey,
            platformKey: payload.platformKey,
          }),
          {merge: true},
      );

      transaction.set(summaryRef, buildSummaryPatch(payload, isNewGroup, receivedAt), {merge: true});
    });

    return {
      reportId: reportRef.id,
      fingerprint: payload.fingerprint,
      isNewGroup,
      storageEngine: "firestore",
    };
  } catch (error) {
    if (!isFirestoreUnavailableError(error)) {
      throw error;
    }
    logger.warn("persistErrorReport fallback to realtime db", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
    });
    return persistErrorReportToRealtimeDb(payload);
  }
}

exports.reportError = onRequest(async (req, res) => {
  setErrorCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({
      ok: false,
      error: "method_not_allowed",
      allowedMethods: ["POST", "OPTIONS"],
    });
    return;
  }

  let normalizedPayload;
  try {
    normalizedPayload = normalizeErrorPayload(req);
  } catch (error) {
    res.status(400).json({
      ok: false,
      error: "invalid_payload",
      message: error instanceof Error ? error.message : "Payload tidak valid.",
    });
    return;
  }

  try {
    const result = await persistErrorReport(normalizedPayload);
    logger.info("reportError accepted", {
      structuredData: true,
      reportId: result.reportId,
      fingerprint: result.fingerprint,
      isNewGroup: result.isNewGroup,
      storageEngine: result.storageEngine || "unknown",
      severity: normalizedPayload.severity,
      source: normalizedPayload.source,
    });
    res.status(201).json({
      ok: true,
      reportId: result.reportId,
      fingerprint: result.fingerprint,
      isNewGroup: result.isNewGroup,
      storageEngine: result.storageEngine || "unknown",
    });
  } catch (error) {
    logger.error("reportError failed", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : "",
    });
    res.status(500).json({
      ok: false,
      error: "internal_error",
    });
  }
});

exports.createSuperAdminSession = onRequest(async (req, res) => {
  setSuperAdminCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({
      ok: false,
      error: "method_not_allowed",
      allowedMethods: SUPER_ADMIN_SESSION_ALLOWED_METHODS.split(","),
    });
    return;
  }

  let payload;
  try {
    payload = parseCreateSuperAdminSessionRequest(req);
  } catch (error) {
    res.status(400).json({
      ok: false,
      error: "invalid_payload",
      message: error instanceof Error ? error.message : "Payload tidak valid.",
    });
    return;
  }

  try {
    const session = await createSuperAdminSession(req, payload);
    logger.info("createSuperAdminSession success", {
      structuredData: true,
      uid: session.uid,
      email: session.email,
      sessionId: session.sessionId,
    });
    res.status(201).json({
      ok: true,
      authMethod: "google_pin",
      uid: session.uid,
      email: session.email,
      sessionToken: session.sessionToken,
      sessionId: session.sessionId,
      createdAt: timestampToIso(session.createdAtMs),
      createdAtMs: session.createdAtMs,
      expiresAt: timestampToIso(session.expiresAtMs),
      expiresAtMs: session.expiresAtMs,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal membuat sesi super admin.";
    const isUnauthorized = (
      message.indexOf("PIN") >= 0 ||
      message.indexOf("Email") >= 0 ||
      message.indexOf("Google") >= 0 ||
      message.indexOf("super admin") >= 0 ||
      message.indexOf("idToken") >= 0 ||
      message.indexOf("token") >= 0
    );
    const isMisconfigured = message.indexOf("belum dikonfigurasi") >= 0;
    logger.warn("createSuperAdminSession rejected", {
      structuredData: true,
      message,
    });
    res.status(isMisconfigured ? 500 : (isUnauthorized ? 401 : 500)).json({
      ok: false,
      error: isUnauthorized && !isMisconfigured ? "unauthorized" : "internal_error",
      message: isUnauthorized && !isMisconfigured ? message : "Gagal membuat sesi super admin.",
    });
  }
});

exports.revokeSuperAdminSession = onRequest(async (req, res) => {
  setSuperAdminCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({
      ok: false,
      error: "method_not_allowed",
      allowedMethods: SUPER_ADMIN_SESSION_ALLOWED_METHODS.split(","),
    });
    return;
  }

  let tokenPayload;
  try {
    tokenPayload = parseRevokeSuperAdminSessionRequest(req);
  } catch (error) {
    res.status(400).json({
      ok: false,
      error: "invalid_payload",
      message: error instanceof Error ? error.message : "Payload tidak valid.",
    });
    return;
  }

  try {
    await admin.database().ref(`${SUPER_ADMIN_SESSIONS_PATH}/${tokenPayload.sessionId}`).remove();
    res.status(200).json({
      ok: true,
      revoked: true,
      sessionId: tokenPayload.sessionId,
    });
  } catch (error) {
    logger.error("revokeSuperAdminSession failed", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
    });
    res.status(500).json({
      ok: false,
      error: "internal_error",
    });
  }
});

exports.getSuperAdminErrorMonitor = onRequest(async (req, res) => {
  setSuperAdminCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "GET") {
    res.status(405).json({
      ok: false,
      error: "method_not_allowed",
      allowedMethods: SUPER_ADMIN_ALLOWED_METHODS.split(","),
    });
    return;
  }

  const authContext = await authenticateSuperAdminRequest(req);
  if (!authContext) {
    res.status(401).json({
      ok: false,
      error: "unauthorized",
      message: "Super admin access diperlukan.",
    });
    return;
  }

  const options = parseSuperAdminMonitorRequest(req);
  try {
    const [overview, groups, selected, operations] = await Promise.all([
      loadErrorOverviewData(options.hours),
      loadErrorGroupsData({
        limit: options.groupsLimit,
        status: options.status,
        severity: options.severity,
        source: options.source,
        search: options.search,
        minLastSeenAtMs: options.minLastSeenAtMs,
      }),
      options.fingerprint
        ? loadReportsForFingerprint(options.fingerprint, options.reportsLimit)
        : Promise.resolve({group: null, reports: []}),
      loadSuperAdminOperationsData(options.opsHours),
    ]);

    res.status(200).json({
      ok: true,
      generatedAt: new Date().toISOString(),
      auth: {
        method: authContext.method,
        uid: toBoundedString(authContext.uid, 128),
        email: toBoundedString(authContext.email, 220).toLowerCase(),
        sessionId: toBoundedString(authContext.sessionId, 80),
      },
      options: {
        hours: options.hours,
        opsHours: options.opsHours,
        limit: options.groupsLimit,
        reportLimit: options.reportsLimit,
        status: options.status,
        severity: options.severity,
        source: options.source,
        search: options.search,
        fingerprint: options.fingerprint,
      },
      overview,
      groups: {
        total: groups.length,
        items: groups,
      },
      selected,
      operations,
    });
  } catch (error) {
    logger.error("getSuperAdminErrorMonitor failed", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : "",
    });
    res.status(500).json({
      ok: false,
      error: "internal_error",
    });
  }
});

exports.updateSuperAdminErrorGroupStatus = onRequest(async (req, res) => {
  setSuperAdminCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({
      ok: false,
      error: "method_not_allowed",
      allowedMethods: SUPER_ADMIN_UPDATE_ALLOWED_METHODS.split(","),
    });
    return;
  }

  const authContext = await authenticateSuperAdminRequest(req);
  if (!authContext) {
    res.status(401).json({
      ok: false,
      error: "unauthorized",
      message: "Super admin access diperlukan.",
    });
    return;
  }

  let updatePayload;
  try {
    updatePayload = parseSuperAdminStatusUpdateRequest(req);
  } catch (error) {
    res.status(400).json({
      ok: false,
      error: "invalid_payload",
      message: error instanceof Error ? error.message : "Payload tidak valid.",
    });
    return;
  }

  try {
    let updatedAtValue = admin.firestore.Timestamp.now();
    let storageEngine = "firestore";
    try {
      const db = getFirestoreDb();
      const groupRef = db.collection(ERROR_GROUPS_COLLECTION).doc(updatePayload.fingerprint);
      const groupSnapshot = await groupRef.get();
      if (!groupSnapshot.exists) {
        res.status(404).json({
          ok: false,
          error: "group_not_found",
        });
        return;
      }

      const updatePatch = {
        status: updatePayload.status,
        statusUpdatedAt: updatedAtValue,
        statusUpdatedBy: authContext.uid || authContext.method || "unknown",
        updatedAt: updatedAtValue,
      };
      if (updatePayload.note) {
        updatePatch.statusNote = updatePayload.note;
      }
      await groupRef.set(updatePatch, {merge: true});
    } catch (error) {
      if (!isFirestoreUnavailableError(error)) {
        throw error;
      }
      logger.warn("updateSuperAdminErrorGroupStatus fallback to realtime db", {
        structuredData: true,
        message: error instanceof Error ? error.message : String(error),
      });
      const fallbackResult = await updateErrorGroupStatusInRealtimeDb(updatePayload, authContext);
      if (!fallbackResult.found) {
        res.status(404).json({
          ok: false,
          error: "group_not_found",
        });
        return;
      }
      updatedAtValue = fallbackResult.updatedAtMs;
      storageEngine = "realtime-database";
    }

    logger.info("updateSuperAdminErrorGroupStatus success", {
      structuredData: true,
      fingerprint: updatePayload.fingerprint,
      status: updatePayload.status,
      authMethod: authContext.method,
      uid: authContext.uid || "",
      email: authContext.email || "",
      storageEngine,
    });
    res.status(200).json({
      ok: true,
      fingerprint: updatePayload.fingerprint,
      status: updatePayload.status,
      note: updatePayload.note,
      updatedAt: timestampToIso(updatedAtValue),
      updatedAtMs: timestampToMillis(updatedAtValue),
      storageEngine,
    });
  } catch (error) {
    logger.error("updateSuperAdminErrorGroupStatus failed", {
      structuredData: true,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : "",
    });
    res.status(500).json({
      ok: false,
      error: "internal_error",
    });
  }
});

exports.health = onRequest((req, res) => {
  logger.info("health endpoint called", {structuredData: true, method: req.method});
  res.status(200).json({
    ok: true,
    service: "wheel-o-anything-functions",
    timestamp: new Date().toISOString(),
  });
});

exports.cleanupInactiveWheelRooms = onSchedule(
    {
      schedule: "0 20 * * *",
      timeZone: "Etc/UTC",
    },
    async () => {
      const now = Date.now();
      const roomsRef = admin.database().ref(ROOMS_PATH);
      const snapshot = await roomsRef.once("value");
      const roomsValue = snapshot.val();

      const counters = {
        scanned: 0,
        warned: 0,
        alreadyWarned: 0,
        deleted: 0,
        keptFresh: 0,
        keptActivePresence: 0,
        bootstrapped: 0,
        updatedPaths: 0,
      };

      if (!roomsValue || typeof roomsValue !== "object") {
        logger.info({
          ...counters,
          message: "cleanupInactiveWheelRooms completed",
        });
        return;
      }

      const updates = {};
      for (const roomPathId of Object.keys(roomsValue)) {
        counters.scanned += 1;
        const room = roomsValue[roomPathId];
        if (!room || typeof room !== "object") {
          updates[`${ROOMS_PATH}/${roomPathId}`] = null;
          counters.deleted += 1;
          counters.updatedPaths += 1;
          continue;
        }

        const meta = room.meta && typeof room.meta === "object" ? room.meta : {};
        const latestPresenceAt = getLatestPresenceTimestamp(room);
        const hasActivePresence =
          latestPresenceAt > 0 && now - latestPresenceAt <= ACTIVE_PRESENCE_STALE_MS;

        let lastActivityAt = getLastActivityTimestamp(room, latestPresenceAt);
        if (!lastActivityAt) {
          lastActivityAt = now;
        }

        const warningDays = Math.max(
            1,
            Math.round(toPositiveNumber(meta.retentionWarningAfterDays) || DEFAULT_WARNING_DAYS),
        );
        const hardDeleteDays = Math.max(
            warningDays + 1,
            Math.round(toPositiveNumber(meta.retentionHardDeleteAfterDays) || DEFAULT_DELETE_DAYS),
        );

        if (!meta || !Object.keys(meta).length) {
          upsertMetaPatch(updates, roomPathId, {
            roomId: getRoomIdFromPath(roomPathId),
            lastActivityAt,
            cleanupStage: "active",
            warningIssuedAt: null,
            retentionWarningAfterDays: warningDays,
            retentionHardDeleteAfterDays: hardDeleteDays,
            lastCleanupAt: now,
            lastCleanupAction: "bootstrapped",
          }, counters);
          counters.bootstrapped += 1;
        }

        if (hasActivePresence) {
          counters.keptActivePresence += 1;
          continue;
        }

        const ageMs = Math.max(0, now - lastActivityAt);
        const warningAgeMs = warningDays * DAY_MS;
        const hardDeleteAgeMs = hardDeleteDays * DAY_MS;

        if (ageMs >= hardDeleteAgeMs) {
          updates[`${ROOMS_PATH}/${roomPathId}`] = null;
          counters.deleted += 1;
          counters.updatedPaths += 1;
          continue;
        }

        if (ageMs >= warningAgeMs) {
          const alreadyWarningState = String(meta.cleanupStage || "").toLowerCase() === "warning";
          const warningIssuedAt = toPositiveNumber(meta.warningIssuedAt);
          if (alreadyWarningState && warningIssuedAt > 0) {
            counters.alreadyWarned += 1;
            continue;
          }

          upsertMetaPatch(updates, roomPathId, {
            cleanupStage: "warning",
            warningIssuedAt: now,
            retentionWarningAfterDays: warningDays,
            retentionHardDeleteAfterDays: hardDeleteDays,
            lastCleanupAt: now,
            lastCleanupAction: "warned",
          }, counters);
          counters.warned += 1;
          continue;
        }

        counters.keptFresh += 1;
        if (
          String(meta.cleanupStage || "").toLowerCase() !== "active" ||
          meta.warningIssuedAt != null
        ) {
          upsertMetaPatch(updates, roomPathId, {
            cleanupStage: "active",
            warningIssuedAt: null,
            retentionWarningAfterDays: warningDays,
            retentionHardDeleteAfterDays: hardDeleteDays,
            lastCleanupAt: now,
            lastCleanupAction: "kept-fresh",
          }, counters);
        }
      }

      if (Object.keys(updates).length) {
        await admin.database().ref().update(updates);
      }

      logger.info({
        ...counters,
        message: "cleanupInactiveWheelRooms completed",
      });
    },
);
