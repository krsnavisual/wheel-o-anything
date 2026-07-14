(function () {
  "use strict";

  var common = window.WheelCommon;
  if (!common) {
    return;
  }

  var POINTER_ANGLE = 0;
  var DEFAULT_TEXT_COLOR = "#000000";
  var WINNER_OUT_ANIMATION_MS = 620;
  var WINNER_REVEAL_DELAY_MS = 700;
  var WINNER_ZOOM_REVEAL_DELAY_MS = 1800;
  var WINNER_ZOOM_IN_MS = 760;
  var WINNER_ZOOM_HOLD_MS = 1250;
  var WINNER_ZOOM_OUT_MS = 520;
  var WINNER_ZOOM_SLOWDOWN_SPEED_WINDOW = 16;
  var WINNER_ZOOM_MAX_SCALE = 8;
  var WINNER_HIGHLIGHT_IN_MS = 360;
  var WINNER_HIGHLIGHT_PULSE_IN_HZ = 26;
  var WINNER_HIGHLIGHT_BASE_ALPHA = 0.72;
  var WINNER_PARTICLE_COUNT = 58;
  var WINNER_PARTICLE_MIN_LIFE_MS = 560;
  var WINNER_PARTICLE_MAX_LIFE_MS = 980;
  var WINNER_PARTICLE_GLOW_MS = 160;
  var SPIN_SABER_FADE_IN_MS = 960;
  var SPIN_SABER_FADE_OUT_MS = 2200;
  var SPIN_SABER_PULSE_MIN = 0.62;
  var SPIN_SABER_PULSE_MAX = 1;
  var SPIN_SABER_PULSE_HOLD_MIN_MS = 80;
  var SPIN_SABER_PULSE_HOLD_MAX_MS = 240;
  var SPIN_SABER_PULSE_SMOOTH_MS = 130;
  var SPIN_SABER_FADE_OUT_SPEED_WINDOW = 16;
  var SPIN_TICK_MIN_INTERVAL_MS = 28;
  var SPIN_TICK_GAIN_MULTIPLIER = 2.2;
  var WINNER_REVEAL_GAIN_MULTIPLIER = 2.0;
  var SPIN_RESULT_MIN_WRITE_INTERVAL_MS = 220;
  var WHEEL_FONT_FAMILY = "\"Roboto\", \"Segoe UI\", sans-serif";
  var WHEEL_OUTLINE_COLOR = "#3a3f47";
  var ACTIVE_RENDERER_NODE_KEY = "activeRenderer";
  var ACTIVE_RENDERER_STALE_MS = 7000;
  var ACTIVE_RENDERER_MONITOR_MS = 1200;
  var ACTIVE_RENDERER_RETRY_MS = 1400;
  var ACTIVE_RENDERER_HEARTBEAT_MIN_INTERVAL_MS = 450;
  var SPIN_COMMAND_RECOVERY_MAX_AGE_MS = 90000;
  var CONTINUE_COMMAND_RECOVERY_MAX_AGE_MS = 90000;
  var ROOM_META_NODE_KEY = "meta";
  var RETENTION_WARNING_AFTER_DAYS = 2;
  var RETENTION_HARD_DELETE_AFTER_DAYS = 3;
  var DISPLAY_ANON_AUTH_MAX_ATTEMPTS = 5;
  var DISPLAY_ANON_AUTH_RETRY_BASE_DELAY_MS = 900;
  var DISPLAY_ANON_AUTH_RETRY_MAX_DELAY_MS = 8000;

  var canvas = document.getElementById("wheelCanvas");
  var context = canvas.getContext("2d", { alpha: true });
  if (!context) {
    return;
  }
  var roomId = common.getRoomIdFromUrl();
  var roomAccessKey = common.getRoomAccessKeyFromUrl();
  var displaySessionId = common.randomId("display");
  var displayClientId = typeof common.getOrCreateClientIdentity === "function"
    ? common.getOrCreateClientIdentity()
    : common.randomId("client");
  var displayClientLabel = getDisplayClientLabel();
  var authReady = false;
  var roomRef = null;
  var roomUnsubscribers = [];
  var lastSpinCommandId = "";
  var lastContinueCommandId = "";
  var activeAdminSessionId = "";
  var ui = {
    stateText: document.getElementById("displayState"),
    takeoverPrompt: document.getElementById("displayTakeoverPrompt"),
    takeoverMessage: document.getElementById("displayTakeoverMessage"),
    takeoverBtn: document.getElementById("displayTakeoverBtn"),
    winnerBanner: document.getElementById("winnerBanner"),
    winnerCategory: document.getElementById("winnerCategory"),
    winnerName: document.getElementById("winnerName"),
    winnerPrize: document.getElementById("winnerPrize")
  };

  function isObsBrowserRuntime() {
    var userAgent = "";
    try {
      userAgent = String((window.navigator && window.navigator.userAgent) || "");
    } catch (error) {
      userAgent = "";
    }
    if (/\bOBS\b/i.test(userAgent)) {
      return true;
    }
    return typeof window.obsstudio !== "undefined";
  }

  function getUserAgentString() {
    try {
      return String((window.navigator && window.navigator.userAgent) || "");
    } catch (error) {
      return "";
    }
  }

  function getPlatformString() {
    try {
      if (
        window.navigator &&
        window.navigator.userAgentData &&
        typeof window.navigator.userAgentData.platform === "string"
      ) {
        return String(window.navigator.userAgentData.platform || "");
      }
    } catch (error) {
      // no-op
    }

    try {
      return String((window.navigator && window.navigator.platform) || "");
    } catch (error) {
      return "";
    }
  }

  function getVendorString() {
    try {
      return String((window.navigator && window.navigator.vendor) || "");
    } catch (error) {
      return "";
    }
  }

  function getMaxTouchPoints() {
    try {
      return Math.max(0, Number((window.navigator && window.navigator.maxTouchPoints) || 0) || 0);
    } catch (error) {
      return 0;
    }
  }

  function detectBrowserLabel() {
    var userAgent = getUserAgentString();
    var vendor = getVendorString();
    if (!userAgent) {
      return "";
    }
    if (/EdgiOS\//i.test(userAgent)) {
      return "Edge";
    }
    if (/Edg\//i.test(userAgent)) {
      return "Edge";
    }
    if (/OPiOS\//i.test(userAgent)) {
      return "Opera";
    }
    if (/OPR\//i.test(userAgent)) {
      return "Opera";
    }
    if (/SamsungBrowser\//i.test(userAgent)) {
      return "Samsung Internet";
    }
    if (/CriOS\//i.test(userAgent) || /Chrome\//i.test(userAgent)) {
      return "Chrome";
    }
    if (/FxiOS\//i.test(userAgent) || /Firefox\//i.test(userAgent)) {
      return "Firefox";
    }
    if (/Version\/[\d.]+.*Safari\//i.test(userAgent)) {
      return "Safari";
    }
    if (/Safari\//i.test(userAgent) && /Apple/i.test(vendor)) {
      return "Safari";
    }
    return "";
  }

  function detectOsLabel() {
    var userAgent = getUserAgentString();
    var platform = getPlatformString();
    var touchPoints = getMaxTouchPoints();
    if (!userAgent) {
      if (/iPhone|iPad|iPod/i.test(platform)) {
        return "iOS";
      }
      if (/Android/i.test(platform)) {
        return "Android";
      }
      if (/Windows/i.test(platform)) {
        return "Windows";
      }
      if (/Mac/i.test(platform)) {
        return touchPoints > 1 ? "iPadOS" : "macOS";
      }
      if (/Linux/i.test(platform)) {
        return "Linux";
      }
      return "";
    }
    if (/Windows NT/i.test(userAgent)) {
      return "Windows";
    }
    if (/Android/i.test(userAgent)) {
      return "Android";
    }
    if (/iPhone|iPad|iPod/i.test(userAgent)) {
      return "iOS";
    }
    if (/Macintosh/i.test(userAgent) && touchPoints > 1) {
      return "iPadOS";
    }
    if (/Mac OS X/i.test(userAgent)) {
      return "macOS";
    }
    if (/CrOS/i.test(userAgent)) {
      return "ChromeOS";
    }
    if (/Linux/i.test(userAgent)) {
      return "Linux";
    }
    return "";
  }

  function sanitizeClientLabel(value) {
    var text = String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (!text) {
      return "";
    }
    if (text.length > 72) {
      return text.slice(0, 72).trim();
    }
    return text;
  }

  function getDisplayClientLabel() {
    var osLabel = detectOsLabel();
    if (isObsBrowserRuntime()) {
      return sanitizeClientLabel(osLabel ? "OBS Browser (" + osLabel + ")" : "OBS Browser");
    }

    var browserLabel = detectBrowserLabel();
    if (browserLabel && osLabel) {
      return sanitizeClientLabel(browserLabel + " (" + osLabel + ")");
    }
    if (browserLabel) {
      return sanitizeClientLabel(browserLabel);
    }
    if (osLabel) {
      return sanitizeClientLabel(osLabel + " Browser");
    }
    return "Unknown Browser";
  }

  function applyPreviewBackdropMode() {
    if (!document.body || !document.body.classList) {
      return;
    }
    if (isObsBrowserRuntime()) {
      document.body.classList.remove("display-preview-black");
      return;
    }
    document.body.classList.add("display-preview-black");
  }

  applyPreviewBackdropMode();

  var width = 0;
  var height = 0;
  var rotation = POINTER_ANGLE;
  var entries = [];
  var activeEntries = [];
  var settings = { minSpinMs: 5000, autoRemove: true, audioTickEnabled: true, winnerZoomEnabled: false };
  var appearance = {
    mode: "custom",
    paletteKey: common.normalizePaletteKey(common.DEFAULT_PALETTE_KEY),
    customColors: ["#8b5cf6", "#14c7b8"],
    textColor: DEFAULT_TEXT_COLOR,
    sliceOutline: false
  };
  var bannerContext = {
    category: "",
    prize: ""
  };
  var pendingState = null;
  var spinning = false;
  var awaitingContinue = false;
  var spinState = null;
  var winnerRecord = null;
  var presenceTimer = 0;
  var rendererMonitorTimer = 0;
  var rendererClaimInFlight = false;
  var nextRendererClaimAt = 0;
  var activeRendererSessionId = "";
  var activeRendererLastSeen = 0;
  var activeRendererRotation = POINTER_ANGLE;
  var isActiveRenderer = false;
  var lastRendererHeartbeatAt = 0;
  var takeoverRequestInFlight = false;
  var winnerHideTimer = 0;
  var winnerRevealTimer = 0;
  var authRetryTimer = 0;
  var authAttemptCount = 0;
  var winnerHighlightInStartedAt = 0;
  var winnerHighlightLockedArc = null;
  var winnerZoomState = null;
  var winnerParticles = [];
  var spinSaberAlpha = 0;
  var spinSaberLastAt = 0;
  var spinSaberPulseValue = 0.84;
  var spinSaberPulseTarget = 0.84;
  var spinSaberPulseNextAt = 0;
  var spinSaberPulseLastAt = 0;
  var spinTickAudioContext = null;
  var spinTickAudioStateListenerAttached = false;
  var winnerRevealNoiseBuffer = null;
  var spinTickLastSliceIndex = -1;
  var spinTickLastAt = 0;
  var appliedAdminStateId = "";
  var appliedEntriesSignature = "";
  var lastSpinResultWriteAt = 0;
  var paletteRenderCache = {
    signature: "",
    mode: "preset",
    colors: []
  };
  var labelLayoutCache = {
    listRef: null,
    radiusBucket: 0,
    count: 0,
    sliceBucket: 0,
    styles: []
  };

  function sanitizeEntries(list) {
    if (!Array.isArray(list)) {
      return [];
    }
    return list
      .map(function (item) {
        return String(item == null ? "" : item).trim();
      })
      .filter(Boolean)
      .slice(0, 1000);
  }

  function buildEntriesSignature(entriesList) {
    if (!Array.isArray(entriesList) || !entriesList.length) {
      return "";
    }
    return entriesList.join("\n");
  }

  function getFrameTime() {
    if (window.performance && typeof window.performance.now === "function") {
      return window.performance.now();
    }
    return Date.now();
  }

  function easeInOutCubic(t) {
    var progress = common.clamp(Number(t) || 0, 0, 1);
    if (progress < 0.5) {
      return 4 * progress * progress * progress;
    }
    return 1 - Math.pow(-2 * progress + 2, 3) / 2;
  }

  function clearWinnerZoomState() {
    winnerZoomState = null;
  }

  function startWinnerZoom(winnerIndex, frameTimestamp, count, zoomInDurationMs) {
    if (!settings || settings.winnerZoomEnabled !== true) {
      clearWinnerZoomState();
      return;
    }
    var safeCount = Math.max(0, Math.round(Number(count) || 0));
    var safeIndex = Math.round(Number(winnerIndex));
    if (!safeCount || !Number.isFinite(safeIndex) || safeIndex < 0 || safeIndex >= safeCount) {
      clearWinnerZoomState();
      return;
    }

    var now = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    var zoomInMs = Number(zoomInDurationMs);
    if (!Number.isFinite(zoomInMs) || zoomInMs <= 0) {
      zoomInMs = WINNER_ZOOM_IN_MS;
    }
    zoomInMs = common.clamp(zoomInMs, 240, 15000);

    winnerZoomState = {
      index: safeIndex,
      startAt: now,
      zoomInEndsAt: now + zoomInMs,
      holdUntil: now + zoomInMs + WINNER_ZOOM_HOLD_MS,
      outEndsAt: now + zoomInMs + WINNER_ZOOM_HOLD_MS + WINNER_ZOOM_OUT_MS
    };
  }

  function finishWinnerZoom(winnerIndex, frameTimestamp, count) {
    if (!settings || settings.winnerZoomEnabled !== true) {
      clearWinnerZoomState();
      return;
    }

    var safeCount = Math.max(0, Math.round(Number(count) || 0));
    var safeIndex = Math.round(Number(winnerIndex));
    var now = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    if (!safeCount || !Number.isFinite(safeIndex) || safeIndex < 0 || safeIndex >= safeCount) {
      clearWinnerZoomState();
      return;
    }

    if (!winnerZoomState) {
      startWinnerZoom(safeIndex, now, safeCount, WINNER_ZOOM_IN_MS);
      return;
    }

    winnerZoomState.index = safeIndex;
    winnerZoomState.zoomInEndsAt = now;
    winnerZoomState.holdUntil = now + WINNER_ZOOM_HOLD_MS;
    winnerZoomState.outEndsAt = winnerZoomState.holdUntil + WINNER_ZOOM_OUT_MS;
  }

  function resolveWinnerZoomLevel(frameTimestamp, targetScale) {
    if (!winnerZoomState || !settings || settings.winnerZoomEnabled !== true) {
      clearWinnerZoomState();
      return 1;
    }

    var now = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    var safeTargetScale = common.clamp(Number(targetScale) || 1, 1, WINNER_ZOOM_MAX_SCALE);
    if (safeTargetScale <= 1.01) {
      clearWinnerZoomState();
      return 1;
    }

    if (now < winnerZoomState.zoomInEndsAt) {
      var zoomInDuration = Math.max(1, winnerZoomState.zoomInEndsAt - winnerZoomState.startAt);
      var zoomInProgress = common.clamp((now - winnerZoomState.startAt) / zoomInDuration, 0, 1);
      return 1 + (safeTargetScale - 1) * easeInOutCubic(zoomInProgress);
    }

    if (now < winnerZoomState.holdUntil) {
      return safeTargetScale;
    }

    var zoomOutDuration = Math.max(1, winnerZoomState.outEndsAt - winnerZoomState.holdUntil);
    var outProgress = (now - winnerZoomState.holdUntil) / zoomOutDuration;
    if (outProgress < 1) {
      return 1 + (safeTargetScale - 1) * (1 - easeInOutCubic(outProgress));
    }

    clearWinnerZoomState();
    return 1;
  }

  function resolveWinnerZoomGeometry(cx, cy, radius, list, index) {
    var sliceAngle = common.TAU / list.length;
    var labelStyles = resolveLabelLayout(list, radius, sliceAngle);
    var labelStyle = labelStyles[index] || {};
    var fontSize = Math.max(1, Number(labelStyle.fontSize) || 5);
    var textWidth = Number(labelStyle.textWidth);
    if (!Number.isFinite(textWidth) || textWidth <= 0) {
      var metrics = measureLabelText(list[index], fontSize);
      textWidth = metrics.width * common.clamp(Number(labelStyle.scaleX) || 1, 0.03, 1);
    }

    var labelCenterRadius = Number(labelStyle.centerRadius);
    if (!Number.isFinite(labelCenterRadius) || labelCenterRadius <= 0) {
      var labelRadius = Number(labelStyle.radius);
      labelCenterRadius = Number.isFinite(labelRadius) && labelRadius > 0
        ? labelRadius - textWidth / 2
        : radius * 0.72;
    }

    var margin = Math.max(10, radius * 0.035);
    var textInnerRadius = Math.max(0, labelCenterRadius - textWidth / 2);
    var pointerOuterRadius = radius + 34;
    var focusStart = Math.max(0, textInnerRadius - margin);
    var focusEnd = pointerOuterRadius + margin;
    var focusRadius = (focusStart + focusEnd) / 2;
    var focusLength = Math.max(24, focusEnd - focusStart);
    var desiredFontSize = common.clamp(Math.min(width, height) * 0.055, 34, 62);
    var readabilityScale = desiredFontSize / fontSize;
    var fitScale = (width * 0.78) / focusLength;
    var targetScale = common.clamp(Math.min(readabilityScale, fitScale), 1, WINNER_ZOOM_MAX_SCALE);

    return {
      targetScale: targetScale,
      targetX: cx + Math.cos(POINTER_ANGLE) * focusRadius,
      targetY: cy + Math.sin(POINTER_ANGLE) * focusRadius,
      viewX: cx,
      viewY: cy
    };
  }

  function applyWinnerZoomTransform(cx, cy, radius, list, frameTimestamp) {
    if (!winnerZoomState || !Array.isArray(list) || !list.length) {
      return false;
    }

    var index = Math.round(Number(winnerZoomState.index));
    if (!Number.isFinite(index) || index < 0 || index >= list.length) {
      clearWinnerZoomState();
      return false;
    }

    var geometry = resolveWinnerZoomGeometry(cx, cy, radius, list, index);
    var scale = resolveWinnerZoomLevel(frameTimestamp, geometry.targetScale);
    if (scale <= 1.001) {
      return false;
    }

    var zoomProgress = common.clamp(
      (scale - 1) / Math.max(geometry.targetScale - 1, 0.0001),
      0,
      1
    );
    var translatedX = geometry.targetX + (geometry.viewX - geometry.targetX) * zoomProgress;
    var translatedY = geometry.targetY + (geometry.viewY - geometry.targetY) * zoomProgress;
    context.translate(translatedX, translatedY);
    context.scale(scale, scale);
    context.translate(-geometry.targetX, -geometry.targetY);
    return true;
  }

  function maybeStartWinnerZoom(frameTimestamp) {
    if (
      winnerZoomState ||
      !settings ||
      settings.winnerZoomEnabled !== true ||
      !spinning ||
      !spinState ||
      spinState.phase !== "main" ||
      !activeEntries.length
    ) {
      return;
    }

    var speed = Math.abs(Number(spinState.omega) || 0);
    var threshold = Math.max(Number(spinState.omegaThreshold) || 0.03, 0.0001);
    if (speed > threshold * WINNER_ZOOM_SLOWDOWN_SPEED_WINDOW) {
      return;
    }

    var drag = Math.max(Number(spinState.drag) || 0, 0);
    var elapsedMs = Math.max(0, frameTimestamp - spinState.startAt);
    var remainingMinSeconds = Math.max(0, (spinState.minSpinMs - elapsedMs) / 1000);
    var remainingThresholdSeconds = 0;
    if (drag > 1e-6 && speed > threshold) {
      remainingThresholdSeconds = Math.log(speed / threshold) / drag;
    }
    var remainingSeconds = Math.max(remainingMinSeconds, remainingThresholdSeconds);
    var projectedDelta = 0;
    if (remainingSeconds > 0) {
      projectedDelta = drag > 1e-6
        ? spinState.omega * (1 - Math.exp(-drag * remainingSeconds)) / drag
        : spinState.omega * remainingSeconds;
    }
    var projectedRotation = common.normalizeAngle(rotation + projectedDelta);
    var winnerIndex = calculateWinnerIndex(projectedRotation, activeEntries.length);
    startWinnerZoom(winnerIndex, frameTimestamp, activeEntries.length, Math.max(240, remainingSeconds * 1000));
  }

  function resetSpinTickState() {
    spinTickLastSliceIndex = -1;
    spinTickLastAt = 0;
  }

  function ensureSpinTickAudioContext() {
    if (spinTickAudioContext) {
      return spinTickAudioContext;
    }
    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }
    try {
      spinTickAudioContext = new AudioContextClass();
    } catch (error) {
      spinTickAudioContext = null;
    }
    if (
      spinTickAudioContext &&
      !spinTickAudioStateListenerAttached
    ) {
      var onAudioStateChange = function () {
        publishPresence();
      };
      if (typeof spinTickAudioContext.addEventListener === "function") {
        spinTickAudioContext.addEventListener("statechange", onAudioStateChange);
      } else {
        spinTickAudioContext.onstatechange = onAudioStateChange;
      }
      spinTickAudioStateListenerAttached = true;
    }
    return spinTickAudioContext;
  }

  function unlockSpinTickAudio() {
    var audioContext = ensureSpinTickAudioContext();
    if (!audioContext) {
      return;
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().then(function () {
        publishPresence();
      }).catch(function () {
        publishPresence();
      });
      return;
    }
    publishPresence();
  }

  function getDisplayAudioRuntimeStatus() {
    var desiredEnabled = settings.audioTickEnabled !== false;
    var audioContext = spinTickAudioContext;
    if (!audioContext && desiredEnabled) {
      audioContext = ensureSpinTickAudioContext();
    }
    var supportsWebAudio = Boolean(window.AudioContext || window.webkitAudioContext);
    var contextState = "";
    if (audioContext && typeof audioContext.state === "string") {
      contextState = String(audioContext.state || "").trim().toLowerCase();
    }
    var canOutput = Boolean(desiredEnabled && contextState === "running");
    var outputState = "muted";
    if (!desiredEnabled) {
      outputState = "muted";
    } else if (!supportsWebAudio) {
      outputState = "unsupported";
    } else if (!audioContext || !contextState || contextState === "suspended" || contextState === "interrupted") {
      outputState = "blocked";
    } else if (contextState === "running") {
      outputState = "audible";
    } else {
      outputState = "muted";
    }
    return {
      desiredEnabled: desiredEnabled,
      contextState: contextState || "unavailable",
      outputState: outputState,
      canOutput: canOutput,
      updatedAt: Date.now()
    };
  }

  function playSpinTickSound(omegaMagnitude) {
    var audioContext = ensureSpinTickAudioContext();
    if (!audioContext || audioContext.state !== "running") {
      return;
    }

    var safeOmega = common.clamp(Number(omegaMagnitude) || 0, 0, 18);
    var now = audioContext.currentTime;
    var attack = 0.002;
    var release = 0.028;
    var frequency = 620 + safeOmega * 22;
    var gainPeak = (0.015 + (safeOmega / 18) * 0.03) * SPIN_TICK_GAIN_MULTIPLIER;
    gainPeak = common.clamp(gainPeak, 0.0001, 0.18);

    var oscillator = audioContext.createOscillator();
    var gainNode = audioContext.createGain();

    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(280, frequency * 0.72),
      now + release
    );

    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.exponentialRampToValueAtTime(gainPeak, now + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + release);

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.start(now);
    oscillator.stop(now + release + 0.002);
  }

  function getWinnerRevealNoiseBuffer(audioContext) {
    if (!audioContext) {
      return null;
    }
    if (winnerRevealNoiseBuffer && winnerRevealNoiseBuffer.sampleRate === audioContext.sampleRate) {
      return winnerRevealNoiseBuffer;
    }

    var durationSec = 1.1;
    var frameCount = Math.max(1, Math.floor(audioContext.sampleRate * durationSec));
    var noiseBuffer = audioContext.createBuffer(1, frameCount, audioContext.sampleRate);
    var channel = noiseBuffer.getChannelData(0);
    for (var i = 0; i < frameCount; i += 1) {
      channel[i] = common.randomRange(-1, 1);
    }
    winnerRevealNoiseBuffer = noiseBuffer;
    return winnerRevealNoiseBuffer;
  }

  function playWinnerRevealSound() {
    var audioContext = ensureSpinTickAudioContext();
    if (!audioContext || audioContext.state !== "running") {
      return;
    }

    var noiseBuffer = getWinnerRevealNoiseBuffer(audioContext);
    if (!noiseBuffer) {
      return;
    }

    var now = audioContext.currentTime;
    var whooshDuration = 0.86;
    var endAt = now + whooshDuration;
    var winnerBodyPeakGain = common.clamp(0.056 * WINNER_REVEAL_GAIN_MULTIPLIER, 0.0001, 0.24);
    var winnerBodyTailGain = common.clamp(0.018 * WINNER_REVEAL_GAIN_MULTIPLIER, 0.0001, winnerBodyPeakGain);
    var winnerSubPeakGain = common.clamp(0.024 * WINNER_REVEAL_GAIN_MULTIPLIER, 0.0001, 0.18);
    var winnerSubTailGain = common.clamp(0.012 * WINNER_REVEAL_GAIN_MULTIPLIER, 0.0001, winnerSubPeakGain);
    var winnerAirPeakGain = common.clamp(0.012 * WINNER_REVEAL_GAIN_MULTIPLIER, 0.0001, 0.12);

    // Main deep whoosh body.
    var bodySource = audioContext.createBufferSource();
    var bodyHigh = audioContext.createBiquadFilter();
    var bodyLow = audioContext.createBiquadFilter();
    var bodyGain = audioContext.createGain();

    bodySource.buffer = noiseBuffer;
    bodySource.playbackRate.setValueAtTime(0.64, now);
    bodySource.playbackRate.linearRampToValueAtTime(1.32, endAt);

    bodyHigh.type = "highpass";
    bodyHigh.Q.setValueAtTime(0.62, now);
    bodyHigh.frequency.setValueAtTime(34, now);
    bodyHigh.frequency.exponentialRampToValueAtTime(180, endAt);

    bodyLow.type = "lowpass";
    bodyLow.Q.setValueAtTime(0.56, now);
    bodyLow.frequency.setValueAtTime(440, now);
    bodyLow.frequency.exponentialRampToValueAtTime(2200, now + 0.46);
    bodyLow.frequency.exponentialRampToValueAtTime(3400, endAt);

    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.exponentialRampToValueAtTime(winnerBodyPeakGain, now + 0.11);
    bodyGain.gain.exponentialRampToValueAtTime(winnerBodyTailGain, now + 0.5);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, endAt);

    bodySource.connect(bodyHigh);
    bodyHigh.connect(bodyLow);
    bodyLow.connect(bodyGain);
    bodyGain.connect(audioContext.destination);

    // Soft sub layer to make it feel deeper.
    var subOsc = audioContext.createOscillator();
    var subGain = audioContext.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(42, now);
    subOsc.frequency.exponentialRampToValueAtTime(108, endAt);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(winnerSubPeakGain, now + 0.1);
    subGain.gain.exponentialRampToValueAtTime(winnerSubTailGain, now + 0.5);
    subGain.gain.exponentialRampToValueAtTime(0.0001, endAt);
    subOsc.connect(subGain);
    subGain.connect(audioContext.destination);

    // Air tail so the whoosh stays audible on small speakers.
    var airSource = audioContext.createBufferSource();
    var airHigh = audioContext.createBiquadFilter();
    var airGain = audioContext.createGain();
    airSource.buffer = noiseBuffer;
    airSource.playbackRate.setValueAtTime(1.18, now);
    airSource.playbackRate.linearRampToValueAtTime(1.46, endAt);
    airHigh.type = "highpass";
    airHigh.Q.setValueAtTime(0.52, now);
    airHigh.frequency.setValueAtTime(2200, now);
    airHigh.frequency.exponentialRampToValueAtTime(5200, endAt);
    airGain.gain.setValueAtTime(0.0001, now);
    airGain.gain.exponentialRampToValueAtTime(winnerAirPeakGain, now + 0.18);
    airGain.gain.exponentialRampToValueAtTime(0.0001, endAt);
    airSource.connect(airHigh);
    airHigh.connect(airGain);
    airGain.connect(audioContext.destination);

    bodySource.start(now);
    bodySource.stop(endAt + 0.02);
    subOsc.start(now);
    subOsc.stop(endAt + 0.02);
    airSource.start(now);
    airSource.stop(endAt + 0.02);
  }

  function maybePlaySpinTick(frameTimestamp) {
    if (!spinning || !spinState || spinState.audioTickEnabled === false || activeEntries.length < 2) {
      return;
    }

    var currentSlice = calculateWinnerIndex(rotation, activeEntries.length);
    if (spinTickLastSliceIndex < 0) {
      spinTickLastSliceIndex = currentSlice;
      return;
    }
    if (currentSlice === spinTickLastSliceIndex) {
      return;
    }

    spinTickLastSliceIndex = currentSlice;
    if (frameTimestamp - spinTickLastAt < SPIN_TICK_MIN_INTERVAL_MS) {
      return;
    }

    spinTickLastAt = frameTimestamp;
    playSpinTickSound(Math.abs(Number(spinState.omega) || 0));
  }

  function sanitizeSettings(value) {
    var raw = value && typeof value === "object" ? value : {};
    var audioTickEnabled = true;
    var winnerZoomEnabled = false;
    if (typeof raw.audioTickEnabled === "boolean") {
      audioTickEnabled = raw.audioTickEnabled;
    }
    if (typeof raw.winnerZoomEnabled === "boolean") {
      winnerZoomEnabled = raw.winnerZoomEnabled;
    }
    return {
      minSpinMs: Math.round(common.clamp(Number(raw.minSpinMs) || 5000, 1000, 120000)),
      autoRemove: Boolean(raw.autoRemove),
      audioTickEnabled: audioTickEnabled,
      winnerZoomEnabled: winnerZoomEnabled
    };
  }

  function normalizeHexColor(value, fallback) {
    var text = String(value || "").trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(text)) {
      return text;
    }
    if (/^#[0-9a-f]{3}$/.test(text)) {
      return "#" + text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2) + text.charAt(3) + text.charAt(3);
    }
    return fallback;
  }

  function sanitizeCustomColors(value) {
    var list = Array.isArray(value) ? value : [];
    var cleaned = [];
    for (var i = 0; i < list.length; i += 1) {
      var color = normalizeHexColor(list[i], "");
      if (color) {
        cleaned.push(color);
      }
    }

    if (cleaned.length >= 4) {
      return cleaned.slice(0, 4);
    }
    if (cleaned.length === 3) {
      return cleaned;
    }
    if (cleaned.length === 2) {
      return cleaned;
    }
    return ["#8b5cf6", "#14c7b8"];
  }

  function sanitizeAppearance(value) {
    var raw = value && typeof value === "object" ? value : {};
    var fallbackKey = appearance && appearance.paletteKey ? appearance.paletteKey : common.DEFAULT_PALETTE_KEY;
    var fallbackText = appearance && appearance.textColor ? appearance.textColor : DEFAULT_TEXT_COLOR;
    var mode = raw.mode === "custom" ? "custom" : "preset";
    return {
      mode: mode,
      paletteKey: common.normalizePaletteKey(typeof raw.paletteKey === "string" ? raw.paletteKey : fallbackKey),
      customColors: sanitizeCustomColors(raw.customColors),
      textColor: normalizeHexColor(raw.textColor, fallbackText),
      sliceOutline: false
    };
  }

  function sanitizeBannerText(raw, maxLength) {
    var text = String(raw == null ? "" : raw).trim();
    text = text.replace(/\s+/g, " ");
    if (typeof maxLength === "number" && maxLength > 0 && text.length > maxLength) {
      text = text.slice(0, maxLength).trim();
    }
    return text;
  }

  function sanitizeBannerContext(value) {
    var raw = value && typeof value === "object" ? value : {};
    return {
      category: sanitizeBannerText(raw.category, 80),
      prize: sanitizeBannerText(raw.prize, 120)
    };
  }

  function setStateText(text) {
    ui.stateText.textContent = text;
  }

  function clearWinnerHideTimer() {
    if (winnerHideTimer) {
      clearTimeout(winnerHideTimer);
      winnerHideTimer = 0;
    }
  }

  function clearWinnerRevealTimer() {
    if (winnerRevealTimer) {
      clearTimeout(winnerRevealTimer);
      winnerRevealTimer = 0;
    }
  }

  function finishWinnerHide() {
    clearWinnerHideTimer();
    clearWinnerParticles();
    ui.winnerBanner.classList.remove("bump-in");
    ui.winnerBanner.classList.remove("bump-out");
    ui.winnerBanner.hidden = true;
    if (ui.winnerCategory) {
      ui.winnerCategory.textContent = "";
      ui.winnerCategory.hidden = true;
    }
    ui.winnerName.textContent = "";
    if (ui.winnerPrize) {
      ui.winnerPrize.textContent = "";
      ui.winnerPrize.hidden = true;
    }
  }

  function hideWinner(animateOut) {
    clearWinnerHideTimer();
    ui.winnerBanner.classList.remove("bump-in");

    if (!animateOut || ui.winnerBanner.hidden) {
      finishWinnerHide();
      return;
    }

    ui.winnerBanner.classList.remove("bump-out");
    void ui.winnerBanner.offsetWidth;
    ui.winnerBanner.classList.add("bump-out");

    winnerHideTimer = setTimeout(function () {
      if (ui.winnerBanner.classList.contains("bump-out")) {
        finishWinnerHide();
      }
    }, WINNER_OUT_ANIMATION_MS + 60);
  }

  function showWinner(name, contextValue) {
    if (!name) {
      hideWinner(false);
      return;
    }

    var winnerContext = sanitizeBannerContext(contextValue);
    clearWinnerHideTimer();
    if (ui.winnerCategory) {
      ui.winnerCategory.textContent = winnerContext.category;
      ui.winnerCategory.hidden = !winnerContext.category;
    }
    ui.winnerName.textContent = name;
    if (ui.winnerPrize) {
      ui.winnerPrize.textContent = winnerContext.prize;
      ui.winnerPrize.hidden = !winnerContext.prize;
    }
    ui.winnerBanner.hidden = false;
    ui.winnerBanner.classList.remove("bump-out");
    ui.winnerBanner.classList.remove("bump-in");
    void ui.winnerBanner.offsetWidth;
    triggerWinnerParticles(getFrameTime());
    if (settings.audioTickEnabled !== false) {
      unlockSpinTickAudio();
      playWinnerRevealSound();
    }
    ui.winnerBanner.classList.add("bump-in");
  }

  function clearRoomSubscriptions() {
    for (var i = 0; i < roomUnsubscribers.length; i += 1) {
      try {
        roomUnsubscribers[i]();
      } catch (error) {
        // no-op
      }
    }
    roomUnsubscribers = [];
  }

  function clearPresenceTimer() {
    if (presenceTimer) {
      clearInterval(presenceTimer);
      presenceTimer = 0;
    }
  }

  function clearRendererMonitorTimer() {
    if (rendererMonitorTimer) {
      clearInterval(rendererMonitorTimer);
      rendererMonitorTimer = 0;
    }
  }

  function clearAuthRetryTimer() {
    if (authRetryTimer) {
      clearTimeout(authRetryTimer);
      authRetryTimer = 0;
    }
  }

  function getRendererStateLabel() {
    if (spinning) {
      return "spinning";
    }
    if (awaitingContinue) {
      return "awaiting";
    }
    return "idle";
  }

  function setTakeoverPrompt(message, options) {
    if (!ui.takeoverPrompt) {
      return;
    }
    var config = options && typeof options === "object" ? options : {};
    var visible = Boolean(config.visible);
    var disableButton = Boolean(config.disableButton);
    if (ui.takeoverMessage) {
      ui.takeoverMessage.textContent = String(message || "Display aktif di browser lain.");
    }
    if (ui.takeoverBtn) {
      ui.takeoverBtn.disabled = disableButton;
    }
    ui.takeoverPrompt.hidden = !visible;
  }

  function updateRendererUiState() {
    var hasFreshLeader = Boolean(
      activeRendererSessionId &&
      activeRendererLastSeen > 0 &&
      Date.now() - activeRendererLastSeen <= ACTIVE_RENDERER_STALE_MS
    );
    var leaderIsOther = hasFreshLeader && activeRendererSessionId !== displaySessionId;
    var shouldDisableCanvas = Boolean(leaderIsOther && !isActiveRenderer);
    if (document.body && document.body.classList) {
      document.body.classList.toggle("display-disabled", shouldDisableCanvas);
    }
    if (leaderIsOther && !isActiveRenderer) {
      var message = takeoverRequestInFlight
        ? "Mengalihkan renderer ke browser ini..."
        : "Display aktif di browser lain.";
      setTakeoverPrompt(message, { visible: true, disableButton: takeoverRequestInFlight });
      return;
    }
    setTakeoverPrompt("", { visible: false, disableButton: false });
  }

  function getSharedRotationFromPayload(payload) {
    if (!payload || typeof payload !== "object") {
      return Number.isFinite(rotation) ? common.normalizeAngle(rotation) : POINTER_ANGLE;
    }
    var nextRotation = Number(payload.rotation);
    if (Number.isFinite(nextRotation)) {
      return common.normalizeAngle(nextRotation);
    }
    return Number.isFinite(rotation) ? common.normalizeAngle(rotation) : POINTER_ANGLE;
  }

  function updateActiveRendererSnapshot(payload) {
    if (!payload || typeof payload !== "object") {
      activeRendererSessionId = "";
      activeRendererLastSeen = 0;
      activeRendererRotation = common.normalizeAngle(rotation);
      return;
    }
    activeRendererSessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
    activeRendererLastSeen = Number(payload.lastSeen) || 0;
    activeRendererRotation = getSharedRotationFromPayload(payload);
  }

  function publishActiveRendererHeartbeat(forceWrite) {
    if (!roomRef || !isActiveRenderer) {
      return;
    }
    var now = Date.now();
    if (!forceWrite && now - lastRendererHeartbeatAt < ACTIVE_RENDERER_HEARTBEAT_MIN_INTERVAL_MS) {
      return;
    }
    var currentRotation = common.normalizeAngle(rotation);
    var payload = {
      sessionId: displaySessionId,
      clientId: displayClientId,
      roomId: roomId,
      claimedAt: now,
      lastSeen: now,
      status: getRendererStateLabel(),
      rotation: currentRotation
    };
    roomRef.child(ACTIVE_RENDERER_NODE_KEY).transaction(function (current) {
      var existing = current && typeof current === "object" ? current : null;
      var existingSession = existing && typeof existing.sessionId === "string" ? existing.sessionId : "";
      if (existingSession && existingSession !== displaySessionId) {
        return;
      }
      payload.claimedAt = existing && Number(existing.claimedAt) > 0 ? Number(existing.claimedAt) : now;
      return payload;
    }, function (error, committed, snapshot) {
      if (error) {
        return;
      }
      if (snapshot && typeof snapshot.val === "function") {
        updateActiveRendererSnapshot(snapshot.val());
      }
      if (!committed) {
        monitorActiveRenderer();
      }
    }, false);
    lastRendererHeartbeatAt = now;
  }

  function getReadyStateText() {
    if (!isActiveRenderer) {
      return "Display nonaktif. Renderer aktif di browser lain.";
    }
    return entries.length ? "Siap menerima putaran (" + entries.length + " nama)." : "Menunggu daftar nama dari panel admin.";
  }

  function resetRuntimeSpinState() {
    clearWinnerRevealTimer();
    spinning = false;
    spinState = null;
    resetSpinTickState();
    awaitingContinue = false;
    winnerRecord = null;
    winnerHighlightInStartedAt = 0;
    winnerHighlightLockedArc = null;
    clearWinnerZoomState();
    spinSaberAlpha = 0;
    spinSaberLastAt = 0;
    spinSaberPulseValue = 0.84;
    spinSaberPulseTarget = 0.84;
    spinSaberPulseNextAt = 0;
    spinSaberPulseLastAt = 0;
    clearWinnerParticles();
    hideWinner(false);
  }

  function removeDisplayPresenceIfOwned(targetRoomRef) {
    var ref = targetRoomRef || roomRef;
    if (!ref) {
      return;
    }
    ref.child("displayPresence").transaction(function (current) {
      var payload = current && typeof current === "object" ? current : null;
      if (!payload) {
        return;
      }
      var currentSessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
      if (currentSessionId !== displaySessionId) {
        return;
      }
      return null;
    }, function () {
      // no-op
    }, false);
  }

  function removeActiveRendererIfOwned(targetRoomRef) {
    var ref = targetRoomRef || roomRef;
    if (!ref) {
      return;
    }
    ref.child(ACTIVE_RENDERER_NODE_KEY).transaction(function (current) {
      var payload = current && typeof current === "object" ? current : null;
      if (!payload) {
        return;
      }
      var currentSessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
      if (currentSessionId !== displaySessionId) {
        return;
      }
      return null;
    }, function () {
      // no-op
    }, false);
  }

  function setActiveRendererRole(nextValue) {
    var next = Boolean(nextValue);
    if (isActiveRenderer === next) {
      updateRendererUiState();
      return;
    }

    isActiveRenderer = next;
    rendererClaimInFlight = false;
    takeoverRequestInFlight = false;
    if (ui.takeoverBtn) {
      ui.takeoverBtn.disabled = false;
    }

    if (isActiveRenderer) {
      if (!spinning) {
        rotation = activeRendererRotation;
      }
      try {
        roomRef.child(ACTIVE_RENDERER_NODE_KEY).onDisconnect().remove();
      } catch (error) {
        // no-op
      }
      try {
        roomRef.child("displayPresence").onDisconnect().remove();
      } catch (error) {
        // no-op
      }
      if (!spinning && !awaitingContinue) {
        setStateText(getReadyStateText());
      }
      publishPresence();
      publishActiveRendererHeartbeat(true);
      adoptInFlightCommands();
      updateRendererUiState();
      return;
    }

    try {
      roomRef.child(ACTIVE_RENDERER_NODE_KEY).onDisconnect().cancel();
    } catch (error) {
      // no-op
    }
    try {
      roomRef.child("displayPresence").onDisconnect().cancel();
    } catch (error) {
      // no-op
    }
    resetRuntimeSpinState();
    if (Number.isFinite(activeRendererRotation)) {
      rotation = common.normalizeAngle(activeRendererRotation);
    }
    removeDisplayPresenceIfOwned(roomRef);
    setStateText(getReadyStateText());
    updateRendererUiState();
  }

  function monitorActiveRenderer() {
    if (!roomRef) {
      return;
    }

    var now = Date.now();
    var hasLeader = Boolean(activeRendererSessionId);
    var isLeaderFresh = hasLeader && activeRendererLastSeen > 0 && now - activeRendererLastSeen <= ACTIVE_RENDERER_STALE_MS;
    var shouldBeActive = isLeaderFresh && activeRendererSessionId === displaySessionId;

    setActiveRendererRole(shouldBeActive);

    if (shouldBeActive) {
      publishActiveRendererHeartbeat(false);
      return;
    }

    if (rendererClaimInFlight || now < nextRendererClaimAt) {
      return;
    }

    if (!hasLeader || !isLeaderFresh) {
      claimActiveRenderer(false);
    }
  }

  function claimActiveRenderer(forceClaim) {
    if (!roomRef || rendererClaimInFlight) {
      return Promise.resolve(false);
    }
    rendererClaimInFlight = true;
    takeoverRequestInFlight = Boolean(forceClaim);
    updateRendererUiState();

    return new Promise(function (resolve) {
      var claimAttemptAt = Date.now();
      roomRef.child(ACTIVE_RENDERER_NODE_KEY).transaction(function (current) {
        var payload = current && typeof current === "object" ? current : null;
        var currentSessionId = payload && typeof payload.sessionId === "string" ? payload.sessionId : "";
        var currentLastSeen = payload ? Number(payload.lastSeen) || 0 : 0;
        var isCurrentFresh = Boolean(
          currentSessionId &&
          currentLastSeen > 0 &&
          claimAttemptAt - currentLastSeen <= ACTIVE_RENDERER_STALE_MS
        );
        if (!forceClaim && currentSessionId && isCurrentFresh && currentSessionId !== displaySessionId) {
          return;
        }

        var sharedRotation = getSharedRotationFromPayload(payload);
        return {
          sessionId: displaySessionId,
          roomId: roomId,
          claimedAt: payload && Number(payload.claimedAt) > 0 ? Number(payload.claimedAt) : claimAttemptAt,
          lastSeen: claimAttemptAt,
          status: getRendererStateLabel(),
          rotation: sharedRotation
        };
      }, function (error, committed, snapshot) {
        rendererClaimInFlight = false;
        nextRendererClaimAt = Date.now() + ACTIVE_RENDERER_RETRY_MS;

        if (error) {
          takeoverRequestInFlight = false;
          updateRendererUiState();
          resolve(false);
          return;
        }

        if (snapshot && typeof snapshot.val === "function") {
          updateActiveRendererSnapshot(snapshot.val());
        }

        if (committed) {
          nextRendererClaimAt = 0;
        } else {
          takeoverRequestInFlight = false;
        }
        monitorActiveRenderer();
        resolve(Boolean(committed));
      }, false);
    });
  }

  function attachRoomListener(ref, eventName, handler) {
    ref.on(eventName, handler);
    roomUnsubscribers.push(function () {
      ref.off(eventName, handler);
    });
  }

  function buildRoomMetaPayload(activitySource, timestamp) {
    var now = Number(timestamp);
    if (!Number.isFinite(now) || now <= 0) {
      now = Date.now();
    }
    var source = String(activitySource || "").trim();
    if (!source) {
      source = "display";
    }
    return {
      roomId: roomId,
      lastActivityAt: now,
      lastActivityBy: displaySessionId,
      lastActivitySource: source,
      cleanupStage: "active",
      warningIssuedAt: null,
      retentionWarningAfterDays: RETENTION_WARNING_AFTER_DAYS,
      retentionHardDeleteAfterDays: RETENTION_HARD_DELETE_AFTER_DAYS
    };
  }

  function applyRoomMetaPatch(target, activitySource, timestamp) {
    var patchTarget = target && typeof target === "object" ? target : {};
    var metaPayload = buildRoomMetaPayload(activitySource, timestamp);
    var keys = Object.keys(metaPayload);
    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      patchTarget[ROOM_META_NODE_KEY + "/" + key] = metaPayload[key];
    }
    return patchTarget;
  }

  function touchRoomMeta(activitySource, timestamp) {
    if (!roomRef) {
      return Promise.resolve();
    }
    var patch = applyRoomMetaPatch({}, activitySource, timestamp);
    return roomRef.update(patch).catch(function () {
      return null;
    });
  }

  function publishPresence() {
    if (!roomRef || !isActiveRenderer) {
      return;
    }
    var now = Date.now();
    var audioRuntime = getDisplayAudioRuntimeStatus();
    roomRef.child("displayPresence").set({
      roomId: roomId,
      sessionId: displaySessionId,
      clientId: displayClientId,
      clientLabel: displayClientLabel,
      entriesCount: entries.length,
      appliedStateId: appliedAdminStateId,
      appliedEntriesSignature: appliedEntriesSignature,
      rendererState: getRendererStateLabel(),
      audio: audioRuntime,
      rotation: common.normalizeAngle(rotation),
      lastSeen: now
    });
    publishActiveRendererHeartbeat(true);
  }

  function postSpinResult(payload) {
    if (!roomRef || !isActiveRenderer) {
      return;
    }
    var now = Date.now();
    if (now - lastSpinResultWriteAt < SPIN_RESULT_MIN_WRITE_INTERVAL_MS) {
      return;
    }
    lastSpinResultWriteAt = now;

    var winnerContext = sanitizeBannerContext({
      category: payload && payload.winnerCategory,
      prize: payload && payload.winnerPrize
    });
    var result = {
      resultId: common.randomId("result"),
      roomId: roomId,
      displaySessionId: displaySessionId,
      adminSessionId: payload.adminSessionId || activeAdminSessionId || "",
      finishedAt: now,
      spinId: typeof payload.spinId === "string" && payload.spinId ? payload.spinId : common.randomId("spin"),
      rotation: Number.isFinite(rotation) ? rotation : 0,
      entriesCount: Math.max(0, Math.round(Number(payload.entriesCount) || 0))
    };

    if (typeof payload.winnerIndex === "number" && Number.isFinite(payload.winnerIndex)) {
      result.winnerIndex = payload.winnerIndex;
    } else {
      result.winnerIndex = null;
    }
    if (typeof payload.winnerName === "string" && payload.winnerName) {
      result.winnerName = payload.winnerName;
    } else {
      result.winnerName = "";
    }
    result.winnerCategory = winnerContext.category;
    result.winnerPrize = winnerContext.prize;
    if (typeof payload.error === "string" && payload.error) {
      result.error = payload.error;
    } else {
      result.error = "";
    }

    var writePayload = {
      spinResult: result
    };
    applyRoomMetaPatch(writePayload, "spin-result", now);
    roomRef.update(writePayload).catch(function () {
      setStateText("Gagal mengirim hasil. Periksa aturan akses dan koneksi.");
    });
  }

  function applyAdminState(message) {
    var nextEntries = sanitizeEntries(message.entries);
    var nextSettings = sanitizeSettings(message.settings);
    var nextAppearance = sanitizeAppearance(message.appearance);
    var nextBannerContext = sanitizeBannerContext(message.bannerContext);
    var nextStateId = typeof message.stateId === "string" ? message.stateId : "";
    var nextEntriesSignature = buildEntriesSignature(nextEntries);
    var sessionId = typeof message.adminSessionId === "string" ? message.adminSessionId : "";
    if (sessionId) {
      activeAdminSessionId = sessionId;
    }

    if (spinning) {
      pendingState = {
        entries: nextEntries,
        settings: nextSettings,
        appearance: nextAppearance,
        bannerContext: nextBannerContext,
        stateId: nextStateId,
        entriesSignature: nextEntriesSignature
      };
      return;
    }

    entries = nextEntries;
    activeEntries = entries.slice();
    settings = nextSettings;
    appearance = nextAppearance;
    applyWinnerRibbonTheme();
    bannerContext = nextBannerContext;
    appliedAdminStateId = nextStateId;
    appliedEntriesSignature = nextEntriesSignature;

    if (awaitingContinue) {
      // Keep winner phase text, but re-map winner index so highlight stays aligned after reordering.
      if (winnerRecord && typeof winnerRecord.name === "string" && winnerRecord.name) {
        var mappedIndex = entries.indexOf(winnerRecord.name);
        if (mappedIndex >= 0) {
          winnerRecord.index = mappedIndex;
          if (winnerZoomState) {
            winnerZoomState.index = mappedIndex;
          }
          var mappedSliceAngle = common.TAU / entries.length;
          var mappedMid = rotation + mappedIndex * mappedSliceAngle;
          winnerHighlightLockedArc = {
            startAngle: mappedMid - mappedSliceAngle / 2,
            endAngle: mappedMid + mappedSliceAngle / 2
          };
        } else {
          winnerRecord.index = -1;
          clearWinnerZoomState();
        }
      }
    } else {
      setStateText(getReadyStateText());
    }
    publishPresence();
  }

  function flushPendingState() {
    if (!pendingState) {
      return;
    }
    entries = pendingState.entries;
    activeEntries = entries.slice();
    settings = pendingState.settings;
    appearance = pendingState.appearance;
    applyWinnerRibbonTheme();
    bannerContext = pendingState.bannerContext;
    appliedAdminStateId = pendingState.stateId || "";
    appliedEntriesSignature = pendingState.entriesSignature || buildEntriesSignature(entries);
    pendingState = null;
    setStateText(getReadyStateText());
  }

  function calculateWinnerIndex(currentRotation, count) {
    var sliceAngle = common.TAU / count;
    var pointerInWheel = common.normalizeAngle(POINTER_ANGLE - currentRotation + sliceAngle / 2);
    return Math.floor(pointerInWheel / sliceAngle) % count;
  }

  function finalizeSpin(frameTimestamp) {
    if (!spinState) {
      return;
    }

    var count = activeEntries.length;
    var spinId = spinState.spinId;
    var spinAdminSessionId = spinState.adminSessionId || activeAdminSessionId;
    var spinBannerContext = spinState.bannerContext || bannerContext;
    spinning = false;
    spinState = null;
    resetSpinTickState();
    spinSaberAlpha = 0;

    if (count === 0) {
      postSpinResult({
        spinId: spinId,
        error: "Daftar nama kosong saat putaran selesai.",
        adminSessionId: spinAdminSessionId,
        entriesCount: 0
      });
      flushPendingState();
      return;
    }

    var winnerIndex = calculateWinnerIndex(rotation, count);
    var winnerName = activeEntries[winnerIndex];
    winnerRecord = {
      index: winnerIndex,
      name: winnerName,
      spinId: spinId,
      adminSessionId: spinAdminSessionId
    };
    var highlightSliceAngle = common.TAU / count;
    var highlightMid = rotation + winnerIndex * highlightSliceAngle;
    winnerHighlightLockedArc = {
      startAngle: highlightMid - highlightSliceAngle / 2,
      endAngle: highlightMid + highlightSliceAngle / 2
    };
    winnerHighlightInStartedAt = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    finishWinnerZoom(winnerIndex, frameTimestamp, count);

    setStateText("Roda berhenti di: " + winnerName);
    clearWinnerRevealTimer();
    winnerRevealTimer = setTimeout(function () {
      winnerRevealTimer = 0;
      if (spinning || awaitingContinue) {
        return;
      }
      if (!winnerRecord || winnerRecord.spinId !== spinId) {
        return;
      }

      showWinner(winnerName, spinBannerContext);
      setStateText("Pemenang: " + winnerName + " (menunggu konfirmasi READY dari admin)");
      awaitingContinue = true;

      postSpinResult({
        spinId: spinId,
        winnerIndex: winnerIndex,
        winnerName: winnerName,
        winnerCategory: spinBannerContext.category,
        winnerPrize: spinBannerContext.prize,
        adminSessionId: winnerRecord.adminSessionId,
        entriesCount: count
      });
      publishPresence();
    }, settings.winnerZoomEnabled === true ? WINNER_ZOOM_REVEAL_DELAY_MS : WINNER_REVEAL_DELAY_MS);
  }

  function buildRandomSpinPlan(minSpinMs) {
    var safeMinSpinMs = Math.max(1000, Math.round(Number(minSpinMs) || 5000));
    var direction = common.randomSign();
    var omegaMagnitude = common.randomRange(8.5, 15.0);
    var threshold = 0.03;
    var anticipationDurationMs = Math.round(common.randomRange(420, 760));
    var anticipationPeakAt = common.randomRange(0.52, 0.62);
    var launchDurationMs = Math.round(common.randomRange(90, 160));
    var anticipationAngle = common.clamp(
      omegaMagnitude * common.randomRange(0.04, 0.065),
      0.36,
      0.95
    );
    var minDurationSeconds = safeMinSpinMs / 1000;
    var desiredStopSeconds = minDurationSeconds + common.randomRange(1.15, 3.75);
    var drag = Math.log(omegaMagnitude / threshold) / desiredStopSeconds;

    return {
      direction: direction,
      omegaMagnitude: omegaMagnitude,
      threshold: threshold,
      anticipationDurationMs: anticipationDurationMs,
      anticipationPeakAt: anticipationPeakAt,
      launchDurationMs: launchDurationMs,
      anticipationAngle: anticipationAngle,
      drag: drag,
      baseRotation: null
    };
  }

  function sanitizeSpinPlan(value, minSpinMs) {
    var plan = buildRandomSpinPlan(minSpinMs);
    if (!value || typeof value !== "object") {
      return plan;
    }

    var raw = value;
    var direction = Number(raw.direction);
    if (direction === -1 || direction === 1) {
      plan.direction = direction;
    }

    var omegaMagnitude = Number(raw.omegaMagnitude);
    if (Number.isFinite(omegaMagnitude)) {
      plan.omegaMagnitude = common.clamp(omegaMagnitude, 8.5, 15.0);
    }

    var threshold = Number(raw.threshold);
    if (Number.isFinite(threshold)) {
      plan.threshold = common.clamp(threshold, 0.015, 0.2);
    }

    var anticipationDurationMs = Number(raw.anticipationDurationMs);
    if (Number.isFinite(anticipationDurationMs)) {
      plan.anticipationDurationMs = Math.round(common.clamp(anticipationDurationMs, 320, 1200));
    }

    var anticipationPeakAt = Number(raw.anticipationPeakAt);
    if (Number.isFinite(anticipationPeakAt)) {
      plan.anticipationPeakAt = common.clamp(anticipationPeakAt, 0.45, 0.7);
    }

    var launchDurationMs = Number(raw.launchDurationMs);
    if (Number.isFinite(launchDurationMs)) {
      plan.launchDurationMs = Math.round(common.clamp(launchDurationMs, 60, 260));
    }

    var anticipationAngle = Number(raw.anticipationAngle);
    if (Number.isFinite(anticipationAngle)) {
      plan.anticipationAngle = common.clamp(anticipationAngle, 0.2, 1.4);
    }

    var drag = Number(raw.drag);
    if (Number.isFinite(drag) && drag > 0) {
      plan.drag = common.clamp(drag, 0.2, 40);
    }

    var baseRotation = Number(raw.baseRotation);
    if (Number.isFinite(baseRotation)) {
      plan.baseRotation = common.normalizeAngle(baseRotation);
    }

    return plan;
  }

  function startSpin(message) {
    if (!isActiveRenderer) {
      return;
    }
    if (spinning || winnerRevealTimer) {
      return;
    }

    if (awaitingContinue) {
      var incomingAdminSessionId = typeof message.adminSessionId === "string" ? message.adminSessionId : "";
      var waitingAdminSessionId = winnerRecord && winnerRecord.adminSessionId ? winnerRecord.adminSessionId : activeAdminSessionId;
      var isNewAdminSession = Boolean(
        incomingAdminSessionId &&
        waitingAdminSessionId &&
        incomingAdminSessionId !== waitingAdminSessionId
      );

      if (isNewAdminSession) {
        continueAfterWinner();
      } else {
        postSpinResult({
          spinId: message.spinId || common.randomId("spin"),
          error: "Menunggu perintah READY dari admin.",
          adminSessionId: typeof message.adminSessionId === "string" ? message.adminSessionId : activeAdminSessionId,
          entriesCount: entries.length
        });
        return;
      }
    }

    var spinEntries = sanitizeEntries(message.entries);
    var spinSettings = sanitizeSettings(message.settings);
    var spinAppearance = sanitizeAppearance(message.appearance);
    var spinBannerContext = sanitizeBannerContext(message.bannerContext);

    if (spinEntries.length === 0) {
      postSpinResult({
        spinId: message.spinId || common.randomId("spin"),
        error: "Daftar nama kosong.",
        adminSessionId: typeof message.adminSessionId === "string" ? message.adminSessionId : activeAdminSessionId,
        entriesCount: 0
      });
      return;
    }

    entries = spinEntries.slice();
    activeEntries = spinEntries.slice();
    settings = spinSettings;
    appearance = spinAppearance;
    applyWinnerRibbonTheme();
    bannerContext = spinBannerContext;
    if (typeof message.stateId === "string") {
      appliedAdminStateId = message.stateId;
    }
    appliedEntriesSignature = buildEntriesSignature(entries);
    winnerRecord = null;
    winnerHighlightInStartedAt = 0;
    winnerHighlightLockedArc = null;
    clearWinnerZoomState();
    clearWinnerRevealTimer();
    showWinner("");

    var spinPlan = sanitizeSpinPlan(message.spinPlan, spinSettings.minSpinMs);
    if (spinPlan.baseRotation !== null) {
      rotation = common.normalizeAngle(spinPlan.baseRotation);
    }

    var direction = spinPlan.direction;
    var omegaMagnitude = spinPlan.omegaMagnitude;
    var threshold = spinPlan.threshold;
    var targetOmega = omegaMagnitude * direction;
    var anticipationDurationMs = spinPlan.anticipationDurationMs;
    var anticipationPeakAt = spinPlan.anticipationPeakAt;
    var launchDurationMs = spinPlan.launchDurationMs;
    var anticipationAngle = spinPlan.anticipationAngle;
    var drag = spinPlan.drag;

    spinning = true;
    spinState = {
      spinId: typeof message.spinId === "string" && message.spinId ? message.spinId : common.randomId("spin"),
      adminSessionId: typeof message.adminSessionId === "string" ? message.adminSessionId : activeAdminSessionId,
      omega: 0,
      targetOmega: targetOmega,
      drag: drag,
      omegaThreshold: threshold,
      minSpinMs: spinSettings.minSpinMs,
      startAt: 0,
      lastAt: 0,
      phase: "anticipation",
      anticipationStartAt: 0,
      anticipationDurationMs: anticipationDurationMs,
      anticipationPeakAt: anticipationPeakAt,
      launchStartAt: 0,
      launchDurationMs: launchDurationMs,
      launchOmegaFrom: 0,
      anticipationFrom: rotation,
      anticipationDelta: -direction * anticipationAngle,
      bannerContext: spinBannerContext,
      audioTickEnabled: spinSettings.audioTickEnabled !== false
    };
    resetSpinTickState();
    if (spinState.audioTickEnabled) {
      unlockSpinTickAudio();
    }

    setStateText("Putaran sedang berlangsung...");
    publishPresence();
  }

  function continueAfterWinner() {
    if (!isActiveRenderer) {
      return;
    }
    if (spinning || winnerRevealTimer) {
      return;
    }

    winnerHighlightInStartedAt = 0;
    winnerHighlightLockedArc = null;
    clearWinnerZoomState();
    awaitingContinue = false;
    winnerRecord = null;
    hideWinner(true);
    var hadPendingState = Boolean(pendingState);
    flushPendingState();
    if (!hadPendingState) {
      setStateText(getReadyStateText());
    }
    publishPresence();
  }

  function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawBackground() {
    context.clearRect(0, 0, width, height);
  }

  function drawPointer(cx, cy, radius) {
    var tipX = cx + radius - 8;
    var baseX = tipX + 34;

    context.save();
    context.shadowColor = "rgba(6, 12, 26, 0.45)";
    context.shadowBlur = 18;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = 6;
    context.beginPath();
    context.moveTo(tipX, cy);
    context.lineTo(baseX, cy - 24);
    context.lineTo(baseX, cy + 24);
    context.closePath();
    context.fillStyle = "#ecf2ff";
    context.fill();
    context.restore();
  }

  function drawHub(cx, cy, radius) {
    var hubRadius = Math.max(20, radius * 0.12);
    var gradient = context.createRadialGradient(cx - hubRadius * 0.24, cy - hubRadius * 0.24, 1, cx, cy, hubRadius);
    gradient.addColorStop(0, "#505865");
    gradient.addColorStop(1, "#444c57");

    context.beginPath();
    context.arc(cx, cy, hubRadius, 0, common.TAU);
    context.fillStyle = gradient;
    context.fill();

    context.lineWidth = 4;
    context.strokeStyle = WHEEL_OUTLINE_COLOR;
    context.stroke();
  }

  function getAppearanceSignature() {
    if (appearance.mode === "custom") {
      return "custom:" + appearance.customColors.join(",");
    }
    return "preset:" + appearance.paletteKey;
  }

  function ensureRenderPalette() {
    var signature = getAppearanceSignature();
    if (paletteRenderCache.signature === signature) {
      return;
    }

    var sourceColors;
    if (appearance.mode === "custom") {
      sourceColors = appearance.customColors;
    } else {
      sourceColors = common.getPaletteOrDefault(appearance.paletteKey).colors;
    }

    var colors = [];
    for (var i = 0; i < sourceColors.length; i += 1) {
      colors.push(hexToRgb(sourceColors[i]));
    }
    if (colors.length === 0) {
      colors.push({ r: 255, g: 91, b: 91 });
    }

    paletteRenderCache.signature = signature;
    paletteRenderCache.mode = appearance.mode;
    paletteRenderCache.colors = colors;
  }

  function colorForSlice(index, count) {
    ensureRenderPalette();

    var stops = paletteRenderCache.colors;
    if (paletteRenderCache.mode === "custom") {
      return rgbToCss(stops[index % stops.length]);
    }

    var brightness = brightnessFactorForSlice(index, count);
    if (stops.length === 1 || count <= 1) {
      return rgbToCss(applyBrightness(stops[0], brightness));
    }

    var t = index / count;
    var scaled = t * stops.length;
    var leftIndex = Math.floor(scaled) % stops.length;
    var rightIndex = (leftIndex + 1) % stops.length;
    var localT = scaled - Math.floor(scaled);
    var mixed = mixRgb(stops[leftIndex], stops[rightIndex], localT);
    return rgbToCss(applyBrightness(mixed, brightness));
  }

  function brightnessFactorForSlice(index, count) {
    if (count > 1 && count % 2 === 1) {
      var oddLevel = index % 3;
      if (oddLevel === 0) {
        return 1.12;
      }
      if (oddLevel === 1) {
        return 1;
      }
      return 0.88;
    }
    return index % 2 === 0 ? 1.08 : 0.92;
  }

  function applyBrightness(rgb, factor) {
    return {
      r: Math.round(common.clamp(rgb.r * factor, 0, 255)),
      g: Math.round(common.clamp(rgb.g * factor, 0, 255)),
      b: Math.round(common.clamp(rgb.b * factor, 0, 255))
    };
  }

  function hexToRgb(hex) {
    var source = String(hex || "").replace("#", "").trim();
    if (source.length === 3) {
      source = source.charAt(0) + source.charAt(0) + source.charAt(1) + source.charAt(1) + source.charAt(2) + source.charAt(2);
    }
    if (!/^[0-9a-fA-F]{6}$/.test(source)) {
      return { r: 255, g: 91, b: 91 };
    }
    return {
      r: parseInt(source.slice(0, 2), 16),
      g: parseInt(source.slice(2, 4), 16),
      b: parseInt(source.slice(4, 6), 16)
    };
  }

  function rgbToCss(rgb) {
    return "rgb(" + rgb.r + ", " + rgb.g + ", " + rgb.b + ")";
  }

  function rgbToRgbaCss(rgb, alpha) {
    var resolved = common.clamp(Number(alpha) || 0, 0, 1);
    return "rgba(" + rgb.r + ", " + rgb.g + ", " + rgb.b + ", " + resolved + ")";
  }

  function mixRgb(a, b, t) {
    return {
      r: Math.round(a.r + (b.r - a.r) * t),
      g: Math.round(a.g + (b.g - a.g) * t),
      b: Math.round(a.b + (b.b - a.b) * t)
    };
  }

  function getRgbLuminance(rgb) {
    return (
      (0.2126 * common.clamp(rgb.r, 0, 255) +
        0.7152 * common.clamp(rgb.g, 0, 255) +
        0.0722 * common.clamp(rgb.b, 0, 255)) / 255
    );
  }

  function getRgbSaturation(rgb) {
    var r = common.clamp(rgb.r, 0, 255) / 255;
    var g = common.clamp(rgb.g, 0, 255) / 255;
    var b = common.clamp(rgb.b, 0, 255) / 255;
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    if (max === min) {
      return 0;
    }
    var lightness = (max + min) / 2;
    var denominator = 1 - Math.abs(2 * lightness - 1);
    if (denominator <= 0) {
      return 0;
    }
    return common.clamp((max - min) / denominator, 0, 1);
  }

  function toLinearRgbChannel(channel) {
    var normalized = common.clamp(channel, 0, 255) / 255;
    if (normalized <= 0.04045) {
      return normalized / 12.92;
    }
    return Math.pow((normalized + 0.055) / 1.055, 2.4);
  }

  function getRelativeLuminance(rgb) {
    return (
      0.2126 * toLinearRgbChannel(rgb.r) +
      0.7152 * toLinearRgbChannel(rgb.g) +
      0.0722 * toLinearRgbChannel(rgb.b)
    );
  }

  function getContrastRatio(backgroundRgb, foregroundRgb) {
    var backgroundLuminance = getRelativeLuminance(backgroundRgb);
    var foregroundLuminance = getRelativeLuminance(foregroundRgb);
    var lighter = Math.max(backgroundLuminance, foregroundLuminance);
    var darker = Math.min(backgroundLuminance, foregroundLuminance);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function ensureContrastForText(rgb, textRgb, minRatio) {
    var targetRatio = Math.max(1, Number(minRatio) || 4.5);
    var adjusted = {
      r: Math.round(common.clamp(rgb.r, 0, 255)),
      g: Math.round(common.clamp(rgb.g, 0, 255)),
      b: Math.round(common.clamp(rgb.b, 0, 255))
    };
    var attempts = 0;
    while (getContrastRatio(adjusted, textRgb) < targetRatio && attempts < 18) {
      adjusted = applyBrightness(adjusted, 0.9);
      attempts += 1;
    }
    return adjusted;
  }

  function resolveDominantSliceColor() {
    ensureRenderPalette();
    var colors = paletteRenderCache.colors;
    if (!Array.isArray(colors) || !colors.length) {
      return { r: 62, g: 114, b: 200 };
    }

    var dominant = colors[0];
    var bestScore = -Infinity;
    for (var i = 0; i < colors.length; i += 1) {
      var candidate = colors[i];
      var saturation = getRgbSaturation(candidate);
      var luminance = getRgbLuminance(candidate);
      var score = saturation - Math.abs(luminance - 0.52) * 0.24 + luminance * 0.04;
      if (score > bestScore) {
        bestScore = score;
        dominant = candidate;
      }
    }

    return {
      r: Math.round(common.clamp(dominant.r, 0, 255)),
      g: Math.round(common.clamp(dominant.g, 0, 255)),
      b: Math.round(common.clamp(dominant.b, 0, 255))
    };
  }

  function applyWinnerRibbonTheme() {
    if (!ui.winnerBanner) {
      return;
    }

    var dominant = resolveDominantSliceColor();
    var ribbonText = { r: 245, g: 251, b: 255 };
    var base = ensureContrastForText(applyBrightness(dominant, 0.92), ribbonText, 4.8);
    var light = ensureContrastForText(mixRgb(base, { r: 255, g: 255, b: 255 }, 0.12), ribbonText, 4.5);
    var dark = ensureContrastForText(applyBrightness(base, 0.72), ribbonText, 5.8);
    var tail = ensureContrastForText(applyBrightness(base, 0.58), ribbonText, 6.6);
    var border = mixRgb(base, { r: 255, g: 255, b: 255 }, 0.46);
    var targets = [ui.winnerBanner, ui.winnerCategory, document.documentElement];
    for (var i = 0; i < targets.length; i += 1) {
      var node = targets[i];
      if (!node || !node.style || typeof node.style.setProperty !== "function") {
        continue;
      }
      node.style.setProperty("--winner-ribbon-light", rgbToRgbaCss(light, 0.9));
      node.style.setProperty("--winner-ribbon-base", rgbToRgbaCss(base, 0.84));
      node.style.setProperty("--winner-ribbon-dark", rgbToRgbaCss(dark, 0.92));
      node.style.setProperty("--winner-ribbon-tail", rgbToRgbaCss(tail, 0.96));
      node.style.setProperty("--winner-ribbon-border", rgbToRgbaCss(border, 0.58));
      node.style.setProperty("--winner-ribbon-text", rgbToCss(ribbonText));
    }
  }

  function measureLabelText(text, fontSize) {
    context.font = "700 " + fontSize + "px " + WHEEL_FONT_FAMILY;
    var metrics = context.measureText(text);
    var height = (metrics.actualBoundingBoxAscent || 0) + (metrics.actualBoundingBoxDescent || 0);
    if (!Number.isFinite(height) || height <= 0) {
      height = fontSize * 0.82;
    }
    return {
      width: metrics.width,
      height: height
    };
  }

  function resolveLabelLayout(list, radius, sliceAngle) {
    var radiusBucket = Math.round(radius * 2) / 2;
    var sliceBucket = Math.round(sliceAngle * 10000) / 10000;
    var count = list.length;

    if (
      labelLayoutCache.listRef === list &&
      labelLayoutCache.radiusBucket === radiusBucket &&
      labelLayoutCache.count === count &&
      labelLayoutCache.sliceBucket === sliceBucket
    ) {
      return labelLayoutCache.styles;
    }

    var hubRadius = Math.max(20, radius * 0.12);
    var innerPad = Math.max(4, radius * 0.008);
    var outerPad = Math.max(14, radius * 0.03);
    var edgePad = Math.max(2.5, radius * 0.006);
    var tanHalfSlice = Math.tan(sliceAngle / 2);
    var innerLimit = hubRadius + innerPad;
    var outerLimit = radius - outerPad;
    var radialSpan = Math.max(16, outerLimit - innerLimit);
    var minFontSize = 5;
    var maxFontSize = Math.max(minFontSize, Math.min(180, radialSpan));
    var styles = new Array(count);

    function evaluateFit(text, fontSize) {
      var metrics = measureLabelText(text, fontSize);
      var width = metrics.width;
      var halfWidth = width / 2;
      var halfHeight = metrics.height / 2;

      if (width <= 0) {
        return {
          fits: true,
          width: 0,
          height: metrics.height,
          radius: innerLimit + radialSpan / 2,
          halfTangentialRoom: (innerLimit + radialSpan / 2) * tanHalfSlice - edgePad,
          fontSize: fontSize
        };
      }

      var minRadiusByWidth = innerLimit + halfWidth;
      var maxRadiusByWidth = outerLimit - halfWidth;
      if (minRadiusByWidth >= maxRadiusByWidth) {
        return {
          fits: false,
          width: width,
          height: metrics.height,
          radius: outerLimit,
          halfTangentialRoom: 0,
          fontSize: fontSize
        };
      }

      // Push outward for best readability, but validate tangential clearance at inner edge of the text block.
      var labelRadius = maxRadiusByWidth;
      var innerEdgeRadius = labelRadius - halfWidth;
      var halfTangentialRoom = innerEdgeRadius * tanHalfSlice - edgePad;
      var fitsHeight = halfTangentialRoom > 0 && halfHeight <= halfTangentialRoom;

      return {
        fits: fitsHeight,
        width: width,
        height: metrics.height,
        radius: labelRadius,
        centerRadius: labelRadius,
        scaleX: 1,
        halfTangentialRoom: halfTangentialRoom,
        fontSize: fontSize
      };
    }

    function evaluateCompressedFit(text, fontSize) {
      var metrics = measureLabelText(text, fontSize);
      var maxRenderedWidth = Math.max(1, radialSpan * 0.98);
      var scaleX = metrics.width > 0
        ? common.clamp(maxRenderedWidth / metrics.width, 0.03, 1)
        : 1;
      var renderedWidth = metrics.width * scaleX;
      var centerRadius = outerLimit - renderedWidth / 2;
      var innerEdgeRadius = outerLimit - renderedWidth;
      var halfTangentialRoom = innerEdgeRadius * tanHalfSlice - edgePad;
      var halfHeight = metrics.height / 2;

      return {
        fits: innerEdgeRadius > innerLimit && halfTangentialRoom > 0 && halfHeight <= halfTangentialRoom,
        width: renderedWidth,
        height: metrics.height,
        radius: outerLimit,
        centerRadius: centerRadius,
        scaleX: scaleX,
        halfTangentialRoom: halfTangentialRoom,
        fontSize: fontSize
      };
    }

    function toLabelStyle(candidate) {
      var renderedWidth = Math.max(0, Number(candidate.width) || 0);
      return {
        fontSize: Math.round(candidate.fontSize * 10) / 10,
        scaleX: common.clamp(Number(candidate.scaleX) || 1, 0.03, 1),
        radius: outerLimit,
        centerRadius: outerLimit - renderedWidth / 2,
        textWidth: renderedWidth
      };
    }

    for (var i = 0; i < count; i += 1) {
      var text = list[i];
      var low = minFontSize;
      var high = maxFontSize;
      var best = null;

      for (var step = 0; step < 13; step += 1) {
        var mid = (low + high) / 2;
        var candidate = evaluateFit(text, mid);
        if (candidate && candidate.fits) {
          best = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }

      if (best) {
        styles[i] = toLabelStyle(best);
        continue;
      }

      var fallback = null;
      var fallbackFont = minFontSize;
      for (var shrink = 0; shrink < 8; shrink += 1) {
        var fallbackCandidate = evaluateCompressedFit(text, fallbackFont);
        if (fallbackCandidate && fallbackCandidate.fits) {
          fallback = fallbackCandidate;
          break;
        }
        fallbackFont -= 0.5;
      }

      if (!fallback) {
        fallback = evaluateCompressedFit(text, Math.max(1.5, fallbackFont));
        styles[i] = toLabelStyle(fallback);
        continue;
      }

      styles[i] = toLabelStyle(fallback);
    }

    labelLayoutCache.listRef = list;
    labelLayoutCache.radiusBucket = radiusBucket;
    labelLayoutCache.count = count;
    labelLayoutCache.sliceBucket = sliceBucket;
    labelLayoutCache.styles = styles;

    return styles;
  }

  function drawEmptyWheel(cx, cy, radius) {
    context.beginPath();
    context.arc(cx, cy, radius, 0, common.TAU);
    context.fillStyle = "rgba(4, 13, 26, 0.7)";
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = "rgba(173, 207, 255, 0.4)";
    context.stroke();

    drawArcTopText(cx, cy, radius, "Menunggu daftar nama");
  }

  function drawArcTopText(cx, cy, radius, text) {
    var label = String(text || "").trim();
    if (!label) {
      return;
    }

    var textRadius = radius * 0.74;
    var fontSize = Math.max(14, Math.round(radius * 0.1));
    var minFontSize = 12;
    var maxArcSpan = 1.75;
    var tracking = 0;
    var chars;
    var widths;
    var totalWidth;
    var totalAngle;

    for (;;) {
      tracking = Math.max(1.2, fontSize * 0.06);
      chars = label.split("");
      widths = new Array(chars.length);
      totalWidth = 0;

      context.font = "700 " + fontSize + "px " + WHEEL_FONT_FAMILY;
      for (var i = 0; i < chars.length; i += 1) {
        var glyphWidth = context.measureText(chars[i]).width + tracking;
        widths[i] = glyphWidth;
        totalWidth += glyphWidth;
      }
      if (totalWidth > 0) {
        totalWidth -= tracking;
      }

      totalAngle = totalWidth / textRadius;
      if (totalAngle <= maxArcSpan || fontSize <= minFontSize) {
        break;
      }

      fontSize -= 1;
    }

    var startAngle = -Math.PI / 2 - totalAngle / 2;
    var angleCursor = startAngle;

    context.save();
    context.fillStyle = "#d7e8ff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.shadowColor = "rgba(8, 18, 38, 0.48)";
    context.shadowBlur = Math.max(2, radius * 0.018);

    for (var index = 0; index < chars.length; index += 1) {
      var halfGlyphAngle = widths[index] / (2 * textRadius);
      angleCursor += halfGlyphAngle;

      context.save();
      context.translate(cx + Math.cos(angleCursor) * textRadius, cy + Math.sin(angleCursor) * textRadius);
      context.rotate(angleCursor + Math.PI / 2);
      context.fillText(chars[index], 0, 0);
      context.restore();

      angleCursor += halfGlyphAngle;
    }

    context.restore();
  }

  function clearWinnerParticles() {
    winnerParticles = [];
  }

  function triggerWinnerParticles(frameTimestamp) {
    var now = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    var baseRadius = Math.max(28, Math.min(width, height) * 0.35);
    var particles = [];

    for (var i = 0; i < WINNER_PARTICLE_COUNT; i += 1) {
      var angle = common.randomRange(0, common.TAU);
      var speedPx = common.randomRange(baseRadius * 1.8, baseRadius * 3.4);
      particles.push({
        startAt: now + common.randomRange(0, 90),
        lifeMs: common.randomRange(WINNER_PARTICLE_MIN_LIFE_MS, WINNER_PARTICLE_MAX_LIFE_MS),
        angle: angle,
        speedPx: speedPx,
        drag: common.randomRange(0.65, 1.55),
        size: common.randomRange(1.9, 4.8),
        alpha: common.randomRange(0.3, 0.84),
        twinkleHz: common.randomRange(8, 20),
        phase: common.randomRange(0, common.TAU),
        wobble: common.randomRange(4, 22),
        wobbleHz: common.randomRange(2.4, 6.8),
        tintG: Math.round(common.randomRange(220, 255)),
        tintB: Math.round(common.randomRange(235, 255))
      });
    }

    winnerParticles = particles;
  }

  function drawWinnerParticles(frameTimestamp, cx, cy) {
    if (!winnerParticles.length) {
      return;
    }

    var now = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    var activeParticles = [];
    context.save();
    context.globalCompositeOperation = "lighter";

    for (var i = 0; i < winnerParticles.length; i += 1) {
      var particle = winnerParticles[i];
      var elapsedMs = now - particle.startAt;
      if (elapsedMs < 0) {
        activeParticles.push(particle);
        continue;
      }
      if (elapsedMs >= particle.lifeMs) {
        continue;
      }
      activeParticles.push(particle);

      var lifeT = common.clamp(elapsedMs / particle.lifeMs, 0, 1);
      var elapsedSec = elapsedMs / 1000;
      var radius = particle.size * (0.92 + (lifeT * 0.76));
      var dirX = Math.cos(particle.angle);
      var dirY = Math.sin(particle.angle);
      var travel = particle.speedPx * (1 - Math.exp(-particle.drag * elapsedSec)) / particle.drag;
      var wobbleWave = Math.sin((elapsedSec * particle.wobbleHz * common.TAU) + particle.phase);
      var wobbleAmount = particle.wobble * (1 - lifeT) * wobbleWave;
      var travelLimit = resolveParticleWindowTravelLimit(
        cx,
        cy,
        dirX,
        dirY,
        Math.max(6, particle.wobble + (radius * 2.6))
      );
      if (travelLimit <= 0) {
        continue;
      }
      travel = Math.min(travel, travelLimit);
      var x = cx + dirX * travel - dirY * wobbleAmount;
      var y = cy + dirY * travel + dirX * wobbleAmount;
      var boundaryMargin = Math.max(2, radius * 1.15);
      x = common.clamp(x, boundaryMargin, Math.max(boundaryMargin, width - boundaryMargin));
      y = common.clamp(y, boundaryMargin, Math.max(boundaryMargin, height - boundaryMargin));

      var popIn = common.clamp(elapsedMs / WINNER_PARTICLE_GLOW_MS, 0, 1);
      var fadeOut = Math.pow(1 - lifeT, 1.45);
      var twinkle = 0.8 + (0.2 * Math.sin((elapsedSec * particle.twinkleHz * common.TAU) + particle.phase));
      var alpha = particle.alpha * popIn * fadeOut * common.clamp(twinkle, 0.3, 1);
      if (alpha <= 0.004) {
        continue;
      }

      var gradient = context.createRadialGradient(x, y, 0, x, y, radius * 2.4);
      gradient.addColorStop(0, "rgba(255, 255, 255, " + (alpha * 1.05) + ")");
      gradient.addColorStop(0.34, "rgba(255, " + particle.tintG + ", " + particle.tintB + ", " + (alpha * 0.72) + ")");
      gradient.addColorStop(1, "rgba(255, " + particle.tintG + ", " + particle.tintB + ", 0)");

      context.beginPath();
      context.arc(x, y, radius * 2.4, 0, common.TAU);
      context.fillStyle = gradient;
      context.fill();
    }

    context.restore();
    winnerParticles = activeParticles;
  }

  function resolveParticleWindowTravelLimit(cx, cy, dirX, dirY, margin) {
    var safeMargin = Math.max(0, Number(margin) || 0);
    var left = safeMargin;
    var right = Math.max(left, width - safeMargin);
    var top = safeMargin;
    var bottom = Math.max(top, height - safeMargin);
    var limit = Infinity;

    if (Math.abs(dirX) > 1e-6) {
      var tx = dirX > 0 ? (right - cx) / dirX : (left - cx) / dirX;
      if (tx >= 0 && tx < limit) {
        limit = tx;
      }
    }
    if (Math.abs(dirY) > 1e-6) {
      var ty = dirY > 0 ? (bottom - cy) / dirY : (top - cy) / dirY;
      if (ty >= 0 && ty < limit) {
        limit = ty;
      }
    }

    if (!Number.isFinite(limit)) {
      return 0;
    }
    return Math.max(0, limit);
  }

  function shouldUseDarkWinnerHighlight() {
    var textColor = appearance && appearance.textColor ? appearance.textColor : DEFAULT_TEXT_COLOR;
    var rgb = hexToRgb(textColor);
    var luminance = ((0.2126 * rgb.r) + (0.7152 * rgb.g) + (0.0722 * rgb.b)) / 255;
    return luminance >= 0.84;
  }

  function drawWinnerSliceGlow(cx, cy, radius, startAngle, endAngle, alpha) {
    var safeAlpha = common.clamp(Number(alpha) || 0, 0, 1);
    if (safeAlpha <= 0) {
      return;
    }

    var glowStrength = Math.pow(safeAlpha, 0.88);
    var useDarkHighlight = shouldUseDarkWinnerHighlight();
    var fillGradient = context.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
    if (useDarkHighlight) {
      fillGradient.addColorStop(0, "rgba(0, 0, 0, " + (0.08 * glowStrength) + ")");
      fillGradient.addColorStop(0.55, "rgba(0, 0, 0, " + (0.2 * glowStrength) + ")");
      fillGradient.addColorStop(1, "rgba(0, 0, 0, " + (0.34 * glowStrength) + ")");
    } else {
      fillGradient.addColorStop(0, "rgba(255, 255, 255, " + (0.12 * glowStrength) + ")");
      fillGradient.addColorStop(0.55, "rgba(170, 255, 247, " + (0.26 * glowStrength) + ")");
      fillGradient.addColorStop(1, "rgba(92, 247, 231, " + (0.42 * glowStrength) + ")");
    }

    // Fill the winning slice so it looks visibly lit, not just outlined.
    context.save();
    context.globalCompositeOperation = useDarkHighlight ? "multiply" : "lighter";
    context.beginPath();
    context.moveTo(cx, cy);
    context.arc(cx, cy, radius, startAngle, endAngle, false);
    context.closePath();
    context.shadowColor = useDarkHighlight
      ? "rgba(0, 0, 0, " + (glowStrength * 0.68) + ")"
      : "rgba(84, 246, 232, " + (glowStrength * 0.84) + ")";
    context.shadowBlur = Math.max(22, radius * 0.2) * glowStrength;
    context.fillStyle = fillGradient;
    context.fill();
    context.restore();
  }

  function drawWinnerGlowRing(cx, cy, radius, startAngle, endAngle, alpha) {
    var safeAlpha = common.clamp(Number(alpha) || 0, 0, 1);
    if (safeAlpha <= 0) {
      return;
    }

    var ringAlpha = Math.pow(safeAlpha, 0.9);
    var useDarkHighlight = shouldUseDarkWinnerHighlight();
    context.save();
    context.globalCompositeOperation = useDarkHighlight ? "source-over" : "lighter";
    context.beginPath();
    context.arc(cx, cy, radius + 8, startAngle, endAngle);
    context.lineWidth = Math.max(5, radius * 0.02);
    context.shadowColor = useDarkHighlight
      ? "rgba(0, 0, 0, " + (ringAlpha * 0.78) + ")"
      : "rgba(138, 255, 244, " + (ringAlpha * 0.86) + ")";
    context.shadowBlur = Math.max(14, radius * 0.1);
    context.strokeStyle = useDarkHighlight
      ? "rgba(10, 10, 10, " + (ringAlpha * 0.9) + ")"
      : "rgba(214, 255, 249, " + (ringAlpha * 0.9) + ")";
    context.stroke();
    context.restore();
  }

  function resolveSpinSaberAlpha(frameTimestamp, targetAlpha) {
    var now = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    if (!spinSaberLastAt || !Number.isFinite(spinSaberLastAt)) {
      spinSaberLastAt = now;
    }

    var elapsedMs = Math.max(0, now - spinSaberLastAt);
    spinSaberLastAt = now;

    var safeTargetAlpha = common.clamp(Number(targetAlpha) || 0, 0, 1);
    var fadeMs = safeTargetAlpha > spinSaberAlpha ? SPIN_SABER_FADE_IN_MS : SPIN_SABER_FADE_OUT_MS;
    if (fadeMs <= 0) {
      spinSaberAlpha = safeTargetAlpha;
      return spinSaberAlpha;
    }

    var progress = elapsedMs / fadeMs;
    if (safeTargetAlpha > spinSaberAlpha) {
      spinSaberAlpha = Math.min(safeTargetAlpha, spinSaberAlpha + progress);
    } else if (safeTargetAlpha < spinSaberAlpha) {
      spinSaberAlpha = Math.max(safeTargetAlpha, spinSaberAlpha - progress);
    }

    return common.clamp(spinSaberAlpha, 0, 1);
  }

  function resolveSpinSaberPulse(frameTimestamp) {
    var now = Number.isFinite(frameTimestamp) ? frameTimestamp : getFrameTime();
    if (!spinSaberPulseLastAt || !Number.isFinite(spinSaberPulseLastAt)) {
      spinSaberPulseLastAt = now;
    }

    if (!spinSaberPulseNextAt || now >= spinSaberPulseNextAt) {
      spinSaberPulseTarget = common.randomRange(SPIN_SABER_PULSE_MIN, SPIN_SABER_PULSE_MAX);
      spinSaberPulseNextAt = now + common.randomRange(SPIN_SABER_PULSE_HOLD_MIN_MS, SPIN_SABER_PULSE_HOLD_MAX_MS);
    }

    var elapsedMs = Math.max(0, now - spinSaberPulseLastAt);
    spinSaberPulseLastAt = now;
    var follow = 1 - Math.exp(-elapsedMs / SPIN_SABER_PULSE_SMOOTH_MS);
    spinSaberPulseValue += (spinSaberPulseTarget - spinSaberPulseValue) * follow;
    return common.clamp(spinSaberPulseValue, SPIN_SABER_PULSE_MIN * 0.9, SPIN_SABER_PULSE_MAX);
  }

  function drawSpinSaberRim(cx, cy, radius, frameTimestamp, alpha) {
    var safeAlpha = common.clamp(Number(alpha) || 0, 0, 1);
    if (safeAlpha <= 0) {
      return;
    }

    var pulseAlpha = safeAlpha * 0.96 * resolveSpinSaberPulse(frameTimestamp);
    var ringRadius = radius + Math.max(0.8, radius * 0.003);
    var lineWidth = Math.max(2.8, radius * 0.011);
    var haloInnerRadius = radius;
    var haloOuterRadius = radius + Math.max(40, radius * 0.19);
    var haloGradient = context.createRadialGradient(
      cx,
      cy,
      haloInnerRadius,
      cx,
      cy,
      haloOuterRadius
    );
    haloGradient.addColorStop(0, "rgba(255, 255, 255, " + (pulseAlpha * 0.4) + ")");
    haloGradient.addColorStop(0.38, "rgba(255, 255, 255, " + (pulseAlpha * 0.24) + ")");
    haloGradient.addColorStop(0.7, "rgba(255, 255, 255, " + (pulseAlpha * 0.14) + ")");
    haloGradient.addColorStop(1, "rgba(255, 255, 255, 0)");

    context.save();
    context.globalCompositeOperation = "lighter";
    context.beginPath();
    context.arc(cx, cy, haloOuterRadius, 0, common.TAU, false);
    context.arc(cx, cy, haloInnerRadius, 0, common.TAU, true);
    context.closePath();
    context.fillStyle = haloGradient;
    context.fill();
    context.restore();

    context.save();
    context.globalCompositeOperation = "lighter";
    context.lineCap = "round";

    context.beginPath();
    context.arc(cx, cy, ringRadius + Math.max(3.5, radius * 0.012), 0, common.TAU);
    context.lineWidth = lineWidth * 2.35;
    context.shadowColor = "rgba(255, 255, 255, " + (pulseAlpha * 0.72) + ")";
    context.shadowBlur = Math.max(28, radius * 0.2);
    context.strokeStyle = "rgba(255, 255, 255, " + (pulseAlpha * 0.32) + ")";
    context.stroke();

    context.beginPath();
    context.arc(cx, cy, ringRadius, 0, common.TAU);
    context.lineWidth = lineWidth * 1.35;
    context.shadowColor = "rgba(255, 255, 255, " + (pulseAlpha * 0.82) + ")";
    context.shadowBlur = Math.max(18, radius * 0.13);
    context.strokeStyle = "rgba(255, 255, 255, " + (pulseAlpha * 0.42) + ")";
    context.stroke();

    context.beginPath();
    context.arc(cx, cy, ringRadius, 0, common.TAU);
    context.lineWidth = lineWidth * 0.55;
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(255, 255, 255, " + (pulseAlpha * 0.64) + ")";
    context.stroke();

    context.restore();
  }

  function resolveWinnerHighlightInAlpha(frameTimestamp) {
    if (!winnerHighlightInStartedAt || !Number.isFinite(frameTimestamp)) {
      return WINNER_HIGHLIGHT_BASE_ALPHA;
    }

    var elapsed = Math.max(0, frameTimestamp - winnerHighlightInStartedAt);
    if (elapsed >= WINNER_HIGHLIGHT_IN_MS) {
      winnerHighlightInStartedAt = 0;
      return WINNER_HIGHLIGHT_BASE_ALPHA;
    }

    var progress = common.clamp(elapsed / WINNER_HIGHLIGHT_IN_MS, 0, 1);
    var pulse = 0.55 + 0.45 * Math.sin(common.TAU * WINNER_HIGHLIGHT_PULSE_IN_HZ * elapsed / 1000);
    return WINNER_HIGHLIGHT_BASE_ALPHA * progress * common.clamp(pulse, 0.08, 1);
  }

  function angularDistance(a, b) {
    var delta = Math.abs(common.normalizeAngle(a - b));
    if (delta > Math.PI) {
      return common.TAU - delta;
    }
    return delta;
  }

  function resolveArcHighlightWeight(sliceMid, sliceAngle, arcStartAngle, arcEndAngle) {
    var arcSpan = common.normalizeAngle(arcEndAngle - arcStartAngle);
    if (!Number.isFinite(arcSpan) || arcSpan <= 0) {
      arcSpan = sliceAngle;
    }
    var arcMid = common.normalizeAngle(arcStartAngle + arcSpan / 2);
    var distance = angularDistance(sliceMid, arcMid);
    var influence = Math.max(sliceAngle * 0.5, arcSpan * 0.5, 0.0001);
    return common.clamp(1 - (distance / influence), 0, 1);
  }

  function drawWheel(cx, cy, radius, list, frameTimestamp) {
    var spinSaberTargetAlpha = 0;
    if (spinning && spinState && spinState.phase && spinState.phase !== "anticipation") {
      spinSaberTargetAlpha = 0.68;
      if (spinState.phase === "main") {
        var currentOmega = Math.abs(Number(spinState.omega) || 0);
        var omegaThreshold = Math.max(Number(spinState.omegaThreshold) || 0.03, 0.0001);
        var fadeStartOmega = omegaThreshold * SPIN_SABER_FADE_OUT_SPEED_WINDOW;
        if (currentOmega <= fadeStartOmega) {
          var fadeProgress = common.clamp(
            (currentOmega - omegaThreshold) / Math.max(fadeStartOmega - omegaThreshold, 0.0001),
            0,
            1
          );
          spinSaberTargetAlpha *= fadeProgress;
        }
      }
    }
    var spinSaberLevel = resolveSpinSaberAlpha(frameTimestamp, spinSaberTargetAlpha);
    var count = list.length;
    if (count === 0) {
      drawEmptyWheel(cx, cy, radius);
      if (spinSaberLevel > 0.01) {
        drawSpinSaberRim(cx, cy, radius, frameTimestamp, spinSaberLevel);
      }
      return;
    }

    var sliceAngle = common.TAU / count;
    var labelStyles = resolveLabelLayout(list, radius, sliceAngle);
    var shadowScale = Math.max(1, radius / 320);
    var inHighlightArc = null;
    var inHighlightAlpha = 0;

    if (!spinning && winnerRecord && winnerRecord.index >= 0 && winnerRecord.index < count) {
      var winnerMid = rotation + winnerRecord.index * sliceAngle;
      winnerHighlightLockedArc = {
        startAngle: winnerMid - sliceAngle / 2,
        endAngle: winnerMid + sliceAngle / 2
      };
      inHighlightArc = winnerHighlightLockedArc;
      inHighlightAlpha = resolveWinnerHighlightInAlpha(frameTimestamp);
    } else if (!spinning && awaitingContinue && winnerHighlightLockedArc) {
      inHighlightArc = winnerHighlightLockedArc;
      inHighlightAlpha = resolveWinnerHighlightInAlpha(frameTimestamp);
    }

    // Compact shadow: denser and closer to the wheel.
    context.save();
    context.beginPath();
    context.arc(cx, cy, radius, 0, common.TAU);
    context.shadowColor = "rgba(0, 0, 0, 0.78)";
    context.shadowBlur = 22 * shadowScale;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = Math.round(8 * shadowScale);
    context.fillStyle = "rgba(0, 0, 0, 0.34)";
    context.fill();
    context.restore();

    context.save();
    context.beginPath();
    context.arc(cx, cy, radius + 1, 0, common.TAU);
    context.lineWidth = Math.max(4, radius * 0.016);
    context.shadowColor = "rgba(0, 0, 0, 0.66)";
    context.shadowBlur = 12 * shadowScale;
    context.shadowOffsetX = 0;
    context.shadowOffsetY = Math.round(4 * shadowScale);
    context.strokeStyle = WHEEL_OUTLINE_COLOR;
    context.stroke();
    context.restore();

    for (var i = 0; i < count; i += 1) {
      var mid = rotation + i * sliceAngle;
      var start = mid - sliceAngle / 2;
      var end = mid + sliceAngle / 2;
      var labelStyle = labelStyles[i];
      var labelRadius = labelStyle.radius;

      context.beginPath();
      context.moveTo(cx, cy);
      context.arc(cx, cy, radius, start, end, false);
      context.closePath();
      context.fillStyle = colorForSlice(i, count);
      context.fill();
      var highlightAlpha = 0;
      if (inHighlightArc && inHighlightAlpha > 0) {
        highlightAlpha = Math.max(
          highlightAlpha,
          resolveArcHighlightWeight(
            mid,
            sliceAngle,
            inHighlightArc.startAngle,
            inHighlightArc.endAngle
          ) * inHighlightAlpha
        );
      }
      if (highlightAlpha > 0.01) {
        drawWinnerSliceGlow(cx, cy, radius, start, end, highlightAlpha);
      }

      context.save();
      context.beginPath();
      context.moveTo(cx, cy);
      context.arc(cx, cy, radius - 12, start + 0.003, end - 0.003, false);
      context.closePath();
      context.clip();
      context.translate(cx + Math.cos(mid) * labelRadius, cy + Math.sin(mid) * labelRadius);
      context.rotate(mid);
      context.textAlign = "right";
      context.textBaseline = "middle";
      context.font = "700 " + labelStyle.fontSize + "px " + WHEEL_FONT_FAMILY;
      context.fillStyle = appearance.textColor;
      if (labelStyle.scaleX !== 1) {
        context.scale(labelStyle.scaleX, 1);
      }
      context.fillText(list[i], 0, 0);
      context.restore();
    }

    if (spinSaberLevel > 0.01) {
      drawSpinSaberRim(cx, cy, radius, frameTimestamp, spinSaberLevel);
    }
    if (inHighlightArc && inHighlightAlpha > 0.01) {
      drawWinnerGlowRing(
        cx,
        cy,
        radius,
        inHighlightArc.startAngle,
        inHighlightArc.endAngle,
        inHighlightAlpha
      );
    }

  }

  function drawFrame(frameTimestamp) {
    drawBackground();

    var cx = width / 2;
    var cy = height / 2;
    var radius = Math.min(width, height) * 0.35;
    var list = spinning ? activeEntries : entries;

    context.save();
    applyWinnerZoomTransform(cx, cy, radius, list, frameTimestamp);
    drawWheel(cx, cy, radius, list, frameTimestamp);
    drawPointer(cx, cy, radius);
    drawHub(cx, cy, radius);
    drawWinnerParticles(frameTimestamp, cx, cy);
    context.restore();
  }

  function tick(timestamp) {
    if (spinning && spinState) {
      if (spinState.phase === "anticipation") {
        if (!spinState.anticipationStartAt) {
          spinState.anticipationStartAt = timestamp;
        }
        if (!spinState.lastAt) {
          spinState.lastAt = timestamp;
        }

        var anticipationElapsed = timestamp - spinState.anticipationStartAt;
        var anticipationProgress = common.clamp(
          anticipationElapsed / spinState.anticipationDurationMs,
          0,
          1
        );
        var anticipationEase;
        if (anticipationProgress <= spinState.anticipationPeakAt) {
          var pullProgress = anticipationProgress / spinState.anticipationPeakAt;
          anticipationEase = 1 - Math.pow(1 - pullProgress, 3);
        } else {
          var releaseProgress = (anticipationProgress - spinState.anticipationPeakAt) / (1 - spinState.anticipationPeakAt);
          anticipationEase = 1 - releaseProgress * releaseProgress;
        }
        var anticipationDt = Math.min((timestamp - spinState.lastAt) / 1000, 0.05);
        var previousRotation = rotation;
        rotation = common.normalizeAngle(
          spinState.anticipationFrom + spinState.anticipationDelta * anticipationEase
        );
        if (anticipationDt > 0) {
          var anticipationDeltaAngle = rotation - previousRotation;
          if (anticipationDeltaAngle > Math.PI) {
            anticipationDeltaAngle -= common.TAU;
          } else if (anticipationDeltaAngle < -Math.PI) {
            anticipationDeltaAngle += common.TAU;
          }
          spinState.omega = anticipationDeltaAngle / anticipationDt;
        }
        spinState.lastAt = timestamp;

        if (anticipationProgress >= 1) {
          spinState.phase = "launch";
          spinState.launchStartAt = timestamp;
          spinState.launchOmegaFrom = spinState.omega;
          if (!Number.isFinite(spinState.launchOmegaFrom)) {
            spinState.launchOmegaFrom = 0;
          }
          if (spinState.launchOmegaFrom * spinState.targetOmega < 0) {
            spinState.launchOmegaFrom = spinState.targetOmega * 0.16;
          }
          spinState.lastAt = timestamp;
          spinState.omega = spinState.launchOmegaFrom;
        }
      } else if (spinState.phase === "launch") {
        if (!spinState.launchStartAt) {
          spinState.launchStartAt = timestamp;
        }
        if (!spinState.lastAt) {
          spinState.lastAt = timestamp;
        }

        var launchDt = Math.min((timestamp - spinState.lastAt) / 1000, 0.05);
        spinState.lastAt = timestamp;

        var launchElapsed = timestamp - spinState.launchStartAt;
        var launchProgress = common.clamp(launchElapsed / spinState.launchDurationMs, 0, 1);
        var launchEase = 1 - Math.pow(1 - launchProgress, 3);
        var nextOmega =
          spinState.launchOmegaFrom + (spinState.targetOmega - spinState.launchOmegaFrom) * launchEase;
        rotation = common.normalizeAngle(rotation + ((spinState.omega + nextOmega) * 0.5) * launchDt);
        spinState.omega = nextOmega;

        if (launchProgress >= 1) {
          spinState.phase = "main";
          spinState.startAt = timestamp;
          spinState.lastAt = timestamp;
          spinState.omega = spinState.targetOmega;
        }
      } else {
        if (!spinState.lastAt) {
          spinState.lastAt = timestamp;
        }

        var dt = Math.max(0, (timestamp - spinState.lastAt) / 1000);
        spinState.lastAt = timestamp;

        if (dt > 0) {
          if (spinState.drag > 1e-6) {
            var decay = Math.exp(-spinState.drag * dt);
            var deltaRotation = spinState.omega * (1 - decay) / spinState.drag;
            rotation = common.normalizeAngle(rotation + deltaRotation);
            spinState.omega *= decay;
          } else {
            rotation = common.normalizeAngle(rotation + spinState.omega * dt);
          }
        }

        var elapsed = timestamp - spinState.startAt;
        maybeStartWinnerZoom(timestamp);
        if (elapsed >= spinState.minSpinMs && Math.abs(spinState.omega) < spinState.omegaThreshold) {
          finalizeSpin(timestamp);
        }
      }
      maybePlaySpinTick(timestamp);
    }

    if (isActiveRenderer && roomRef && (spinning || awaitingContinue)) {
      publishActiveRendererHeartbeat(false);
    }

    drawFrame(timestamp);
    requestAnimationFrame(tick);
  }

  function handleAdminStateSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    if (!payload || typeof payload !== "object") {
      return;
    }
    applyAdminState(payload);
  }

  function isCommandFresh(timestampValue, maxAgeMs) {
    var sentAt = Number(timestampValue);
    if (!Number.isFinite(sentAt) || sentAt <= 0) {
      return true;
    }
    return Date.now() - sentAt <= maxAgeMs;
  }

  function processSpinCommandPayload(payload) {
    if (!payload || typeof payload !== "object" || !payload.commandId) {
      return;
    }
    if (payload.commandId === lastSpinCommandId) {
      return;
    }
    if (!isCommandFresh(payload.requestedAt, SPIN_COMMAND_RECOVERY_MAX_AGE_MS)) {
      lastSpinCommandId = payload.commandId;
      return;
    }
    if (!isActiveRenderer) {
      return;
    }
    lastSpinCommandId = payload.commandId;
    if (typeof payload.adminSessionId === "string" && payload.adminSessionId) {
      activeAdminSessionId = payload.adminSessionId;
    }
    startSpin(payload);
  }

  function processContinueCommandPayload(payload) {
    if (!payload || typeof payload !== "object" || !payload.commandId) {
      return;
    }
    if (payload.commandId === lastContinueCommandId) {
      return;
    }
    if (!isCommandFresh(payload.continuedAt, CONTINUE_COMMAND_RECOVERY_MAX_AGE_MS)) {
      lastContinueCommandId = payload.commandId;
      return;
    }
    if (!isActiveRenderer) {
      return;
    }
    if (!awaitingContinue) {
      lastContinueCommandId = payload.commandId;
      return;
    }
    lastContinueCommandId = payload.commandId;
    if (typeof payload.adminSessionId === "string" && payload.adminSessionId) {
      activeAdminSessionId = payload.adminSessionId;
    }
    continueAfterWinner();
  }

  function adoptInFlightCommands() {
    if (!roomRef || !isActiveRenderer) {
      return;
    }
    roomRef.child("spinResult").once("value").then(function (snapshot) {
      if (!roomRef || !isActiveRenderer) {
        return;
      }
      var latestResult = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
      var latestResultSpinId = latestResult && typeof latestResult.spinId === "string" ? latestResult.spinId : "";
      roomRef.child("spinCommand").once("value").then(function (commandSnapshot) {
        if (!roomRef || !isActiveRenderer) {
          return;
        }
        var payload = commandSnapshot && typeof commandSnapshot.val === "function" ? commandSnapshot.val() : null;
        if (
          payload &&
          typeof payload === "object" &&
          payload.commandId &&
          latestResultSpinId &&
          typeof payload.spinId === "string" &&
          payload.spinId === latestResultSpinId
        ) {
          lastSpinCommandId = payload.commandId;
          return;
        }
        var adoptedPayload = payload;
        if (payload && typeof payload === "object") {
          adoptedPayload = Object.assign({}, payload);
          if (payload.spinPlan && typeof payload.spinPlan === "object") {
            adoptedPayload.spinPlan = Object.assign({}, payload.spinPlan, {
              baseRotation: common.normalizeAngle(rotation)
            });
          }
        }
        processSpinCommandPayload(adoptedPayload);
      }).catch(function () {
        // no-op
      });
    }).catch(function () {
      // no-op
    });
    roomRef.child("continueCommand").once("value").then(function (snapshot) {
      if (!roomRef || !isActiveRenderer) {
        return;
      }
      var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
      processContinueCommandPayload(payload);
    }).catch(function () {
      // no-op
    });
  }

  function handleActiveRendererSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    updateActiveRendererSnapshot(payload);
    if (!isActiveRenderer && !spinning && Number.isFinite(activeRendererRotation)) {
      rotation = common.normalizeAngle(activeRendererRotation);
    }
    monitorActiveRenderer();
  }

  function handleSpinCommandSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    processSpinCommandPayload(payload);
  }

  function handleContinueCommandSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    processContinueCommandPayload(payload);
  }

  function connectRoom() {
    var previousRoomRef = roomRef;
    var previousWasActiveRenderer = isActiveRenderer;
    clearRoomSubscriptions();
    clearPresenceTimer();
    clearRendererMonitorTimer();
    if (previousRoomRef) {
      try {
        previousRoomRef.child("displayPresence").onDisconnect().cancel();
      } catch (error) {
        // no-op
      }
      try {
        previousRoomRef.child(ACTIVE_RENDERER_NODE_KEY).onDisconnect().cancel();
      } catch (error) {
        // no-op
      }
      if (previousWasActiveRenderer) {
        removeDisplayPresenceIfOwned(previousRoomRef);
        removeActiveRendererIfOwned(previousRoomRef);
      }
    }
    resetRuntimeSpinState();
    roomRef = null;
    lastSpinCommandId = "";
    lastContinueCommandId = "";
    lastSpinResultWriteAt = 0;
    activeAdminSessionId = "";
    appliedAdminStateId = "";
    appliedEntriesSignature = "";
    isActiveRenderer = false;
    activeRendererSessionId = "";
    activeRendererLastSeen = 0;
    activeRendererRotation = common.normalizeAngle(rotation);
    rendererClaimInFlight = false;
    nextRendererClaimAt = 0;
    takeoverRequestInFlight = false;
    lastRendererHeartbeatAt = 0;
    updateRendererUiState();

    if (!roomId) {
      setStateText("Event ID belum tersedia. Buka halaman display melalui panel admin.");
      return false;
    }

    if (!common.isValidRoomAccessKey(roomAccessKey)) {
      setStateText("Kunci akses display tidak valid. Gunakan tautan display terbaru dari panel admin.");
      return false;
    }

    if (!authReady) {
      setStateText("Menyiapkan koneksi aman...");
      return false;
    }

    roomRef = common.createRoomRef(roomId, roomAccessKey);
    if (!roomRef) {
      setStateText("Layanan sinkronisasi aman belum siap. Lengkapi konfigurasi lalu muat ulang halaman.");
      return false;
    }
    touchRoomMeta("display-connect", Date.now());

    attachRoomListener(roomRef.child("adminState"), "value", handleAdminStateSnapshot);
    attachRoomListener(roomRef.child(ACTIVE_RENDERER_NODE_KEY), "value", handleActiveRendererSnapshot);
    attachRoomListener(roomRef.child("spinCommand"), "value", handleSpinCommandSnapshot);
    attachRoomListener(roomRef.child("continueCommand"), "value", handleContinueCommandSnapshot);

    presenceTimer = setInterval(publishPresence, 2000);
    rendererMonitorTimer = setInterval(monitorActiveRenderer, ACTIVE_RENDERER_MONITOR_MS);
    setStateText("Terhubung ke Event ID: " + roomId + ". Menentukan renderer aktif...");
    claimActiveRenderer(false).then(function () {
      monitorActiveRenderer();
    }).catch(function (error) {
      if (common && typeof common.reportClientIndicator === "function") {
        common.reportClientIndicator("DisplayRendererClaimFailed", "Gagal klaim renderer aktif.", {
          key: "display_renderer_claim_failed",
          severity: "warning",
          cooldownMs: 30000,
          tags: ["renderer", "realtime_sync"],
          context: {
            roomId: roomId || "-",
            code: String((error && (error.code || error.message)) || "-").slice(0, 240)
          },
          roomId: roomId || ""
        });
      }
      monitorActiveRenderer();
    });
    monitorActiveRenderer();
    return true;
  }

  function getDisplayAuthErrorCode(error) {
    return String((error && (error.code || error.message)) || "").trim();
  }

  function isTransientDisplayAuthError(error) {
    var codeText = getDisplayAuthErrorCode(error).toLowerCase();
    return (
      codeText.indexOf("firebase_auth_backoff_active") >= 0 ||
      codeText.indexOf("auth/network-request-failed") >= 0 ||
      codeText.indexOf("network request failed") >= 0 ||
      codeText.indexOf("auth/internal-error") >= 0 ||
      codeText.indexOf("timeout") >= 0 ||
      codeText.indexOf("timed out") >= 0 ||
      codeText.indexOf("service unavailable") >= 0 ||
      codeText.indexOf("unavailable") >= 0 ||
      codeText.indexOf("auth/too-many-requests") >= 0 ||
      codeText.indexOf("too many requests") >= 0 ||
      codeText.indexOf("request failed") >= 0
    );
  }

  function getDisplayAuthRetryDelayMs(attemptIndex) {
    var step = Math.max(0, Math.round(Number(attemptIndex) || 0));
    var baseDelay = DISPLAY_ANON_AUTH_RETRY_BASE_DELAY_MS * Math.pow(2, step);
    var boundedDelay = Math.min(DISPLAY_ANON_AUTH_RETRY_MAX_DELAY_MS, Math.round(baseDelay));
    var jitter = Math.floor(common.secureUnitRandom() * 280);
    return Math.min(DISPLAY_ANON_AUTH_RETRY_MAX_DELAY_MS, boundedDelay + jitter);
  }

  function finalizeDisplayBootstrapAuthFailure(error, isTransient) {
    authReady = true;
    var connectedWithFallback = connectRoom();
    if (connectedWithFallback) {
      setStateText("Display terhubung. Mode fallback aktif saat autentikasi anonymous belum tersedia.");
      if (!isTransient && common && typeof common.reportClientIndicator === "function") {
        common.reportClientIndicator(
          "DisplayAnonymousAuthBypassed",
          "Autentikasi anonymous display dilewati, mode fallback aktif.",
          {
            key: "display_anonymous_auth_bypassed",
            severity: "info",
            cooldownMs: 10 * 60 * 1000,
            tags: ["auth", "realtime_sync", "fallback_mode"],
            context: {
              roomId: roomId || "-",
              code: getDisplayAuthErrorCode(error).slice(0, 240) || "-",
              attempts: authAttemptCount,
              transient: Boolean(isTransient)
            },
            roomId: roomId || ""
          }
        );
      }
      return;
    }

    if (common && typeof common.reportClientIndicator === "function") {
      common.reportClientIndicator("DisplayAnonymousAuthFailed", "Autentikasi anonymous display gagal.", {
        key: "display_anonymous_auth_failed",
        severity: "warning",
        cooldownMs: 60000,
        tags: ["auth", "realtime_sync"],
        context: {
          roomId: roomId || "-",
          code: getDisplayAuthErrorCode(error).slice(0, 240) || "-",
          attempts: authAttemptCount,
          transient: Boolean(isTransient)
        },
        roomId: roomId || ""
      });
    }
    setStateText("Koneksi aman bermasalah dan fallback belum tersambung. Periksa koneksi lalu muat ulang.");
  }

  function attemptDisplayAnonymousAuth(attemptIndex) {
    clearAuthRetryTimer();
    authAttemptCount = Math.max(1, Math.round(Number(attemptIndex) || 0) + 1);
    setStateText("Menyiapkan koneksi aman...");

    common.ensureAnonymousAuth({
      optional: false,
      maxAttempts: 1,
      resetBackoff: attemptIndex === 0
    }).then(function (user) {
      authReady = true;
      if (user) {
        setStateText("Koneksi aman aktif. Menyambungkan display...");
      }
      connectRoom();
    }).catch(function (error) {
      var transientFailure = isTransientDisplayAuthError(error);
      var nextAttemptIndex = Math.round(Number(attemptIndex) || 0) + 1;
      if (transientFailure && nextAttemptIndex < DISPLAY_ANON_AUTH_MAX_ATTEMPTS) {
        var delayMs = getDisplayAuthRetryDelayMs(nextAttemptIndex - 1);
        var retryLabel = nextAttemptIndex + 1;
        setStateText(
          "Koneksi aman belum stabil. Mencoba ulang (" +
            retryLabel +
            "/" +
            DISPLAY_ANON_AUTH_MAX_ATTEMPTS +
            ")..."
        );
        authRetryTimer = setTimeout(function () {
          attemptDisplayAnonymousAuth(nextAttemptIndex);
        }, delayMs);
        return;
      }
      finalizeDisplayBootstrapAuthFailure(error, transientFailure);
    });
  }

  function bootstrapSecureRealtime() {
    attemptDisplayAnonymousAuth(0);
  }

  function init() {
    ui.winnerBanner.addEventListener("animationend", function (event) {
      if (event.animationName === "winner-bump-out" && ui.winnerBanner.classList.contains("bump-out")) {
        finishWinnerHide();
      }
    });
    if (ui.takeoverBtn) {
      ui.takeoverBtn.addEventListener("click", function () {
        if (!roomRef || rendererClaimInFlight) {
          return;
        }
        takeoverRequestInFlight = true;
        updateRendererUiState();
        claimActiveRenderer(true).then(function (committed) {
          if (committed) {
            setStateText("Renderer aktif berhasil dialihkan ke browser ini.");
            return;
          }
          setStateText("Pengalihan renderer belum berhasil. Coba lagi.");
        }).catch(function (error) {
          if (common && typeof common.reportClientIndicator === "function") {
            common.reportClientIndicator("DisplayTakeoverFailed", "Pengalihan renderer gagal.", {
              key: "display_takeover_failed",
              severity: "warning",
              cooldownMs: 30000,
              tags: ["renderer", "takeover"],
              context: {
                roomId: roomId || "-",
                code: String((error && (error.code || error.message)) || "-").slice(0, 240)
              },
              roomId: roomId || ""
            });
          }
          setStateText("Pengalihan renderer gagal. Periksa koneksi lalu coba lagi.");
        }).finally(function () {
          takeoverRequestInFlight = false;
          updateRendererUiState();
        });
      });
    }

    updateRendererUiState();
    applyWinnerRibbonTheme();
    resizeCanvas();
    bootstrapSecureRealtime();
    window.addEventListener("pointerdown", unlockSpinTickAudio, { passive: true });
    window.addEventListener("keydown", unlockSpinTickAudio);
    window.addEventListener("beforeunload", function () {
      clearRoomSubscriptions();
      clearPresenceTimer();
      clearRendererMonitorTimer();
      clearAuthRetryTimer();
      clearWinnerHideTimer();
      clearWinnerRevealTimer();
      if (roomRef) {
        if (!isActiveRenderer) {
          try {
            roomRef.child("displayPresence").onDisconnect().cancel();
          } catch (error) {
            // no-op
          }
          try {
            roomRef.child(ACTIVE_RENDERER_NODE_KEY).onDisconnect().cancel();
          } catch (error) {
            // no-op
          }
        }
        removeDisplayPresenceIfOwned(roomRef);
        removeActiveRendererIfOwned(roomRef);
      }
    });
    window.addEventListener("resize", resizeCanvas);
    requestAnimationFrame(tick);
  }

  init();
})();
