(function () {
  "use strict";

  var TAU = Math.PI * 2;
  var CHANNEL_NAME = "wheel-o-anything-v1";
  var DEFAULT_ROOM_ID = "";
  var ROOM_ACCESS_KEY_PARAM = "key";
  var CLIENT_ID_STORAGE_KEY = "wheel-client-id-v1";
  var AUTH_BACKOFF_STORAGE_PREFIX = "wheel-anon-auth-backoff-v1:";
  var AUTH_BACKOFF_MS = 15 * 60 * 1000;
  var DEFAULT_FUNCTIONS_REGION = "asia-southeast2";
  var REPORT_ERROR_FUNCTION_NAME = "reportError";
  var ERROR_DEDUP_WINDOW_MS = 30 * 1000;
  var ERROR_DEDUP_MAX_CACHE = 80;
  var HEALTH_EVENT_COOLDOWN_MS = 30 * 1000;
  var LAG_MONITOR_INTERVAL_MS = 1000;
  var LAG_WARN_DRIFT_MS = 240;
  var LAG_FREEZE_DRIFT_MS = 1200;
  var LAG_IMMEDIATE_FREEZE_DRIFT_MS = 2400;
  var LAG_VISIBILITY_GRACE_MS = 5000;
  var LAG_WARN_CONSECUTIVE_REQUIRED = 2;
  var LAG_FREEZE_CONSECUTIVE_REQUIRED = 2;
  var LOW_FPS_SAMPLE_WINDOW_MS = 10 * 1000;
  var LOW_FPS_SAMPLE_MIN_FRAMES = 30;
  var LOW_FPS_DISPLAY_THRESHOLD = 26;
  var LOW_FPS_ADMIN_THRESHOLD = 18;
  var LOW_FPS_MONITOR_WARMUP_MS = 12000;
  var LOW_FPS_CONSECUTIVE_WINDOWS_REQUIRED = 2;
  var SESSION_HEARTBEAT_INTERVAL_MS = 15000;
  var SESSION_RECOVERY_WINDOW_MS = 2 * 60 * 1000;
  var SESSION_STORAGE_PREFIX = "wheel-client-health-session-v1:";
  var NETWORK_CHANGE_COOLDOWN_MS = 2 * 60 * 1000;
  var NETWORK_CHANGE_RTT_DELTA_MS = 350;
  var NETWORK_CHANGE_DOWNLINK_DELTA_MBPS = 1;
  var NETWORK_CHANGE_DOWNLINK_RATIO_DELTA = 0.5;
  var DEFAULT_PALETTE_KEY = "rainbow";
  var SLICE_PALETTES = {
    rainbow: {
      label: "Rainbow",
      colors: ["#ff3a3a", "#ff9f1c", "#ffe74c", "#3bed3b", "#27d3ff", "#4b65ff", "#c93bff", "#ff3fc7"]
    },
    ocean: {
      label: "Ocean Mint",
      colors: ["#0047ab", "#0066d6", "#00a7ff", "#1bd6c7", "#54f7b0", "#8dffd1"]
    },
    sunset: {
      label: "Sunset Pop",
      colors: ["#5f27cd", "#9c27ff", "#ff3cac", "#ff5f6d", "#ff7a18", "#ffbe0b"]
    },
    fireice: {
      label: "Fire and Ice",
      colors: ["#ff3d3d", "#ff7b00", "#ffc300", "#00b4ff", "#3a86ff", "#6f7bff"]
    },
    forest: {
      label: "Forest Lime",
      colors: ["#0b3d0b", "#146b2e", "#1f8f3d", "#31b34f", "#58ce5f", "#8fe66c"]
    },
    pastel: {
      label: "Pastel Candy",
      colors: ["#ff8fab", "#ffb3c6", "#ffc6ff", "#bde0fe", "#a0c4ff", "#caffbf", "#ffd6a5"]
    }
  };

  function secureUnitRandom() {
    var buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0] / 4294967296;
  }

  function randomRange(min, max) {
    return min + (max - min) * secureUnitRandom();
  }

  function randomSign() {
    return secureUnitRandom() < 0.5 ? -1 : 1;
  }

  function normalizeAngle(angle) {
    var value = angle % TAU;
    return value < 0 ? value + TAU : value;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function randomId(prefix) {
    var buffer = new Uint32Array(2);
    crypto.getRandomValues(buffer);
    return (prefix || "id") + "-" + buffer[0].toString(16) + buffer[1].toString(16);
  }

  function getOrCreateClientIdentity() {
    var storage = null;
    try {
      storage = window.localStorage;
    } catch (error) {
      storage = null;
    }

    if (storage) {
      try {
        var existing = String(storage.getItem(CLIENT_ID_STORAGE_KEY) || "").trim();
        if (existing) {
          return existing.slice(0, 128);
        }
      } catch (error) {
        // no-op
      }
    }

    var created = randomId("client");
    if (storage) {
      try {
        storage.setItem(CLIENT_ID_STORAGE_KEY, created);
      } catch (error) {
        // no-op
      }
    }
    return created;
  }

  function createChannel(name) {
    if (!("BroadcastChannel" in window)) {
      return null;
    }
    return new BroadcastChannel(name);
  }

  function sanitizeRoomId(value) {
    var text = String(value == null ? "" : value).trim();
    text = text.replace(/[^A-Za-z0-9_-]+/g, "-");
    text = text.toLowerCase();
    text = text.replace(/^-+|-+$/g, "");
    if (!text) {
      return "";
    }
    return text.slice(0, 64);
  }

  function getRoomIdFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      var value = params.get("room");
      if (value == null) {
        return "";
      }
      return sanitizeRoomId(value);
    } catch (error) {
      return "";
    }
  }

  function sanitizeRoomAccessKey(value) {
    var text = String(value == null ? "" : value).trim().toLowerCase();
    text = text.replace(/[^a-z0-9]+/g, "");
    if (!text) {
      return "";
    }
    return text.slice(0, 64);
  }

  function isValidRoomAccessKey(value) {
    var normalized = sanitizeRoomAccessKey(value);
    return /^[a-z0-9]{32,64}$/.test(normalized);
  }

  function getRoomAccessKeyFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      var value = params.get(ROOM_ACCESS_KEY_PARAM);
      if (value == null) {
        return "";
      }
      return sanitizeRoomAccessKey(value);
    } catch (error) {
      return "";
    }
  }

  function generateRoomAccessKey() {
    var bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    var output = "";
    for (var i = 0; i < bytes.length; i += 1) {
      output += bytes[i].toString(16).padStart(2, "0");
    }
    return output;
  }

  function composeRoomPathId(roomId, roomAccessKey) {
    var normalizedRoomId = sanitizeRoomId(roomId);
    var normalizedRoomAccessKey = sanitizeRoomAccessKey(roomAccessKey);
    if (!normalizedRoomId || !isValidRoomAccessKey(normalizedRoomAccessKey)) {
      return "";
    }
    return normalizedRoomId + "--" + normalizedRoomAccessKey;
  }

  function buildPageUrl(pageName, roomId, roomAccessKey) {
    var target = new URL(pageName, window.location.href);
    var normalizedRoomId = sanitizeRoomId(roomId);
    var normalizedRoomAccessKey = sanitizeRoomAccessKey(roomAccessKey);
    if (normalizedRoomId) {
      target.searchParams.set("room", normalizedRoomId);
    } else {
      target.searchParams.delete("room");
    }
    if (isValidRoomAccessKey(normalizedRoomAccessKey)) {
      target.searchParams.set(ROOM_ACCESS_KEY_PARAM, normalizedRoomAccessKey);
    } else {
      target.searchParams.delete(ROOM_ACCESS_KEY_PARAM);
    }
    return target.toString();
  }

  function isSensitiveTelemetryQueryParamName(paramName) {
    var normalized = String(paramName == null ? "" : paramName).trim().toLowerCase();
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
    var text = String(rawValue == null ? "" : rawValue).trim();
    if (!text) {
      return "";
    }
    var opts = options && typeof options === "object" ? options : {};
    var keepOrigin = opts.keepOrigin !== false;
    var keepSearch = opts.keepSearch !== false;
    var keepHash = Boolean(opts.keepHash);
    var fallbackBase = "https://wheel.invalid/";
    try {
      fallbackBase = window.location.href || fallbackBase;
    } catch (error) {
      fallbackBase = "https://wheel.invalid/";
    }

    var isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(text);
    try {
      var parsed = new URL(text, fallbackBase);
      var keys = [];
      parsed.searchParams.forEach(function (_, key) {
        keys.push(key);
      });
      for (var index = 0; index < keys.length; index += 1) {
        var key = keys[index];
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
      return parsed.pathname + (keepSearch ? parsed.search : "") + (keepHash ? parsed.hash : "");
    } catch (error) {
      var noHash = keepHash ? text : text.split("#")[0];
      var parts = noHash.split("?");
      if (parts.length <= 1) {
        return noHash;
      }
      var pathPart = parts.shift() || "";
      if (!keepSearch) {
        return pathPart;
      }
      var queryText = parts.join("?");
      var sanitizedParams = [];
      var rawParams = queryText.split("&");
      for (var paramIndex = 0; paramIndex < rawParams.length; paramIndex += 1) {
        var rawParam = rawParams[paramIndex];
        if (!rawParam) {
          continue;
        }
        var separatorIndex = rawParam.indexOf("=");
        var rawKey = separatorIndex >= 0 ? rawParam.slice(0, separatorIndex) : rawParam;
        var decodedKey = rawKey;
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
      return sanitizedParams.length ? pathPart + "?" + sanitizedParams.join("&") : pathPart;
    }
  }

  function normalizeTelemetryRoute(rawValue) {
    return toBoundedString(
      sanitizeTelemetryUrl(rawValue, {
        keepOrigin: false,
        keepSearch: false,
        keepHash: false
      }),
      300
    );
  }

  function normalizeTelemetryPage(rawValue) {
    return toBoundedString(
      sanitizeTelemetryUrl(rawValue, {
        keepOrigin: true,
        keepSearch: true,
        keepHash: false
      }),
      500
    );
  }

  function normalizeTelemetryPageForFingerprint(rawValue) {
    return toBoundedString(
      sanitizeTelemetryUrl(rawValue, {
        keepOrigin: true,
        keepSearch: false,
        keepHash: false
      }),
      500
    );
  }

  function cloneShallowObject(source) {
    var output = {};
    if (!source || typeof source !== "object") {
      return output;
    }
    var keys = Object.keys(source);
    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      output[key] = source[key];
    }
    return output;
  }

  function isLocalHostname(hostname) {
    var normalized = String(hostname == null ? "" : hostname).trim().toLowerCase();
    return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "[::1]";
  }

  function applyRuntimeAuthDomain(config) {
    var runtimeConfig = cloneShallowObject(config);
    if (window.location.protocol === "file:") {
      return runtimeConfig;
    }
    var hostname = String(window.location.hostname || "").trim().toLowerCase();
    if (!hostname || isLocalHostname(hostname)) {
      return runtimeConfig;
    }
    runtimeConfig.authDomain = hostname;
    return runtimeConfig;
  }

  function getFirebaseConfig() {
    var rawConfig = window.WheelFirebaseConfig;
    if (!rawConfig || typeof rawConfig !== "object") {
      return null;
    }
    var requiredKeys = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
    for (var i = 0; i < requiredKeys.length; i += 1) {
      var key = requiredKeys[i];
      var value = String(rawConfig[key] == null ? "" : rawConfig[key]).trim();
      if (!value || /^your[-_ ]/i.test(value)) {
        return null;
      }
    }
    return applyRuntimeAuthDomain(rawConfig);
  }

  function getFirebaseApp() {
    var firebaseGlobal = window.firebase;
    if (!firebaseGlobal || !firebaseGlobal.initializeApp) {
      return null;
    }

    var config = getFirebaseConfig();
    if (!config) {
      return null;
    }

    var app;
    if (firebaseGlobal.apps && firebaseGlobal.apps.length) {
      app = firebaseGlobal.app();
    } else {
      app = firebaseGlobal.initializeApp(config);
    }
    return app;
  }

  function getFirebaseDatabase() {
    var app = getFirebaseApp();
    if (!app || typeof app.database !== "function") {
      return null;
    }
    return app.database();
  }

  function getFirebaseAuth() {
    var app = getFirebaseApp();
    if (!app || typeof app.auth !== "function") {
      return null;
    }
    return app.auth();
  }

  function getAuthBackoffStorageKey() {
    var config = getFirebaseConfig();
    var projectId = config && typeof config.projectId === "string"
      ? String(config.projectId).trim().toLowerCase()
      : "";
    return AUTH_BACKOFF_STORAGE_PREFIX + (projectId || "default");
  }

  function readAuthBackoffUntil() {
    var key = getAuthBackoffStorageKey();
    if (!key) {
      return 0;
    }
    var storage = null;
    try {
      storage = window.localStorage;
    } catch (error) {
      storage = null;
    }
    if (!storage) {
      return 0;
    }
    try {
      var raw = Number(storage.getItem(key) || 0);
      return Number.isFinite(raw) ? Math.max(0, raw) : 0;
    } catch (error) {
      return 0;
    }
  }

  function writeAuthBackoffUntil(timestamp) {
    var key = getAuthBackoffStorageKey();
    if (!key) {
      return;
    }
    var storage = null;
    try {
      storage = window.localStorage;
    } catch (error) {
      storage = null;
    }
    if (!storage) {
      return;
    }
    try {
      var value = Math.max(0, Math.round(Number(timestamp) || 0));
      if (!value) {
        storage.removeItem(key);
      } else {
        storage.setItem(key, String(value));
      }
    } catch (error) {
      // no-op
    }
  }

  function shouldBackoffAnonymousAuth(error) {
    var codeText = String(
      (error && (error.code || error.message)) || ""
    ).toLowerCase();
    return (
      codeText.indexOf("configuration_not_found") >= 0 ||
      codeText.indexOf("operation_not_allowed") >= 0 ||
      codeText.indexOf("auth/configuration-not-found") >= 0 ||
      codeText.indexOf("auth/operation-not-allowed") >= 0
    );
  }

  function isTransientAnonymousAuthError(error) {
    var codeText = String(
      (error && (error.code || error.message)) || ""
    ).toLowerCase();
    return (
      codeText.indexOf("firebase_auth_backoff_active") >= 0 ||
      codeText.indexOf("auth/network-request-failed") >= 0 ||
      codeText.indexOf("network request failed") >= 0 ||
      codeText.indexOf("auth/internal-error") >= 0 ||
      codeText.indexOf("timeout") >= 0 ||
      codeText.indexOf("timed out") >= 0 ||
      codeText.indexOf("temporary") >= 0 ||
      codeText.indexOf("service unavailable") >= 0 ||
      codeText.indexOf("unavailable") >= 0 ||
      codeText.indexOf("auth/too-many-requests") >= 0 ||
      codeText.indexOf("too many requests") >= 0
    );
  }

  var authInitPromise = null;
  function ensureAnonymousAuth(options) {
    var opts = options && typeof options === "object" ? options : {};
    var optional = Boolean(opts.optional);
    var resetBackoff = Boolean(opts.resetBackoff);
    var maxAttempts = Math.round(Number(opts.maxAttempts));
    if (!Number.isFinite(maxAttempts) || maxAttempts <= 0) {
      maxAttempts = 1;
    } else if (maxAttempts > 6) {
      maxAttempts = 6;
    }
    var retryDelayMs = Math.round(Number(opts.retryDelayMs));
    if (!Number.isFinite(retryDelayMs) || retryDelayMs < 0) {
      retryDelayMs = 900;
    }
    var maxRetryDelayMs = Math.round(Number(opts.maxRetryDelayMs));
    if (!Number.isFinite(maxRetryDelayMs) || maxRetryDelayMs < retryDelayMs) {
      maxRetryDelayMs = 10000;
    }
    if (resetBackoff) {
      writeAuthBackoffUntil(0);
    }
    var now = Date.now();
    var backoffUntil = readAuthBackoffUntil();
    if (backoffUntil > now) {
      if (optional) {
        return Promise.resolve(null);
      }
      return Promise.reject(new Error("firebase_auth_backoff_active"));
    }

    var auth = getFirebaseAuth();
    if (!auth || typeof auth.signInAnonymously !== "function") {
      if (optional) {
        return Promise.resolve(null);
      }
      return Promise.reject(new Error("firebase_auth_unavailable"));
    }
    if (auth.currentUser) {
      writeAuthBackoffUntil(0);
      return Promise.resolve(auth.currentUser);
    }
    if (authInitPromise) {
      return authInitPromise;
    }

    var attempt = 0;
    var trySignIn = function () {
      attempt += 1;
      return auth
        .signInAnonymously()
        .then(function (credential) {
          writeAuthBackoffUntil(0);
          return credential && credential.user ? credential.user : auth.currentUser || null;
        })
        .catch(function (error) {
          if (shouldBackoffAnonymousAuth(error)) {
            writeAuthBackoffUntil(Date.now() + AUTH_BACKOFF_MS);
            if (optional) {
              return null;
            }
            throw error;
          }

          var shouldRetry = attempt < maxAttempts && isTransientAnonymousAuthError(error);
          if (!shouldRetry) {
            if (optional) {
              return null;
            }
            throw error;
          }

          var exponentialDelay = retryDelayMs * Math.pow(2, attempt - 1);
          var boundedDelay = Math.min(maxRetryDelayMs, Math.round(exponentialDelay));
          var jitterMs = Math.floor(secureUnitRandom() * 280);
          var waitMs = Math.min(maxRetryDelayMs, boundedDelay + jitterMs);
          return new Promise(function (resolve) {
            window.setTimeout(resolve, waitMs);
          }).then(function () {
            return trySignIn();
          });
        });
    };

    authInitPromise = trySignIn()
      .then(function (result) {
        authInitPromise = null;
        return result;
      })
      .catch(function (error) {
        authInitPromise = null;
        throw error;
      });
    return authInitPromise;
  }

  var recentErrorFingerprints = {};
  var globalErrorHandlersInstalled = false;
  var healthMonitorsInstalled = false;
  var indicatorReportThrottle = {};
  var healthSessionInfo = null;
  var healthHeartbeatTimer = 0;
  var lagMonitorTimer = 0;
  var fpsMonitorAnimationFrame = 0;

  function toBoundedString(value, maxLength) {
    var text = String(value == null ? "" : value).replace(/\u0000/g, "").trim();
    if (!text) {
      return "";
    }
    if (text.length <= maxLength) {
      return text;
    }
    return text.slice(0, maxLength);
  }

  function toBoundedText(value, maxLength) {
    var text = String(value == null ? "" : value).replace(/\u0000/g, "");
    if (!text.trim()) {
      return "";
    }
    if (text.length <= maxLength) {
      return text;
    }
    return text.slice(0, maxLength);
  }

  function sanitizeErrorKey(value) {
    var text = String(value == null ? "" : value)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!text) {
      return "";
    }
    return text.slice(0, 48);
  }

  function normalizeErrorSource(value) {
    var normalized = String(value == null ? "" : value).trim().toLowerCase();
    if (
      normalized === "backend" ||
      normalized === "server" ||
      normalized === "api" ||
      normalized === "function"
    ) {
      return "backend";
    }
    return "frontend";
  }

  function normalizeErrorSeverity(value) {
    var normalized = String(value == null ? "" : value).trim().toLowerCase();
    if (normalized === "critical" || normalized === "fatal") {
      return "critical";
    }
    if (normalized === "warning" || normalized === "warn") {
      return "warning";
    }
    if (normalized === "info" || normalized === "debug" || normalized === "notice") {
      return "info";
    }
    return "error";
  }

  function normalizeErrorStatus(value) {
    var normalized = String(value == null ? "" : value).trim().toLowerCase();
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

  function sanitizeErrorTags(value) {
    var list = Array.isArray(value) ? value : [];
    var output = [];
    var seen = {};
    for (var index = 0; index < list.length && output.length < 12; index += 1) {
      var tag = sanitizeErrorKey(list[index]);
      if (!tag || seen[tag]) {
        continue;
      }
      seen[tag] = true;
      output.push(tag);
    }
    return output;
  }

  function sanitizeErrorContext(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return {};
    }
    var output = {};
    var keys = Object.keys(value).slice(0, 20);
    for (var index = 0; index < keys.length; index += 1) {
      var rawKey = keys[index];
      var key = sanitizeErrorKey(rawKey);
      if (!key) {
        continue;
      }
      var rawValue = value[rawKey];
      if (rawValue == null) {
        continue;
      }
      if (typeof rawValue === "boolean") {
        output[key] = rawValue;
        continue;
      }
      if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
        output[key] = rawValue;
        continue;
      }
      if (typeof rawValue === "string") {
        var text = toBoundedString(rawValue, 300);
        if (text) {
          output[key] = text;
        }
      }
    }
    return output;
  }

  function getFunctionsRegion() {
    var config = getFirebaseConfig();
    var configuredRegion =
      config && typeof config.functionsRegion === "string"
        ? String(config.functionsRegion).trim().toLowerCase()
        : "";
    if (configuredRegion) {
      return configuredRegion;
    }
    return DEFAULT_FUNCTIONS_REGION;
  }

  function getErrorReportEndpointUrl() {
    var config = getFirebaseConfig();
    if (!config) {
      return "";
    }
    var explicitEndpoint = "";
    if (typeof config.errorReportUrl === "string") {
      explicitEndpoint = String(config.errorReportUrl).trim();
    } else if (typeof window.WheelErrorReportUrl === "string") {
      explicitEndpoint = String(window.WheelErrorReportUrl).trim();
    }
    if (explicitEndpoint) {
      return explicitEndpoint;
    }
    var projectId = typeof config.projectId === "string" ? String(config.projectId).trim() : "";
    if (!projectId) {
      return "";
    }
    return (
      "https://" +
      getFunctionsRegion() +
      "-" +
      projectId +
      ".cloudfunctions.net/" +
      REPORT_ERROR_FUNCTION_NAME
    );
  }

  function getSurfaceTag() {
    try {
      var pathname = String(window.location.pathname || "").toLowerCase();
      if (pathname.indexOf("display") >= 0) {
        return "display";
      }
      if (
        pathname === "/" ||
        pathname === "/index" ||
        pathname === "/index.html" ||
        pathname.indexOf("wheel-o-anything") >= 0 ||
        pathname.indexOf("super-admin") >= 0
      ) {
        return "admin";
      }
    } catch (error) {
      // no-op
    }
    return "web";
  }

  function simpleHash(input) {
    var hash = 2166136261;
    for (var index = 0; index < input.length; index += 1) {
      hash ^= input.charCodeAt(index);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return (hash >>> 0).toString(16);
  }

  function createClientFingerprint(payload) {
    var stackHead = payload.stack ? payload.stack.split("\n").slice(0, 3).join("|") : "";
    var normalizedRoute = normalizeTelemetryRoute(payload.route);
    var normalizedPage = normalizeTelemetryPageForFingerprint(payload.page);
    var seed = [
      payload.source,
      payload.errorName,
      payload.message,
      stackHead,
      normalizedRoute,
      normalizedPage,
      payload.release,
      payload.platform
    ]
      .join("|")
      .toLowerCase();
    return simpleHash(seed);
  }

  function pruneErrorDedupeCache(now) {
    var keys = Object.keys(recentErrorFingerprints);
    for (var index = 0; index < keys.length; index += 1) {
      var key = keys[index];
      var latestAt = Number(recentErrorFingerprints[key] || 0);
      if (!latestAt || now - latestAt > ERROR_DEDUP_WINDOW_MS) {
        delete recentErrorFingerprints[key];
      }
    }
    var remainingKeys = Object.keys(recentErrorFingerprints);
    if (remainingKeys.length <= ERROR_DEDUP_MAX_CACHE) {
      return;
    }
    remainingKeys.sort(function (firstKey, secondKey) {
      return (
        Number(recentErrorFingerprints[firstKey] || 0) -
        Number(recentErrorFingerprints[secondKey] || 0)
      );
    });
    var removeCount = remainingKeys.length - ERROR_DEDUP_MAX_CACHE;
    for (var removeIndex = 0; removeIndex < removeCount; removeIndex += 1) {
      delete recentErrorFingerprints[remainingKeys[removeIndex]];
    }
  }

  function shouldReportFingerprint(fingerprint) {
    if (!fingerprint) {
      return true;
    }
    var now = Date.now();
    pruneErrorDedupeCache(now);
    var latestAt = Number(recentErrorFingerprints[fingerprint] || 0);
    if (latestAt && now - latestAt < ERROR_DEDUP_WINDOW_MS) {
      return false;
    }
    recentErrorFingerprints[fingerprint] = now;
    return true;
  }

  function titleCaseSurface(surface) {
    var normalized = String(surface == null ? "" : surface).trim().toLowerCase();
    if (!normalized) {
      return "Web";
    }
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  }

  function getHealthSessionStorageKey(surface) {
    return SESSION_STORAGE_PREFIX + String(surface || "web").toLowerCase();
  }

  function readHealthSessionRecord(surface) {
    var storage = null;
    try {
      storage = window.localStorage;
    } catch (error) {
      storage = null;
    }
    if (!storage) {
      return null;
    }
    try {
      var raw = String(storage.getItem(getHealthSessionStorageKey(surface)) || "");
      if (!raw) {
        return null;
      }
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") {
        return null;
      }
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function writeHealthSessionRecord(surface, record) {
    var storage = null;
    try {
      storage = window.localStorage;
    } catch (error) {
      storage = null;
    }
    if (!storage) {
      return;
    }
    try {
      if (!record || typeof record !== "object") {
        storage.removeItem(getHealthSessionStorageKey(surface));
        return;
      }
      storage.setItem(getHealthSessionStorageKey(surface), JSON.stringify(record));
    } catch (error) {
      // no-op
    }
  }

  function getNetworkSnapshot() {
    var connection = null;
    var online = true;
    var effectiveType = "";
    var rtt = 0;
    var downlink = 0;
    var saveData = false;
    try {
      online = window.navigator ? window.navigator.onLine !== false : true;
      connection =
        window.navigator &&
        (window.navigator.connection || window.navigator.mozConnection || window.navigator.webkitConnection);
      if (connection) {
        effectiveType = toBoundedString(connection.effectiveType, 32);
        rtt = Number(connection.rtt) || 0;
        downlink = Number(connection.downlink) || 0;
        saveData = Boolean(connection.saveData);
      }
    } catch (error) {
      // no-op
    }
    return {
      online: online,
      effectiveType: effectiveType,
      rtt: rtt,
      downlink: downlink,
      saveData: saveData
    };
  }

  function getNetworkQualityTier(snapshot) {
    var data = snapshot && typeof snapshot === "object" ? snapshot : {};
    var rtt = Number(data.rtt) || 0;
    var downlink = Number(data.downlink) || 0;
    if (data.online === false) {
      return "offline";
    }
    if (rtt >= 1500 || (downlink > 0 && downlink < 0.5)) {
      return "poor";
    }
    if (rtt >= 800 || (downlink > 0 && downlink < 1.5)) {
      return "degraded";
    }
    return "stable";
  }

  function hasSignificantDownlinkShift(previousDownlink, nextDownlink) {
    var previous = Number(previousDownlink) || 0;
    var next = Number(nextDownlink) || 0;
    var delta = Math.abs(next - previous);
    if (delta < NETWORK_CHANGE_DOWNLINK_DELTA_MBPS) {
      return false;
    }
    if (previous <= 0 || next <= 0) {
      return true;
    }
    var ratioDelta = Math.abs(next / previous - 1);
    return ratioDelta >= NETWORK_CHANGE_DOWNLINK_RATIO_DELTA;
  }

  function shouldReportIndicator(indicatorKey, cooldownMs) {
    var key = sanitizeErrorKey(indicatorKey) || "health_indicator";
    var now = Date.now();
    var lastAt = Number(indicatorReportThrottle[key] || 0);
    var minimumCooldown = Math.max(1000, Number(cooldownMs) || HEALTH_EVENT_COOLDOWN_MS);
    if (lastAt && now - lastAt < minimumCooldown) {
      return false;
    }
    indicatorReportThrottle[key] = now;
    return true;
  }

  function reportClientIndicator(eventName, message, options) {
    var opts = options && typeof options === "object" ? options : {};
    var surface = String(opts.surface || getSurfaceTag() || "web").trim().toLowerCase();
    var key = String(opts.key || eventName || "health_indicator").trim().toLowerCase();
    var cooldownMs = Number(opts.cooldownMs) || HEALTH_EVENT_COOLDOWN_MS;
    if (!shouldReportIndicator(surface + "_" + key, cooldownMs)) {
      return Promise.resolve(null);
    }

    var tags = []
      .concat(Array.isArray(opts.tags) ? opts.tags : [])
      .concat(["health_indicator", "surface_" + surface, key]);

    var context = sanitizeErrorContext(opts.context || {});
    context.surface = surface;
    context.visibility = toBoundedString(document.visibilityState || "", 32);
    if (healthSessionInfo && healthSessionInfo.sessionId) {
      context.healthSessionId = toBoundedString(healthSessionInfo.sessionId, 128);
    }
    var networkSnapshot = getNetworkSnapshot();
    context.online = networkSnapshot.online;
    if (networkSnapshot.effectiveType) {
      context.effectiveType = networkSnapshot.effectiveType;
    }
    if (networkSnapshot.rtt > 0) {
      context.rttMs = Math.round(networkSnapshot.rtt);
    }
    if (networkSnapshot.downlink > 0) {
      context.downlinkMbps = Number(networkSnapshot.downlink.toFixed(2));
    }
    context.saveData = networkSnapshot.saveData;

    var errorName = toBoundedString(eventName || "ClientHealthIndicator", 120) || "ClientHealthIndicator";
    var indicatorMessage = toBoundedString(message, 1000) || "Client health indicator";
    var finalMessage = "[" + titleCaseSurface(surface) + "] " + indicatorMessage;

    return reportClientError(
      {
        name: errorName,
        message: finalMessage,
        stack: ""
      },
      {
        source: "frontend",
        severity: opts.severity || "warning",
        status: opts.status || "new",
        tags: tags,
        context: context,
        route: opts.route || "",
        page: opts.page || "",
        roomId: opts.roomId || "",
        roomPathId: opts.roomPathId || "",
        eventId: opts.eventId || ""
      }
    );
  }

  function stopHealthMonitorIntervals() {
    if (healthHeartbeatTimer) {
      clearInterval(healthHeartbeatTimer);
      healthHeartbeatTimer = 0;
    }
    if (lagMonitorTimer) {
      clearInterval(lagMonitorTimer);
      lagMonitorTimer = 0;
    }
    if (fpsMonitorAnimationFrame && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(fpsMonitorAnimationFrame);
      fpsMonitorAnimationFrame = 0;
    }
  }

  function installSessionHealthMonitor() {
    var surface = getSurfaceTag();
    var now = Date.now();
    var previousRecord = readHealthSessionRecord(surface);
    healthSessionInfo = {
      sessionId: randomId("health"),
      surface: surface,
      startedAt: now,
      lastHeartbeatAt: now,
      endedAt: 0
    };

    if (
      previousRecord &&
      previousRecord.sessionId &&
      !previousRecord.endedAt &&
      previousRecord.lastHeartbeatAt &&
      now - Number(previousRecord.lastHeartbeatAt) <= SESSION_RECOVERY_WINDOW_MS
    ) {
      reportClientIndicator(
        "ClientPossibleCrashRecovery",
        "Sesi sebelumnya berakhir tanpa shutdown normal (kemungkinan crash/reload).",
        {
          key: "possible_crash_recovery",
          severity: "warning",
          cooldownMs: 120000,
          tags: ["crash_signal"],
          context: {
            previousSessionId: toBoundedString(previousRecord.sessionId, 128),
            previousHeartbeatAgeMs: Math.max(0, now - Number(previousRecord.lastHeartbeatAt || now))
          }
        }
      );
    }

    writeHealthSessionRecord(surface, healthSessionInfo);
    if (healthHeartbeatTimer) {
      clearInterval(healthHeartbeatTimer);
    }
    healthHeartbeatTimer = setInterval(function () {
      if (!healthSessionInfo) {
        return;
      }
      healthSessionInfo.lastHeartbeatAt = Date.now();
      writeHealthSessionRecord(surface, healthSessionInfo);
    }, SESSION_HEARTBEAT_INTERVAL_MS);

    var markEnded = function () {
      if (!healthSessionInfo) {
        return;
      }
      healthSessionInfo.endedAt = Date.now();
      healthSessionInfo.lastHeartbeatAt = healthSessionInfo.endedAt;
      writeHealthSessionRecord(surface, healthSessionInfo);
    };

    window.addEventListener("beforeunload", function () {
      markEnded();
      stopHealthMonitorIntervals();
    });
    window.addEventListener("pagehide", function () {
      markEnded();
    });
  }

  function installNetworkHealthMonitor() {
    var previous = getNetworkSnapshot();
    var previousQuality = getNetworkQualityTier(previous);
    window.addEventListener("offline", function () {
      reportClientIndicator("ClientOffline", "Client offline. Sinkronisasi real-time dapat terputus.", {
        key: "offline",
        severity: "warning",
        cooldownMs: 20000,
        tags: ["network"]
      });
    });

    window.addEventListener("online", function () {
      reportClientIndicator("ClientOnline", "Client kembali online.", {
        key: "online",
        severity: "info",
        cooldownMs: 20000,
        tags: ["network"]
      });
    });

    var connection = null;
    try {
      connection =
        window.navigator &&
        (window.navigator.connection || window.navigator.mozConnection || window.navigator.webkitConnection);
    } catch (error) {
      connection = null;
    }

    if (connection && typeof connection.addEventListener === "function") {
      connection.addEventListener("change", function () {
        var next = getNetworkSnapshot();
        var nextQuality = getNetworkQualityTier(next);
        var previousRtt = Math.round(Number(previous.rtt) || 0);
        var nextRtt = Math.round(Number(next.rtt) || 0);
        var rttDelta = Math.abs(nextRtt - previousRtt);
        var previousDownlink = Number(previous.downlink) || 0;
        var nextDownlink = Number(next.downlink) || 0;
        var downlinkDelta = Math.abs(nextDownlink - previousDownlink);
        var changed =
          next.effectiveType !== previous.effectiveType ||
          next.saveData !== previous.saveData ||
          nextQuality !== previousQuality ||
          rttDelta >= NETWORK_CHANGE_RTT_DELTA_MS ||
          hasSignificantDownlinkShift(previousDownlink, nextDownlink);
        if (!changed) {
          return;
        }

        var severity = "info";
        if (nextQuality === "offline" || nextQuality === "poor") {
          severity = "warning";
        }
        reportClientIndicator("ClientNetworkChanged", "Karakteristik jaringan berubah.", {
          key: "network_changed",
          severity: severity,
          cooldownMs: NETWORK_CHANGE_COOLDOWN_MS,
          tags: ["network"],
          context: {
            previousEffectiveType: previous.effectiveType || "-",
            effectiveType: next.effectiveType || "-",
            previousRttMs: previousRtt,
            rttMs: nextRtt,
            rttDeltaMs: rttDelta,
            previousDownlinkMbps: Number(previousDownlink.toFixed(2)),
            downlinkMbps: Number(nextDownlink.toFixed(2)),
            downlinkDeltaMbps: Number(downlinkDelta.toFixed(2)),
            previousQuality: previousQuality,
            quality: nextQuality,
            saveData: next.saveData
          }
        });
        previous = next;
        previousQuality = nextQuality;
      });
    }
  }

  function installLagAndPerformanceMonitors() {
    var monitorStartedAt = Date.now();
    var visibilityReadyAt = monitorStartedAt + LAG_VISIBILITY_GRACE_MS;
    var lowFpsWarmupUntil = monitorStartedAt + LOW_FPS_MONITOR_WARMUP_MS;
    var expectedAt = Date.now() + LAG_MONITOR_INTERVAL_MS;
    var freezeDriftStreak = 0;
    var lagDriftStreak = 0;
    var lowFpsStreak = 0;

    function canEvaluatePerformance(nowMs) {
      if (document.hidden) {
        return false;
      }
      return nowMs >= visibilityReadyAt;
    }

    function resetLagDriftStreaks() {
      freezeDriftStreak = 0;
      lagDriftStreak = 0;
    }

    if (typeof document.addEventListener === "function") {
      document.addEventListener("visibilitychange", function () {
        var nowMs = Date.now();
        expectedAt = nowMs + LAG_MONITOR_INTERVAL_MS;
        if (document.hidden) {
          resetLagDriftStreaks();
          lowFpsStreak = 0;
          return;
        }
        visibilityReadyAt = nowMs + LAG_VISIBILITY_GRACE_MS;
        if (lowFpsWarmupUntil < visibilityReadyAt) {
          lowFpsWarmupUntil = visibilityReadyAt;
        }
        resetLagDriftStreaks();
        lowFpsStreak = 0;
      });
    }

    if (lagMonitorTimer) {
      clearInterval(lagMonitorTimer);
    }
    lagMonitorTimer = setInterval(function () {
      var now = Date.now();
      var drift = now - expectedAt;
      expectedAt = now + LAG_MONITOR_INTERVAL_MS;
      if (!canEvaluatePerformance(now)) {
        resetLagDriftStreaks();
        return;
      }
      if (drift >= LAG_FREEZE_DRIFT_MS) {
        freezeDriftStreak += 1;
        lagDriftStreak = 0;
        if (
          drift >= LAG_IMMEDIATE_FREEZE_DRIFT_MS ||
          freezeDriftStreak >= LAG_FREEZE_CONSECUTIVE_REQUIRED
        ) {
          reportClientIndicator("MainThreadFreeze", "Main thread freeze terdeteksi.", {
            key: "main_thread_freeze",
            severity: "error",
            cooldownMs: 20000,
            tags: ["performance", "lag"],
            context: {
              driftMs: Math.round(drift),
              streak: freezeDriftStreak
            }
          });
        }
        return;
      }
      freezeDriftStreak = 0;
      if (drift >= LAG_WARN_DRIFT_MS) {
        lagDriftStreak += 1;
        if (lagDriftStreak < LAG_WARN_CONSECUTIVE_REQUIRED) {
          return;
        }
        reportClientIndicator("EventLoopLag", "Event loop delay melebihi ambang normal.", {
          key: "event_loop_lag",
          severity: "warning",
          cooldownMs: 45000,
          tags: ["performance", "lag"],
          context: {
            driftMs: Math.round(drift),
            streak: lagDriftStreak
          }
        });
        return;
      }
      lagDriftStreak = 0;
    }, LAG_MONITOR_INTERVAL_MS);

    var supportsLongTask = false;
    try {
      supportsLongTask =
        typeof window.PerformanceObserver === "function" &&
        typeof window.PerformanceObserver.supportedEntryTypes !== "undefined" &&
        window.PerformanceObserver.supportedEntryTypes.indexOf("longtask") >= 0;
    } catch (error) {
      supportsLongTask = false;
    }

    if (supportsLongTask) {
      try {
        var observer = new window.PerformanceObserver(function (list) {
          var entries = list && typeof list.getEntries === "function" ? list.getEntries() : [];
          for (var index = 0; index < entries.length; index += 1) {
            if (!canEvaluatePerformance(Date.now())) {
              continue;
            }
            var entry = entries[index];
            var duration = Number(entry && entry.duration) || 0;
            if (duration < LAG_WARN_DRIFT_MS) {
              continue;
            }
            var severe = duration >= LAG_FREEZE_DRIFT_MS;
            reportClientIndicator(
              severe ? "LongTaskSevere" : "LongTaskDetected",
              severe ? "Long task berat terdeteksi." : "Long task terdeteksi.",
              {
                key: severe ? "long_task_severe" : "long_task_warning",
                severity: severe ? "error" : "warning",
                cooldownMs: severe ? 20000 : 45000,
                tags: ["performance", "long_task", "lag"],
                context: {
                  durationMs: Math.round(duration),
                  startTimeMs: Math.round(Number(entry && entry.startTime) || 0),
                  entryName: toBoundedString(entry && entry.name, 80)
                }
              }
            );
          }
        });
        observer.observe({ entryTypes: ["longtask"] });
      } catch (error) {
        // no-op
      }
    }

    if (typeof window.requestAnimationFrame === "function") {
      var lastFrameAt = 0;
      var sampleStartedAt = 0;
      var sampleFrameCount = 0;
      var sampleFrameDurationTotal = 0;
      var sampleMaxFrameDuration = 0;
      var surface = getSurfaceTag();
      var fpsThreshold = surface === "display" ? LOW_FPS_DISPLAY_THRESHOLD : LOW_FPS_ADMIN_THRESHOLD;

      var step = function (frameAt) {
        if (!sampleStartedAt) {
          sampleStartedAt = frameAt;
          lastFrameAt = frameAt;
          fpsMonitorAnimationFrame = window.requestAnimationFrame(step);
          return;
        }
        var delta = Math.max(0, frameAt - lastFrameAt);
        lastFrameAt = frameAt;

        if (!document.hidden) {
          sampleFrameCount += 1;
          sampleFrameDurationTotal += delta;
          if (delta > sampleMaxFrameDuration) {
            sampleMaxFrameDuration = delta;
          }
        }

        if (frameAt - sampleStartedAt >= LOW_FPS_SAMPLE_WINDOW_MS) {
          var nowMs = Date.now();
          var canEvaluateFps =
            !document.hidden &&
            nowMs >= visibilityReadyAt &&
            nowMs >= lowFpsWarmupUntil &&
            sampleFrameCount >= LOW_FPS_SAMPLE_MIN_FRAMES;
          if (canEvaluateFps) {
            var avgFrameDuration = sampleFrameDurationTotal / sampleFrameCount;
            var avgFps = avgFrameDuration > 0 ? 1000 / avgFrameDuration : 0;
            if (avgFps > 0 && avgFps < fpsThreshold) {
              lowFpsStreak += 1;
              if (lowFpsStreak >= LOW_FPS_CONSECUTIVE_WINDOWS_REQUIRED) {
                reportClientIndicator("LowFpsDetected", "Frame rate menurun di bawah ambang ideal.", {
                  key: "low_fps",
                  severity: "warning",
                  cooldownMs: 60000,
                  tags: ["performance", "fps", "lag"],
                  context: {
                    avgFps: Number(avgFps.toFixed(2)),
                    maxFrameDurationMs: Math.round(sampleMaxFrameDuration),
                    sampleFrames: sampleFrameCount,
                    streak: lowFpsStreak
                  }
                });
              }
            } else {
              lowFpsStreak = 0;
            }
          } else if (document.hidden || nowMs < visibilityReadyAt || nowMs < lowFpsWarmupUntil) {
            lowFpsStreak = 0;
          }
          sampleStartedAt = frameAt;
          sampleFrameCount = 0;
          sampleFrameDurationTotal = 0;
          sampleMaxFrameDuration = 0;
        }

        fpsMonitorAnimationFrame = window.requestAnimationFrame(step);
      };
      fpsMonitorAnimationFrame = window.requestAnimationFrame(step);
    }
  }

  function parseErrorInput(errorLike) {
    if (errorLike instanceof Error) {
      return {
        errorName: toBoundedString(errorLike.name, 120),
        message: toBoundedString(errorLike.message, 1000),
        stack: toBoundedText(errorLike.stack, 12000)
      };
    }
    if (typeof errorLike === "string") {
      return {
        errorName: "",
        message: toBoundedString(errorLike, 1000),
        stack: ""
      };
    }
    if (errorLike && typeof errorLike === "object") {
      return {
        errorName: toBoundedString(errorLike.name || errorLike.errorName, 120),
        message: toBoundedString(errorLike.message || errorLike.error || errorLike.reason, 1000),
        stack: toBoundedText(errorLike.stack, 12000)
      };
    }
    return {
      errorName: "",
      message: "",
      stack: ""
    };
  }

  function buildClientErrorPayload(errorLike, options) {
    var opts = options && typeof options === "object" ? options : {};
    var parsedError = parseErrorInput(errorLike);
    if (!parsedError.errorName && !parsedError.message && !parsedError.stack) {
      return null;
    }

    var locationHref = "";
    var routePath = "";
    try {
      locationHref = toBoundedString(window.location.href, 500);
      routePath = toBoundedString(window.location.pathname, 300);
    } catch (error) {
      locationHref = "";
      routePath = "";
    }

    var userAgent = "";
    var platform = "";
    try {
      userAgent =
        window.navigator && typeof window.navigator.userAgent === "string"
          ? toBoundedString(window.navigator.userAgent, 500)
          : "";
      if (
        window.navigator &&
        window.navigator.userAgentData &&
        typeof window.navigator.userAgentData.platform === "string"
      ) {
        platform = toBoundedString(window.navigator.userAgentData.platform, 120);
      } else if (window.navigator && typeof window.navigator.platform === "string") {
        platform = toBoundedString(window.navigator.platform, 120);
      }
    } catch (error) {
      userAgent = "";
      platform = "";
    }

    var mergedTags = []
      .concat(Array.isArray(opts.tags) ? opts.tags : [])
      .concat(["client", getSurfaceTag()]);
    var contextPayload = sanitizeErrorContext(opts.context || opts.metadata);
    var payload = {
      source: normalizeErrorSource(opts.source || "frontend"),
      severity: normalizeErrorSeverity(opts.severity || "error"),
      status: normalizeErrorStatus(opts.status || "new"),
      errorName: parsedError.errorName,
      message: parsedError.message,
      stack: parsedError.stack,
      route: normalizeTelemetryRoute(opts.route || routePath),
      page: normalizeTelemetryPage(opts.page || locationHref),
      release: toBoundedString(
        opts.release || window.WheelAppVersion || window.WheelVersion || "",
        120
      ),
      platform: toBoundedString(opts.platform || platform, 120),
      userAgent: toBoundedString(opts.userAgent || userAgent, 500),
      sessionId: toBoundedString(opts.sessionId, 128),
      roomId: toBoundedString(opts.roomId, 128),
      roomPathId: toBoundedString(opts.roomPathId, 160),
      eventId: toBoundedString(opts.eventId, 128),
      userId: toBoundedString(opts.userId, 128),
      anonymousId: toBoundedString(opts.anonymousId, 128),
      tags: sanitizeErrorTags(mergedTags),
      context: contextPayload,
      occurredAt: Date.now()
    };
    var providedFingerprint = toBoundedString(opts.fingerprint, 128).toLowerCase();
    payload.fingerprint = providedFingerprint || createClientFingerprint(payload);
    return payload;
  }

  function sendErrorReportPayload(payload) {
    var endpointUrl = getErrorReportEndpointUrl();
    if (!endpointUrl || typeof window.fetch !== "function") {
      return Promise.resolve(null);
    }
    return window
      .fetch(endpointUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        mode: "cors",
        keepalive: true,
        body: JSON.stringify(payload)
      })
      .then(function (response) {
        if (!response || !response.ok) {
          return null;
        }
        return response
          .json()
          .then(function (body) {
            return body;
          })
          .catch(function () {
            return null;
          });
      })
      .catch(function () {
        return null;
      });
  }

  function reportClientError(errorLike, options) {
    var payload = buildClientErrorPayload(errorLike, options);
    if (!payload) {
      return Promise.resolve(null);
    }
    if (!shouldReportFingerprint(payload.fingerprint)) {
      return Promise.resolve(null);
    }
    return sendErrorReportPayload(payload);
  }

  function parseUnhandledRejectionReason(reason) {
    if (reason instanceof Error) {
      return reason;
    }
    if (typeof reason === "string") {
      return {
        name: "UnhandledRejection",
        message: reason,
        stack: ""
      };
    }
    if (reason && typeof reason === "object") {
      var objectMessage = toBoundedString(reason.message || reason.error || reason.reason, 1000);
      return {
        name: toBoundedString(reason.name || "UnhandledRejection", 120),
        message: objectMessage || "Unhandled promise rejection",
        stack: toBoundedText(reason.stack, 12000)
      };
    }
    return {
      name: "UnhandledRejection",
      message: "Unhandled promise rejection",
      stack: ""
    };
  }

  function installGlobalErrorHandlers() {
    if (globalErrorHandlersInstalled || typeof window.addEventListener !== "function") {
      return;
    }
    globalErrorHandlersInstalled = true;

    window.addEventListener("error", function (event) {
      var target = event && event.target ? event.target : null;
      var isResourceError = target && target !== window;
      if (isResourceError) {
        var targetTag = toBoundedString(target.tagName, 40).toLowerCase();
        var resourceUrl = toBoundedString(
          target.src || target.href || target.currentSrc || "",
          500
        );
        reportClientIndicator("ResourceLoadError", "Resource gagal dimuat.", {
          key: "resource_load_error",
          severity: "warning",
          cooldownMs: 20000,
          tags: ["resource_error"],
          context: {
            tagName: targetTag || "-",
            resourceUrl: resourceUrl || "-"
          }
        });
        return;
      }

      var fallbackError = {
        name: "WindowError",
        message: event && event.message ? event.message : "Unhandled window error",
        stack: ""
      };
      var errorInput = event && event.error ? event.error : fallbackError;
      var errorContext = {};
      if (event && event.filename) {
        errorContext.filename = toBoundedString(event.filename, 220);
      }
      if (event && typeof event.lineno === "number" && event.lineno > 0) {
        errorContext.lineno = event.lineno;
      }
      if (event && typeof event.colno === "number" && event.colno > 0) {
        errorContext.colno = event.colno;
      }
      reportClientError(errorInput, {
        source: "frontend",
        severity: "error",
        tags: ["global_error", "runtime_crash_signal"],
        context: errorContext
      });
    });

    window.addEventListener("unhandledrejection", function (event) {
      reportClientError(parseUnhandledRejectionReason(event && event.reason), {
        source: "frontend",
        severity: "error",
        tags: ["unhandled_rejection", "runtime_crash_signal"]
      });
    });
  }

  function installClientHealthMonitors() {
    if (healthMonitorsInstalled) {
      return;
    }
    healthMonitorsInstalled = true;

    var surface = getSurfaceTag();
    if (surface !== "admin" && surface !== "display") {
      return;
    }

    installSessionHealthMonitor();
    installNetworkHealthMonitor();
    installLagAndPerformanceMonitors();
  }

  function createRoomRef(roomId, roomAccessKey) {
    var db = getFirebaseDatabase();
    if (!db) {
      return null;
    }
    var roomPathId = composeRoomPathId(roomId, roomAccessKey);
    if (!roomPathId) {
      return null;
    }
    return db.ref("wheelRooms/" + roomPathId);
  }

  function getPaletteOrDefault(key) {
    if (typeof key === "string" && SLICE_PALETTES[key]) {
      return SLICE_PALETTES[key];
    }
    return SLICE_PALETTES[DEFAULT_PALETTE_KEY];
  }

  function normalizePaletteKey(key) {
    if (typeof key === "string" && SLICE_PALETTES[key]) {
      return key;
    }
    return DEFAULT_PALETTE_KEY;
  }

  function getPaletteEntries() {
    return Object.keys(SLICE_PALETTES).map(function (key) {
      return {
        key: key,
        label: SLICE_PALETTES[key].label,
        colors: SLICE_PALETTES[key].colors.slice()
      };
    });
  }

  installGlobalErrorHandlers();
  installClientHealthMonitors();

  window.WheelCommon = {
    TAU: TAU,
    CHANNEL_NAME: CHANNEL_NAME,
    DEFAULT_ROOM_ID: DEFAULT_ROOM_ID,
    DEFAULT_PALETTE_KEY: DEFAULT_PALETTE_KEY,
    SLICE_PALETTES: SLICE_PALETTES,
    secureUnitRandom: secureUnitRandom,
    randomRange: randomRange,
    randomSign: randomSign,
    normalizeAngle: normalizeAngle,
    clamp: clamp,
    randomId: randomId,
    getOrCreateClientIdentity: getOrCreateClientIdentity,
    createChannel: createChannel,
    sanitizeRoomId: sanitizeRoomId,
    sanitizeRoomAccessKey: sanitizeRoomAccessKey,
    isValidRoomAccessKey: isValidRoomAccessKey,
    getRoomIdFromUrl: getRoomIdFromUrl,
    getRoomAccessKeyFromUrl: getRoomAccessKeyFromUrl,
    generateRoomAccessKey: generateRoomAccessKey,
    composeRoomPathId: composeRoomPathId,
    buildPageUrl: buildPageUrl,
    getFirebaseConfig: getFirebaseConfig,
    getFirebaseApp: getFirebaseApp,
    getFirebaseDatabase: getFirebaseDatabase,
    getFirebaseAuth: getFirebaseAuth,
    getFunctionsRegion: getFunctionsRegion,
    ensureAnonymousAuth: ensureAnonymousAuth,
    getErrorReportEndpointUrl: getErrorReportEndpointUrl,
    reportClientError: reportClientError,
    reportClientIndicator: reportClientIndicator,
    installGlobalErrorHandlers: installGlobalErrorHandlers,
    installClientHealthMonitors: installClientHealthMonitors,
    createRoomRef: createRoomRef,
    getPaletteOrDefault: getPaletteOrDefault,
    normalizePaletteKey: normalizePaletteKey,
    getPaletteEntries: getPaletteEntries
  };
})();
