(function () {
  "use strict";

  var TAU = Math.PI * 2;
  var CHANNEL_NAME = "wheel-o-anything-v1";
  var DEFAULT_ROOM_ID = "";
  var ROOM_ACCESS_KEY_PARAM = "key";
  var AUTH_BACKOFF_STORAGE_PREFIX = "wheel-anon-auth-backoff-v1:";
  var AUTH_BACKOFF_MS = 24 * 60 * 60 * 1000;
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

  function createChannel(name) {
    if (!("BroadcastChannel" in window)) {
      return null;
    }
    return new BroadcastChannel(name);
  }

  function sanitizeRoomId(value) {
    var text = String(value == null ? "" : value).trim().toLowerCase();
    text = text.replace(/[^a-z0-9_-]+/g, "-");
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

  function getFirebaseConfig() {
    var config = window.WheelFirebaseConfig;
    if (!config || typeof config !== "object") {
      return null;
    }
    var requiredKeys = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
    for (var i = 0; i < requiredKeys.length; i += 1) {
      var key = requiredKeys[i];
      var value = String(config[key] == null ? "" : config[key]).trim();
      if (!value || /^your[-_ ]/i.test(value)) {
        return null;
      }
    }
    return config;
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

  var authInitPromise = null;
  function ensureAnonymousAuth(options) {
    var opts = options && typeof options === "object" ? options : {};
    var optional = Boolean(opts.optional);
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
    authInitPromise = auth
      .signInAnonymously()
      .then(function (credential) {
        writeAuthBackoffUntil(0);
        return credential && credential.user ? credential.user : auth.currentUser || null;
      })
      .catch(function (error) {
        authInitPromise = null;
        if (shouldBackoffAnonymousAuth(error)) {
          writeAuthBackoffUntil(Date.now() + AUTH_BACKOFF_MS);
          if (optional) {
            return null;
          }
        }
        throw error;
      });
    return authInitPromise;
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
    ensureAnonymousAuth: ensureAnonymousAuth,
    createRoomRef: createRoomRef,
    getPaletteOrDefault: getPaletteOrDefault,
    normalizePaletteKey: normalizePaletteKey,
    getPaletteEntries: getPaletteEntries
  };
})();
