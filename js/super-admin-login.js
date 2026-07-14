(function () {
  "use strict";

  var SESSION_STORAGE_KEY = "wheel_super_admin_session_token_v2";
  var DEFAULT_FUNCTIONS_REGION = "asia-southeast2";
  var CREATE_SESSION_FUNCTION_NAME = "createSuperAdminSession";
  var PIN_DIGITS = 4;
  var AUTH_DEBUG_ENABLED = /(?:\?|&)authdebug=1(?:&|$)/i.test(String(window.location.search || ""));
  var ADMIN_CANONICAL_ORIGIN = "https://wheel.krsnavisual.com";
  var ADMIN_ALIAS_HOSTS = {
    "krsnavisual.com": true,
    "www.krsnavisual.com": true
  };

  var state = {
    firebaseAuth: null,
    firebaseUser: null,
    isLoading: false,
    isVerifyingPin: false,
    isGoogleSignInInProgress: false,
    googleRetryArmed: false,
    googleRetryHandler: null
  };

  var elements = {};

  function byId(id) {
    return document.getElementById(id);
  }

  function authDebugLog(message, payload) {
    if (!AUTH_DEBUG_ENABLED || !window.console || typeof window.console.info !== "function") {
      return;
    }
    if (arguments.length > 1) {
      window.console.info("[wheel-super-admin-auth]", message, payload);
      return;
    }
    window.console.info("[wheel-super-admin-auth]", message);
  }

  function mapLegacyAdminPathname(pathname) {
    var rawPathname = String(pathname || "/");
    var legacyBasePath = "/wheel-o-anything";
    if (rawPathname === legacyBasePath || rawPathname === legacyBasePath + "/") {
      return "/";
    }
    if (rawPathname.indexOf(legacyBasePath + "/") === 0) {
      var mappedPath = rawPathname.slice(legacyBasePath.length);
      return mappedPath || "/";
    }
    return rawPathname;
  }

  function redirectToCanonicalAdminOriginIfNeeded() {
    if (window.location.protocol === "file:") {
      return false;
    }
    var hostname = String(window.location.hostname || "").trim().toLowerCase();
    if (!hostname || !ADMIN_ALIAS_HOSTS[hostname]) {
      return false;
    }
    var targetUrl =
      ADMIN_CANONICAL_ORIGIN +
      mapLegacyAdminPathname(window.location.pathname) +
      String(window.location.search || "") +
      String(window.location.hash || "");
    window.location.replace(targetUrl);
    return true;
  }

  function setStatus(message, tone) {
    var text = String(message == null ? "" : message).trim();
    var normalizedTone = String(tone == null ? "" : tone).trim().toLowerCase() || "warn";
    elements.loginStatus.className = "login-status";
    elements.loginStatus.classList.add(normalizedTone);
    elements.loginStatus.textContent = text || "-";
  }

  function sanitizeDigits(value) {
    return String(value == null ? "" : value).replace(/[^0-9]/g, "");
  }

  function isPinValid(pin) {
    return /^[0-9]{4}$/.test(String(pin == null ? "" : pin).trim());
  }

  function getPinInputs() {
    return [
      elements.pinDigit1,
      elements.pinDigit2,
      elements.pinDigit3,
      elements.pinDigit4
    ];
  }

  function setPinVisible(visible) {
    elements.pinField.hidden = !Boolean(visible);
  }

  function setPinInputsDisabled(disabled) {
    var inputs = getPinInputs();
    var isDisabled = Boolean(disabled);
    for (var index = 0; index < inputs.length; index += 1) {
      inputs[index].disabled = isDisabled;
    }
  }

  function focusPinInput(index) {
    var inputs = getPinInputs();
    if (index < 0 || index >= inputs.length) {
      return;
    }
    inputs[index].focus();
    inputs[index].select();
  }

  function clearPinInputs(shouldFocus) {
    var inputs = getPinInputs();
    for (var index = 0; index < inputs.length; index += 1) {
      inputs[index].value = "";
    }
    if (shouldFocus) {
      focusPinInput(0);
    }
  }

  function getPinValue() {
    var inputs = getPinInputs();
    var digits = [];
    for (var index = 0; index < inputs.length; index += 1) {
      digits.push(String(inputs[index].value || "").trim());
    }
    return digits.join("");
  }

  function fillPinFromString(rawValue, startIndex) {
    var digits = sanitizeDigits(rawValue);
    if (!digits) {
      return;
    }
    var inputs = getPinInputs();
    var index = Math.max(0, Math.min(PIN_DIGITS - 1, Number(startIndex) || 0));
    for (var cursor = 0; cursor < digits.length && index < inputs.length; cursor += 1, index += 1) {
      inputs[index].value = digits.charAt(cursor);
    }
    if (index < inputs.length) {
      focusPinInput(index);
    } else {
      focusPinInput(inputs.length - 1);
    }
  }

  function updatePinState() {
    var shouldShowPin = Boolean(state.firebaseUser);
    var shouldDisablePin = !shouldShowPin || state.isLoading || state.isVerifyingPin;
    setPinVisible(shouldShowPin);
    setPinInputsDisabled(shouldDisablePin);
  }

  function updateAuthIdentity() {
    var userEmail =
      state.firebaseUser && typeof state.firebaseUser.email === "string"
        ? String(state.firebaseUser.email).trim()
        : "";

    if (!userEmail) {
      elements.authIdentityInput.value = "Belum login Google";
      return;
    }

    elements.authIdentityInput.value = userEmail;
  }

  function setLoading(loading) {
    state.isLoading = Boolean(loading);
    updatePinState();
  }

  function getFirebaseConfig() {
    if (!window.WheelFirebaseConfig || typeof window.WheelFirebaseConfig !== "object") {
      return null;
    }
    return window.WheelFirebaseConfig;
  }

  function cloneFirebaseConfig(config) {
    var result = {};
    var keys = Object.keys(config || {});
    for (var index = 0; index < keys.length; index += 1) {
      var key = keys[index];
      result[key] = config[key];
    }
    return result;
  }

  function getRuntimeFirebaseConfig() {
    var config = getFirebaseConfig();
    if (!config) {
      return null;
    }
    return cloneFirebaseConfig(config);
  }

  function getFunctionsRegion() {
    var config = getFirebaseConfig();
    if (!config) {
      return DEFAULT_FUNCTIONS_REGION;
    }
    var configuredRegion =
      typeof config.functionsRegion === "string"
        ? String(config.functionsRegion).trim().toLowerCase()
        : "";
    return configuredRegion || DEFAULT_FUNCTIONS_REGION;
  }

  function getFunctionUrl(functionName, overrideKey) {
    var config = getFirebaseConfig();
    if (!config) {
      return "";
    }
    var overrideValue =
      typeof config[overrideKey] === "string" ? String(config[overrideKey]).trim() : "";
    if (overrideValue) {
      return overrideValue;
    }
    var projectId = typeof config.projectId === "string" ? String(config.projectId).trim() : "";
    if (!projectId) {
      return "";
    }
    return "https://" + getFunctionsRegion() + "-" + projectId + ".cloudfunctions.net/" + functionName;
  }

  function getCreateSessionEndpoint() {
    return getFunctionUrl(CREATE_SESSION_FUNCTION_NAME, "superAdminCreateSessionUrl");
  }

  function getDashboardUrl() {
    if (window.location.protocol === "file:") {
      return "./super-admin-dashboard.html";
    }
    return "/super-admin/dashboard";
  }

  function persistSessionToken(token) {
    var text = String(token == null ? "" : token).trim();
    if (text) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, text);
      return;
    }
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }

  function getSavedSessionToken() {
    return String(sessionStorage.getItem(SESSION_STORAGE_KEY) || "").trim();
  }

  function disarmGoogleRetry() {
    if (!state.googleRetryArmed || !state.googleRetryHandler) {
      state.googleRetryArmed = false;
      state.googleRetryHandler = null;
      return;
    }
    window.removeEventListener("pointerdown", state.googleRetryHandler, true);
    window.removeEventListener("keydown", state.googleRetryHandler, true);
    state.googleRetryArmed = false;
    state.googleRetryHandler = null;
  }

  function armGoogleRetry() {
    if (state.googleRetryArmed) {
      return;
    }
    state.googleRetryArmed = true;
    state.googleRetryHandler = function () {
      disarmGoogleRetry();
      startGoogleSignIn();
    };
    window.addEventListener("pointerdown", state.googleRetryHandler, true);
    window.addEventListener("keydown", state.googleRetryHandler, true);
  }

  async function parseJsonResponse(response) {
    var jsonBody = null;
    try {
      jsonBody = await response.json();
    } catch (error) {
      jsonBody = null;
    }
    if (!response.ok || !jsonBody || jsonBody.ok !== true) {
      var message =
        (jsonBody && jsonBody.message) ||
        (jsonBody && jsonBody.error) ||
        ("Request gagal (" + response.status + ")");
      var rejection = new Error(message);
      rejection.statusCode = response.status;
      throw rejection;
    }
    return jsonBody;
  }

  async function startGoogleSignIn() {
    if (!state.firebaseAuth || state.firebaseUser || state.isGoogleSignInInProgress) {
      return;
    }

    state.isGoogleSignInInProgress = true;
    disarmGoogleRetry();
    authDebugLog("startGoogleSignIn", { mode: "popup" });
    try {
      var provider = new window.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      setStatus("Membuka popup login Google...", "warn");
      authDebugLog("signInWithPopup");
      await state.firebaseAuth.signInWithPopup(provider);
    } catch (error) {
      var code = String(error && error.code ? error.code : "").toLowerCase();
      authDebugLog("signInWithPopup failed", {
        code: code || "unknown",
        message: error && error.message ? String(error.message) : ""
      });

      if (code === "auth/popup-closed-by-user") {
        setStatus("Popup login ditutup. Ketuk area halaman untuk coba lagi.", "warn");
      } else if (code === "auth/popup-blocked") {
        setStatus("Popup diblok browser. Izinkan popup lalu ketuk area halaman untuk lanjut.", "error");
      } else if (code === "auth/unauthorized-domain") {
        setStatus(
          "Domain belum terdaftar di Google Auth. Tambahkan domain ini di Firebase Authentication > Authorized domains.",
          "error"
        );
      } else {
        setStatus(error && error.message ? error.message : "Gagal login Google.", "error");
      }
      armGoogleRetry();
    } finally {
      state.isGoogleSignInInProgress = false;
    }
  }

  function handleAuthStateChanged(user) {
    state.firebaseUser = user || null;
    authDebugLog("onAuthStateChanged", {
      hasUser: Boolean(state.firebaseUser),
      uid: state.firebaseUser && state.firebaseUser.uid ? String(state.firebaseUser.uid) : "",
      email:
        state.firebaseUser && typeof state.firebaseUser.email === "string"
          ? String(state.firebaseUser.email)
          : ""
    });
    updateAuthIdentity();
    updatePinState();

    if (state.firebaseUser) {
      disarmGoogleRetry();
      setStatus("Akun Google terdeteksi. Masukkan PIN 4 digit.", "warn");
      focusPinInput(0);
      return;
    }

    clearPinInputs(false);
    if (!state.googleRetryArmed) {
      armGoogleRetry();
    }
    if (state.isGoogleSignInInProgress) {
      setStatus("Membuka popup login Google...", "warn");
      return;
    }
    setStatus("Ketuk area halaman untuk login Google via popup.", "warn");
  }

  function initializeFirebaseAuth() {
    var config = getRuntimeFirebaseConfig();
    var firebaseGlobal = window.firebase;
    if (!config || !firebaseGlobal || typeof firebaseGlobal.initializeApp !== "function") {
      setStatus("Firebase Auth belum tersedia. Pastikan config dan script auth sudah termuat.", "error");
      return;
    }

    var app;
    if (firebaseGlobal.apps && firebaseGlobal.apps.length) {
      app = firebaseGlobal.app();
    } else {
      app = firebaseGlobal.initializeApp(config);
    }

    state.firebaseAuth = app.auth();
    authDebugLog("initializeFirebaseAuth", {
      host: String(window.location.host || ""),
      authDomain: typeof config.authDomain === "string" ? String(config.authDomain) : ""
    });
    state.firebaseAuth
      .setPersistence(window.firebase.auth.Auth.Persistence.LOCAL)
      .catch(function (error) {
        console.warn("setPersistence LOCAL gagal:", error && error.message ? error.message : error);
      });

    state.firebaseAuth.onAuthStateChanged(handleAuthStateChanged);
  }

  function tryAutoVerifyPin() {
    if (
      state.isLoading ||
      state.isVerifyingPin ||
      !state.firebaseUser
    ) {
      return;
    }

    var pin = getPinValue();
    if (!isPinValid(pin)) {
      return;
    }

    verifyPinAndLogin(pin);
  }

  function onPinInput(event) {
    var input = event.target;
    var index = Number(input.getAttribute("data-index"));
    if (!Number.isFinite(index) || index < 0 || index >= PIN_DIGITS) {
      return;
    }

    var digits = sanitizeDigits(input.value);
    if (!digits) {
      input.value = "";
      return;
    }

    input.value = digits.charAt(0);
    if (digits.length > 1) {
      fillPinFromString(digits.slice(1), index + 1);
    } else if (index < PIN_DIGITS - 1) {
      focusPinInput(index + 1);
    }

    tryAutoVerifyPin();
  }

  function onPinKeyDown(event) {
    var input = event.target;
    var index = Number(input.getAttribute("data-index"));
    if (!Number.isFinite(index) || index < 0 || index >= PIN_DIGITS) {
      return;
    }

    if (event.key === "Backspace") {
      event.preventDefault();
      if (input.value) {
        input.value = "";
        return;
      }
      if (index > 0) {
        var inputs = getPinInputs();
        inputs[index - 1].value = "";
        focusPinInput(index - 1);
      }
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (index > 0) {
        focusPinInput(index - 1);
      }
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (index < PIN_DIGITS - 1) {
        focusPinInput(index + 1);
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      tryAutoVerifyPin();
      return;
    }

    if (event.key.length === 1 && !/[0-9]/.test(event.key)) {
      event.preventDefault();
    }
  }

  function onPinPaste(event) {
    event.preventDefault();
    var index = Number(event.target.getAttribute("data-index"));
    if (!Number.isFinite(index) || index < 0 || index >= PIN_DIGITS) {
      index = 0;
    }

    var text =
      (event.clipboardData && event.clipboardData.getData("text")) ||
      (window.clipboardData && window.clipboardData.getData("Text")) ||
      "";

    var inputs = getPinInputs();
    for (var cursor = index; cursor < inputs.length; cursor += 1) {
      inputs[cursor].value = "";
    }

    fillPinFromString(text, index);
    tryAutoVerifyPin();
  }

  async function verifyPinAndLogin(pinValue) {
    if (!state.firebaseUser) {
      setStatus("Akun Google belum terdeteksi.", "warn");
      return;
    }
    if (state.isVerifyingPin) {
      return;
    }

    var pin = String(pinValue == null ? getPinValue() : pinValue).trim();
    if (!isPinValid(pin)) {
      return;
    }

    var endpoint = getCreateSessionEndpoint();
    if (!endpoint) {
      setStatus("Endpoint create session tidak tersedia.", "error");
      return;
    }

    state.isVerifyingPin = true;
    setLoading(true);

    try {
      var idToken = await state.firebaseUser.getIdToken(true);
      var response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        mode: "cors",
        body: JSON.stringify({
          idToken: idToken,
          pin: pin
        })
      });
      var body = await parseJsonResponse(response);
      if (!body.sessionToken) {
        throw new Error("Session token tidak diterima dari server.");
      }

      persistSessionToken(String(body.sessionToken));
      setStatus("Verifikasi berhasil. Mengarahkan ke dashboard...", "ok");
      clearPinInputs(false);
      window.location.replace(getDashboardUrl());
    } catch (error) {
      var statusCode = Number(error && error.statusCode);
      if (statusCode === 401) {
        setStatus(error && error.message ? error.message : "PIN atau akun tidak valid.", "error");
      } else {
        setStatus(error && error.message ? error.message : "Gagal verifikasi PIN.", "error");
      }
      clearPinInputs(true);
    } finally {
      state.isVerifyingPin = false;
      setLoading(false);
    }
  }

  function bindEvents() {
    var pinInputs = getPinInputs();
    for (var index = 0; index < pinInputs.length; index += 1) {
      pinInputs[index].addEventListener("input", onPinInput);
      pinInputs[index].addEventListener("keydown", onPinKeyDown);
      pinInputs[index].addEventListener("paste", onPinPaste);
    }
  }

  function captureElements() {
    elements.authIdentityInput = byId("authIdentityInput");
    elements.pinField = byId("pinField");
    elements.pinDigit1 = byId("pinDigit1");
    elements.pinDigit2 = byId("pinDigit2");
    elements.pinDigit3 = byId("pinDigit3");
    elements.pinDigit4 = byId("pinDigit4");
    elements.loginStatus = byId("loginStatus");
  }

  function initialize() {
    if (redirectToCanonicalAdminOriginIfNeeded()) {
      return;
    }
    captureElements();
    bindEvents();

    var savedSessionToken = getSavedSessionToken();
    if (savedSessionToken) {
      window.location.replace(getDashboardUrl());
      return;
    }

    setStatus("Memeriksa akun Google...", "warn");
    updateAuthIdentity();
    updatePinState();
    initializeFirebaseAuth();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
