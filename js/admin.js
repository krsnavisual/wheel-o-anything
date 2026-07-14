(function () {
  "use strict";

  var common = window.WheelCommon;
  if (!common) {
    return;
  }

  var ui = {
    entriesTabNamesBtn: document.getElementById("entriesTabNamesBtn"),
    entriesTabWinnersBtn: document.getElementById("entriesTabWinnersBtn"),
    entriesTabNamesPanel: document.getElementById("entriesTabNamesPanel"),
    entriesTabWinnersPanel: document.getElementById("entriesTabWinnersPanel"),
    entriesInput: document.getElementById("entriesInput"),
    pasteEntriesBtn: document.getElementById("pasteEntriesBtn"),
    entriesEventRequiredOverlay: document.getElementById("entriesEventRequiredOverlay"),
    shuffleEntriesBtn: document.getElementById("shuffleEntriesBtn"),
    sortEntriesBtn: document.getElementById("sortEntriesBtn"),
    clearEntriesBtn: document.getElementById("clearEntriesBtn"),
    entryCount: document.getElementById("entryCount"),
    entryCountText: document.getElementById("entryCountText"),
    entryCountChecks: document.getElementById("entryCountChecks"),
    winnerHistoryList: document.getElementById("winnerHistoryList"),
    winnerHistoryEmpty: document.getElementById("winnerHistoryEmpty"),
    exportWinnerHistoryBtn: document.getElementById("exportWinnerHistoryBtn"),
    clearWinnerHistoryBtn: document.getElementById("clearWinnerHistoryBtn"),
    roomIdInput: document.getElementById("roomIdInput"),
    roomVerifiedBadge: document.getElementById("roomVerifiedBadge"),
    minSpinSeconds: document.getElementById("minSpinSeconds"),
    minSpinSecondsValue: document.getElementById("minSpinSecondsValue"),
    winnerCategoryInput: document.getElementById("winnerCategoryInput"),
    winnerPrizeInput: document.getElementById("winnerPrizeInput"),
    autoRemoveWinner: document.getElementById("autoRemoveWinner"),
    slicePalette: document.getElementById("slicePalette"),
    customAppearanceControls: document.getElementById("customAppearanceControls"),
    customColorCountRadios: document.querySelectorAll("input[name='customColorCount']"),
    customColor1: document.getElementById("customColor1"),
    customColor2: document.getElementById("customColor2"),
    customColor3: document.getElementById("customColor3"),
    customColor4: document.getElementById("customColor4"),
    customColor3Wrap: document.getElementById("customColor3Wrap"),
    customColor4Wrap: document.getElementById("customColor4Wrap"),
    sliceTextColorSwitch: document.getElementById("sliceTextColorSwitch"),
    winnerZoomEnabled: document.getElementById("winnerZoomEnabled"),
    spinTickAudioEnabled: document.getElementById("spinTickAudioEnabled"),
    palettePreview: document.getElementById("palettePreview"),
    generateDisplayLinkBtn: document.getElementById("generateDisplayLinkBtn"),
    adminRoleBadge: document.getElementById("adminRoleBadge"),
    adminRoleBadgeLabel: document.getElementById("adminRoleBadgeLabel"),
    spinBtn: document.getElementById("spinBtn"),
    panelIndicatorDisplay: document.getElementById("panelIndicatorDisplay"),
    panelIndicatorRound: document.getElementById("panelIndicatorRound"),
    panelIndicatorEntries: document.getElementById("panelIndicatorEntries"),
    statusToastStack: document.getElementById("statusToastStack"),
    pageLoader: document.getElementById("pageLoader"),
    entriesPanelLoader: document.getElementById("entriesPanelLoader"),
    entriesPanelLoaderText: document.getElementById("entriesPanelLoaderText"),
    lastWinnerValue: document.getElementById("lastWinnerValue"),
    lastWinnerMeta: document.getElementById("lastWinnerMeta"),
    winnerDecisionDialog: document.getElementById("winnerDecisionDialog"),
    winnerDecisionMessage: document.getElementById("winnerDecisionMessage"),
    winnerDecisionRestoreBtn: document.getElementById("winnerDecisionRestoreBtn"),
    winnerDecisionDeleteBtn: document.getElementById("winnerDecisionDeleteBtn"),
    winnerDecisionCancelBtn: document.getElementById("winnerDecisionCancelBtn"),
    takeOverConfirmDialog: document.getElementById("takeOverConfirmDialog"),
    takeOverConfirmAcceptBtn: document.getElementById("takeOverConfirmAcceptBtn"),
    takeOverConfirmCancelBtn: document.getElementById("takeOverConfirmCancelBtn"),
    clearEntriesConfirmDialog: document.getElementById("clearEntriesConfirmDialog"),
    clearEntriesConfirmAcceptBtn: document.getElementById("clearEntriesConfirmAcceptBtn"),
    clearEntriesConfirmCancelBtn: document.getElementById("clearEntriesConfirmCancelBtn"),
    exportChoiceDialog: document.getElementById("exportChoiceDialog"),
    exportChoiceWhatsappBtn: document.getElementById("exportChoiceWhatsappBtn"),
    exportChoiceTxtBtn: document.getElementById("exportChoiceTxtBtn"),
    exportChoiceCancelBtn: document.getElementById("exportChoiceCancelBtn"),
    feedbackTriggerBtn: document.getElementById("feedbackTriggerBtn"),
    feedbackDialog: document.getElementById("feedbackDialog"),
    feedbackForm: document.getElementById("feedbackForm"),
    feedbackNameInput: document.getElementById("feedbackNameInput"),
    feedbackMessageInput: document.getElementById("feedbackMessageInput"),
    feedbackMessageCounter: document.getElementById("feedbackMessageCounter"),
    feedbackCancelBtn: document.getElementById("feedbackCancelBtn"),
    feedbackSubmitBtn: document.getElementById("feedbackSubmitBtn")
  };

  function getOrCreateAdminSessionId() {
    var storage = null;
    var key = "wheel-admin-session-id-v1";
    try {
      storage = window.sessionStorage;
    } catch (error) {
      storage = null;
    }

    if (storage) {
      try {
        var existing = String(storage.getItem(key) || "").trim();
        if (existing) {
          return existing.slice(0, 128);
        }
      } catch (error) {
        // no-op
      }
    }

    var created = common.randomId("admin");
    if (storage) {
      try {
        storage.setItem(key, created);
      } catch (error) {
        // no-op
      }
    }
    return created;
  }

  var roomId = common.getRoomIdFromUrl();
  var roomAccessKey = common.getRoomAccessKeyFromUrl();
  var adminSessionId = getOrCreateAdminSessionId();
  var adminClientId = typeof common.getOrCreateClientIdentity === "function"
    ? common.getOrCreateClientIdentity()
    : common.randomId("client");
  var roomRef = null;
  var roomUnsubscribers = [];
  var presenceTimer = 0;
  var presenceMonitorTimer = 0;
  var lastSpinResultId = "";
  var lastKnownDisplayRotation = NaN;
  var lastDisplaySeenAt = 0;
  var displayReconnectGraceUntilMs = 0;
  var lastDisplayClientLabel = "";
  var displayReady = false;
  var hasDisplayLinkBeenClicked = false;
  var isSpinning = false;
  var activeSpinId = null;
  var activeSpinAutoRemove = false;
  var spinTimeoutHandle = 0;
  var activeEntriesTab = "names";
  var winnerHistory = [];
  var awaitingContinue = false;
  var pendingWinnerName = "";
  var pendingWinnerAutoRemove = false;
  var CUSTOM_PALETTE_VALUE = "__custom__";
  var SPIN_BUTTON_LABEL = "SPIN";
  var READY_BUTTON_LABEL = "READY";
  var ACTIVE_ADMIN_NODE_KEY = "activeAdmin";
  var ACTIVE_ADMIN_STALE_MS = 7000;
  var ACTIVE_ADMIN_MONITOR_MS = 1200;
  var ACTIVE_ADMIN_RETRY_MS = 1400;
  var DISPLAY_SPIN_STALE_MS = 15000;
  var DISPLAY_UI_STALE_MS = 30000;
  var DISPLAY_RECONNECT_GRACE_MS = 8000;
  var SPIN_RESULT_RECOVERY_MAX_AGE_MS = 15 * 60 * 1000;
  var WINNER_HISTORY_MAX = 200;
  var LOCAL_STORAGE_PREFIX = "wheel-admin-state-v1:";
  var ROOM_KEY_STORAGE_PREFIX = "wheel-admin-room-key-v1:";
  var ROOM_DISPLAY_STORAGE_PREFIX = "wheel-admin-room-display-v1:";
  var ADMIN_STATE_MIN_WRITE_INTERVAL_MS = 180;
  var SPIN_COMMAND_MIN_INTERVAL_MS = 600;
  var SPIN_COMMAND_START_DELAY_MS = 320;
  var CONTINUE_COMMAND_MIN_INTERVAL_MS = 350;
  var PAGE_LOADER_MIN_MS = 900;
  var DEFAULT_ENTRIES_LOADING_TEXT = "Memuat data peserta...";
  var DEFAULT_STATUS_MESSAGE = "Silakan isi Event ID untuk memulai sinkronisasi.";
  var INITIAL_WELCOME_TOAST_MESSAGE = "Selamat datang di Panel Admin.";
  var EVENT_ID_REQUIRED_TOAST_MESSAGE = "Isi Event ID untuk mengaktifkan fitur.";
  var EVENT_ID_EMPTY_TOAST_MESSAGE = "Event ID belum dibuat.";
  var INITIAL_TOAST_RETRY_MS = 180;
  var INITIAL_TOAST_MAX_WAIT_MS = 7000;
  var DEFAULT_CUSTOM_COLORS = ["#8b5cf6", "#14c7b8", "#b48cff", "#ffd166"];
  var DEFAULT_TEXT_COLOR = "#000000";
  var ADMIN_CANONICAL_ORIGIN = "https://wheel.krsnavisual.com";
  var ADMIN_ALIAS_HOSTS = {
    "krsnavisual.com": true,
    "www.krsnavisual.com": true
  };
  var ADMIN_PAGE_PATH = window.location.protocol === "file:" ? "./index.html" : "/";
  var DISPLAY_PAGE_PATH = window.location.protocol === "file:" ? "./display.html" : "/display";
  var ROOM_META_NODE_KEY = "meta";
  var RETENTION_WARNING_AFTER_DAYS = 2;
  var RETENTION_HARD_DELETE_AFTER_DAYS = 3;
  var TOAST_HIDE_DELAY_MS = 3800;
  var TOAST_DEDUP_WINDOW_MS = 1800;
  var TOAST_MAX_ITEMS = 3;
  var TOAST_RATE_WINDOW_MS = 10000;
  var TOAST_RATE_LIMIT = 8;
  var TOAST_SUPPRESS_NOTICE_COOLDOWN_MS = 16000;
  var TOAST_SUPPRESS_MESSAGE = "Notifikasi dipadatkan.";
  var ENTRIES_ACTION_MIN_INTERVAL_MS = 90;
  var ADMIN_STATE_DEBOUNCE_MS = 220;
  var EVENT_ID_AUTO_COMMIT_DELAY_MS = 2000;
  var MAX_DISPLAY_ENTRIES = 1000;
  var DISABLED_FEATURE_TAP_MAX_MOVE_PX = 12;
  var DISABLED_FEATURE_TAP_MAX_DURATION_MS = 900;
  var FEEDBACK_NAME_MAX_LENGTH = 80;
  var FEEDBACK_MESSAGE_MAX_LENGTH = 500;
  var DISABLED_FEATURE_SELECTOR =
    "button[disabled], input[disabled], select[disabled], textarea[readonly], [aria-disabled='true'], .text-color-switch.is-disabled, .audio-tick-icon-toggle.is-disabled, #entriesEventRequiredOverlay";
  var appearance = {
    mode: "custom",
    paletteKey: common.normalizePaletteKey(common.DEFAULT_PALETTE_KEY),
    customColors: DEFAULT_CUSTOM_COLORS.slice(0, 2),
    textColor: DEFAULT_TEXT_COLOR,
    sliceOutline: false
  };
  var winnerDecisionResolver = null;
  var takeOverDecisionResolver = null;
  var clearEntriesDecisionResolver = null;
  var exportChoiceResolver = null;
  var feedbackSubmitInFlight = false;
  var isHydratingState = false;
  var roomHydrationToken = 0;
  var lastToastSignature = "";
  var lastToastAt = 0;
  var toastRateWindowStartedAt = 0;
  var toastRateCount = 0;
  var lastToastSuppressionNoticeAt = 0;
  var initialGuideToastTimer = 0;
  var initialGuideToastStartedAt = 0;
  var hasScheduledInitialGuideToasts = false;
  var hasShownInitialGuideToasts = false;
  var isRoomIdDirty = false;
  var adminMonitorTimer = 0;
  var adminClaimInFlight = false;
  var nextAdminClaimAt = 0;
  var activeAdminSessionId = "";
  var activeAdminLastSeen = 0;
  var isActiveAdmin = false;
  var lastAdminStateId = "";
  var queuedEntriesActions = [];
  var entriesActionFrame = 0;
  var entryCountUpdateFrame = 0;
  var entriesActionTimer = 0;
  var lastEntriesActionAt = 0;
  var entriesActionBusy = false;
  var adminStatePostTimer = 0;
  var adminStatePostPending = false;
  var latestPostedEntriesStateId = "";
  var latestPostedEntriesSignature = "";
  var latestDbAckEntriesStateId = "";
  var latestDbAckEntriesSignature = "";
  var displayAppliedStateId = "";
  var displayAppliedEntriesSignature = "";
  var displayAppliedEntriesCount = -1;
  var displayAudioRuntime = {
    available: false,
    desiredEnabled: true,
    contextState: "unknown",
    outputState: "unknown",
    canOutput: false,
    updatedAt: 0
  };
  var isAdminStateWriteInFlight = false;
  var adminStateWriteSeq = 0;
  var adminStateWriteAckSeq = 0;
  var lastAdminStateWriteAt = 0;
  var lastSpinCommandWriteAt = 0;
  var lastContinueCommandWriteAt = 0;
  var roomIdAutoCommitTimer = 0;
  var disabledFeaturePointerTrack = null;
  var entriesSnapshotCache = {
    raw: null,
    entries: [],
    signature: "",
    count: 0
  };

  function getRoomKeyStorageKey(targetRoomId) {
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    if (!normalizedRoomId) {
      return "";
    }
    return ROOM_KEY_STORAGE_PREFIX + normalizedRoomId;
  }

  function getRoomDisplayStorageKey(targetRoomId) {
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    if (!normalizedRoomId) {
      return "";
    }
    return ROOM_DISPLAY_STORAGE_PREFIX + normalizedRoomId;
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
    var mappedPathname = mapLegacyAdminPathname(window.location.pathname);
    var targetUrl =
      ADMIN_CANONICAL_ORIGIN +
      mappedPathname +
      String(window.location.search || "") +
      String(window.location.hash || "");
    window.location.replace(targetUrl);
    return true;
  }

  function loadStoredRoomAccessKey(targetRoomId) {
    var key = getRoomKeyStorageKey(targetRoomId);
    if (!key || !window.localStorage) {
      return "";
    }
    try {
      return common.sanitizeRoomAccessKey(window.localStorage.getItem(key));
    } catch (error) {
      return "";
    }
  }

  function saveStoredRoomAccessKey(targetRoomId, targetRoomAccessKey) {
    var key = getRoomKeyStorageKey(targetRoomId);
    var normalizedRoomAccessKey = common.sanitizeRoomAccessKey(targetRoomAccessKey);
    if (!key || !normalizedRoomAccessKey || !window.localStorage) {
      return;
    }
    try {
      window.localStorage.setItem(key, normalizedRoomAccessKey);
    } catch (error) {
      // no-op
    }
  }

  function loadStoredRoomIdDisplay(targetRoomId) {
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    var key = getRoomDisplayStorageKey(normalizedRoomId);
    if (!key || !window.localStorage) {
      return "";
    }
    try {
      var storedValue = sanitizeRoomIdDisplayValue(window.localStorage.getItem(key));
      if (!storedValue) {
        return "";
      }
      if (common.sanitizeRoomId(storedValue) !== normalizedRoomId) {
        return "";
      }
      return storedValue;
    } catch (error) {
      return "";
    }
  }

  function saveStoredRoomIdDisplay(targetRoomId, targetRoomIdDisplay) {
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    var key = getRoomDisplayStorageKey(normalizedRoomId);
    if (!key || !window.localStorage) {
      return;
    }
    var displayValue = sanitizeRoomIdDisplayValue(targetRoomIdDisplay);
    if (!displayValue) {
      return;
    }
    if (common.sanitizeRoomId(displayValue) !== normalizedRoomId) {
      return;
    }
    try {
      window.localStorage.setItem(key, displayValue);
    } catch (error) {
      // no-op
    }
  }

  function resolveRoomIdDisplayValue(targetRoomId, preferredRoomIdDisplay) {
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    if (!normalizedRoomId) {
      return "";
    }
    var preferredValue = sanitizeRoomIdDisplayValue(preferredRoomIdDisplay);
    if (preferredValue && common.sanitizeRoomId(preferredValue) === normalizedRoomId) {
      return preferredValue;
    }
    var storedValue = loadStoredRoomIdDisplay(normalizedRoomId);
    if (storedValue) {
      return storedValue;
    }
    return normalizedRoomId;
  }

  function sanitizeRoomIdDisplayForRoom(targetRoomId, candidateDisplayValue) {
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    if (!normalizedRoomId) {
      return "";
    }
    var displayValue = sanitizeRoomIdDisplayValue(candidateDisplayValue);
    if (!displayValue) {
      return "";
    }
    if (common.sanitizeRoomId(displayValue) !== normalizedRoomId) {
      return "";
    }
    return displayValue;
  }

  function pushRoomIdDisplayToMeta(targetRoomRef, targetRoomId, displayValue) {
    if (!targetRoomRef) {
      return Promise.resolve(false);
    }
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    var normalizedDisplayValue = sanitizeRoomIdDisplayForRoom(normalizedRoomId, displayValue);
    if (!normalizedRoomId || !normalizedDisplayValue) {
      return Promise.resolve(false);
    }
    var patch = {};
    patch[ROOM_META_NODE_KEY + "/roomIdDisplay"] = normalizedDisplayValue;
    return targetRoomRef.update(patch).then(function () {
      saveStoredRoomIdDisplay(normalizedRoomId, normalizedDisplayValue);
      return true;
    }).catch(function () {
      return false;
    });
  }

  function hydrateRoomIdDisplayFromMeta(targetRoomRef, targetRoomId, token) {
    if (!targetRoomRef) {
      return Promise.resolve();
    }
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    if (!normalizedRoomId) {
      return Promise.resolve();
    }
    return targetRoomRef.child(ROOM_META_NODE_KEY + "/roomIdDisplay").once("value").then(function (snapshot) {
      if (token !== roomHydrationToken || targetRoomRef !== roomRef || normalizedRoomId !== roomId) {
        return;
      }
      if (isRoomIdDirty || !ui.roomIdInput) {
        return;
      }
      var rawValue = snapshot && typeof snapshot.val === "function" ? snapshot.val() : "";
      var remoteDisplayValue = sanitizeRoomIdDisplayForRoom(normalizedRoomId, rawValue);
      if (!remoteDisplayValue) {
        return;
      }
      ui.roomIdInput.value = remoteDisplayValue;
      saveStoredRoomIdDisplay(normalizedRoomId, remoteDisplayValue);
      updateEntryCount();
    }).catch(function () {
      return null;
    });
  }

  function resolveRoomAccessKey(targetRoomId, preferredRoomAccessKey) {
    var normalizedRoomId = common.sanitizeRoomId(targetRoomId);
    if (!normalizedRoomId) {
      return "";
    }
    var normalizedPreferred = common.sanitizeRoomAccessKey(preferredRoomAccessKey);
    if (common.isValidRoomAccessKey(normalizedPreferred)) {
      return normalizedPreferred;
    }
    var fromStorage = loadStoredRoomAccessKey(normalizedRoomId);
    if (common.isValidRoomAccessKey(fromStorage)) {
      return fromStorage;
    }
    return common.generateRoomAccessKey();
  }

  function updateAdminAuthUi() {
    updateControlAccessState();
    updateInfoPanelIndicators();
  }

  function getEntriesSnapshot(raw) {
    var rawText = String(raw || "");
    if (entriesSnapshotCache.raw === rawText) {
      return entriesSnapshotCache;
    }

    var entriesList = rawText
      .split(/\r?\n/)
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean);

    entriesSnapshotCache = {
      raw: rawText,
      entries: entriesList,
      signature: entriesList.length ? entriesList.join("\n") : "",
      count: entriesList.length
    };
    return entriesSnapshotCache;
  }

  function getCurrentEntriesSnapshot() {
    return getEntriesSnapshot(ui.entriesInput && ui.entriesInput.value);
  }

  function parseEntries(raw) {
    return getEntriesSnapshot(raw).entries.slice();
  }

  function sanitizeEntriesList(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    var output = [];
    for (var i = 0; i < value.length; i += 1) {
      var item = String(value[i] == null ? "" : value[i]).trim();
      if (!item) {
        continue;
      }
      output.push(item);
    }
    return output;
  }

  function buildEntriesSignature(entriesList) {
    if (!Array.isArray(entriesList) || !entriesList.length) {
      return "";
    }
    return entriesList.join("\n");
  }

  function getCurrentEntriesSignature() {
    return getCurrentEntriesSnapshot().signature;
  }

  function updateEntrySyncIndicator(entriesSignature, entriesCount) {
    if (!ui.entryCount) {
      return;
    }

    var signature = typeof entriesSignature === "string" ? entriesSignature : getCurrentEntriesSignature();
    var countValue = Number(entriesCount);
    if (!Number.isFinite(countValue) || countValue < 0) {
      countValue = signature ? signature.split("\n").length : 0;
    }
    var hasRoomConnection = Boolean(roomRef && roomId && !isHydratingState);
    var hasUnsavedEntries = signature !== latestPostedEntriesSignature;
    var hasDbAck = Boolean(latestDbAckEntriesStateId && signature === latestDbAckEntriesSignature);
    var waitingDbAck = !hasDbAck;
    var renderedByStateId = Boolean(
      displayReady &&
      latestDbAckEntriesStateId &&
      displayAppliedStateId &&
      latestDbAckEntriesStateId === displayAppliedStateId
    );
    var renderedBySignature = Boolean(displayReady && signature === displayAppliedEntriesSignature);
    var renderedByCountFallback = Boolean(
      displayReady &&
      !displayAppliedStateId &&
      !displayAppliedEntriesSignature &&
      displayAppliedEntriesCount >= 0 &&
      countValue === displayAppliedEntriesCount
    );
    var renderedOnDisplay = renderedByStateId || renderedBySignature || renderedByCountFallback;

    var syncKey = "pending";
    var syncMessage = "Belum masuk database.";

    if (renderedOnDisplay) {
      syncKey = "rendered";
      syncMessage = "Sudah muncul di Wheel.";
    } else if (!hasRoomConnection || hasUnsavedEntries || isAdminStateWriteInFlight || waitingDbAck) {
      syncKey = "pending";
      if (!hasRoomConnection) {
        syncMessage = "Belum masuk database.";
      }
    } else {
      syncKey = "db";
      syncMessage = "Sudah masuk database, menunggu tampil di Wheel.";
    }

    ui.entryCount.dataset.sync = syncKey;
    ui.entryCount.setAttribute("title", syncMessage);
    var countLabel = ui.entryCountText
      ? String(ui.entryCountText.textContent || "").trim()
      : String(ui.entryCount.textContent || "").trim();
    if (!countLabel) {
      countLabel = "0 DATA";
    }
    ui.entryCount.setAttribute("aria-label", countLabel + ". " + syncMessage);
  }

  function setEntriesTab(tabKey) {
    var nextTab = tabKey === "winners" ? "winners" : "names";
    activeEntriesTab = nextTab;

    if (ui.entriesTabNamesBtn) {
      var namesActive = nextTab === "names";
      ui.entriesTabNamesBtn.classList.toggle("active", namesActive);
      ui.entriesTabNamesBtn.setAttribute("aria-selected", namesActive ? "true" : "false");
    }
    if (ui.entriesTabWinnersBtn) {
      var winnersActive = nextTab === "winners";
      ui.entriesTabWinnersBtn.classList.toggle("active", winnersActive);
      ui.entriesTabWinnersBtn.setAttribute("aria-selected", winnersActive ? "true" : "false");
    }
    if (ui.entriesTabNamesPanel) {
      ui.entriesTabNamesPanel.hidden = nextTab !== "names";
    }
    if (ui.entriesTabWinnersPanel) {
      ui.entriesTabWinnersPanel.hidden = nextTab !== "winners";
    }
  }

  function isReadOnlyLocked() {
    return Boolean(roomRef && roomId && !isHydratingState && !isActiveAdmin);
  }

  function isAuthLocked() {
    return false;
  }

  function setControlDisabled(control, nextValue) {
    if (!control) {
      return;
    }
    control.disabled = Boolean(nextValue);
  }

  function isEventIdActive() {
    if (!roomId) {
      return false;
    }
    if (!ui.roomIdInput) {
      return true;
    }
    if (isRoomIdDirty) {
      return false;
    }
    return common.sanitizeRoomId(ui.roomIdInput.value) === roomId;
  }

  function isEventIdInputEmpty() {
    if (!ui.roomIdInput) {
      return !common.sanitizeRoomId(roomId);
    }
    return !common.sanitizeRoomId(ui.roomIdInput.value);
  }

  function sanitizeRoomIdDisplayValue(value) {
    var text = String(value == null ? "" : value)
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    text = text.replace(/[^A-Za-z0-9 _-]+/g, "");
    if (!text) {
      return "";
    }
    return text.slice(0, 64);
  }

  function sanitizeDisplayClientLabel(value) {
    var text = String(value == null ? "" : value)
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) {
      return "";
    }
    if (text.length > 72) {
      return text.slice(0, 72).trim();
    }
    return text;
  }

  function createDefaultDisplayAudioRuntime() {
    return {
      available: false,
      desiredEnabled: true,
      contextState: "unknown",
      outputState: "unknown",
      canOutput: false,
      updatedAt: 0
    };
  }

  function sanitizeDisplayAudioRuntime(value) {
    if (!value || typeof value !== "object") {
      return createDefaultDisplayAudioRuntime();
    }
    var outputState = String(value.outputState || "").trim().toLowerCase();
    if (
      outputState !== "audible" &&
      outputState !== "muted" &&
      outputState !== "blocked" &&
      outputState !== "unsupported"
    ) {
      outputState = "unknown";
    }
    var contextState = String(value.contextState || "").trim().toLowerCase();
    if (!contextState) {
      contextState = "unknown";
    } else if (contextState.length > 32) {
      contextState = contextState.slice(0, 32);
    }
    var desiredEnabled = typeof value.desiredEnabled === "boolean" ? value.desiredEnabled : true;
    var canOutput = typeof value.canOutput === "boolean"
      ? value.canOutput
      : Boolean(desiredEnabled && outputState === "audible");
    var updatedAt = Number(value.updatedAt) || 0;
    if (updatedAt < 0) {
      updatedAt = 0;
    }
    return {
      available: true,
      desiredEnabled: desiredEnabled,
      contextState: contextState,
      outputState: outputState,
      canOutput: canOutput,
      updatedAt: updatedAt
    };
  }

  function updateSpinTickAudioRuntimeVisual() {
    if (!ui.spinTickAudioEnabled || !ui.spinTickAudioEnabled.parentElement) {
      return;
    }
    var toggle = ui.spinTickAudioEnabled.parentElement;
    var displaySnapshot = getDisplayPresenceSnapshot();
    var displayConnected = displaySnapshot.uiState === "connected";
    var settingEnabled = Boolean(ui.spinTickAudioEnabled.checked);
    var runtimeMuted = false;
    var runtimeBlocked = false;
    var runtimeUnsupported = false;
    var runtimeHint = "";

    if (settingEnabled && displayConnected && displayAudioRuntime.available) {
      runtimeMuted = !displayAudioRuntime.canOutput || displayAudioRuntime.outputState !== "audible";
      runtimeBlocked = runtimeMuted && displayAudioRuntime.outputState === "blocked";
      runtimeUnsupported = runtimeMuted && displayAudioRuntime.outputState === "unsupported";
      if (runtimeUnsupported) {
        runtimeHint = "Audio belum aktif: browser display tidak mendukung Web Audio.";
      } else if (runtimeBlocked) {
        runtimeHint = "Audio belum aktif: panel display perlu interaksi browser (tap/keyboard).";
      } else if (runtimeMuted) {
        runtimeHint = "Audio display masih muted.";
      } else {
        runtimeHint = "Audio display aktif.";
      }
    } else if (!settingEnabled) {
      runtimeHint = "SFX dimatikan dari panel admin.";
    }

    toggle.classList.toggle("is-runtime-muted", runtimeMuted);
    toggle.classList.toggle("is-runtime-blocked", runtimeBlocked);
    toggle.classList.toggle("is-runtime-unsupported", runtimeUnsupported);
    toggle.dataset.audioRuntime = runtimeMuted ? "muted" : "normal";
    if (runtimeHint) {
      toggle.setAttribute("title", runtimeHint);
    } else {
      toggle.removeAttribute("title");
    }
  }

  function hasConnectedActiveEvent() {
    return Boolean(roomRef && !isHydratingState && isEventIdActive());
  }

  function updateControllerRoleBadge() {
    var authLocked = isAuthLocked();
    var hasConnectedRoom = hasConnectedActiveEvent();
    var roleKey = "setup";
    var roleValue = "SETUP";
    if (authLocked) {
      roleKey = "setup";
      roleValue = "SETUP";
    } else if (hasConnectedRoom) {
      if (isActiveAdmin) {
        roleKey = "admin";
        roleValue = "ADMIN";
      } else {
        roleKey = "read-only";
        roleValue = "VIEW-ONLY";
      }
    } else {
      roleKey = "setup";
      roleValue = "SETUP";
    }
    var canTakeOver = roleKey === "read-only";
    if (ui.adminRoleBadge) {
      ui.adminRoleBadge.hidden = false;
      ui.adminRoleBadge.setAttribute("aria-hidden", "false");
      ui.adminRoleBadge.dataset.role = roleKey;
      ui.adminRoleBadge.dataset.clickable = canTakeOver ? "1" : "0";
      if (ui.adminRoleBadgeLabel) {
        ui.adminRoleBadgeLabel.textContent = roleValue;
      } else {
        ui.adminRoleBadge.textContent = roleValue;
      }
      ui.adminRoleBadge.disabled = !canTakeOver;
      ui.adminRoleBadge.setAttribute(
        "title",
        canTakeOver
          ? "Klik untuk Take Over admin."
          : roleKey === "admin"
            ? "Anda adalah ADMIN aktif."
            : "Isi Event ID."
      );
      if (canTakeOver) {
        ui.adminRoleBadge.setAttribute("aria-label", "ROLE " + roleValue + ". Klik untuk TAKE OVER.");
      } else {
        ui.adminRoleBadge.setAttribute("aria-label", "ROLE " + roleValue);
      }
    }
  }

  function updateWinnerHistoryActionState() {
    var authLocked = isAuthLocked();
    var eventInactive = !isEventIdActive();
    var locked = authLocked || eventInactive || isHydratingState || isReadOnlyLocked() || isSpinning;
    var hasHistory = winnerHistory.length > 0;
    setControlDisabled(ui.clearWinnerHistoryBtn, locked || !hasHistory);
    setControlDisabled(
      ui.exportWinnerHistoryBtn,
      authLocked || eventInactive || isHydratingState || isSpinning || !hasHistory
    );

    if (!ui.winnerHistoryList) {
      return;
    }
    var removeButtons = ui.winnerHistoryList.querySelectorAll(".winner-history-remove");
    for (var i = 0; i < removeButtons.length; i += 1) {
      removeButtons[i].disabled = locked;
    }
  }

  function updateControlAccessState() {
    var authLocked = isAuthLocked();
    var eventInactive = !isEventIdActive();
    var locked = authLocked || eventInactive || isHydratingState || isReadOnlyLocked() || isSpinning;
    var entriesCount = ui.entriesInput ? getCurrentEntriesSnapshot().count : 0;
    var hasConnectedRoom = hasConnectedActiveEvent();
    var hasRoomDraftId = Boolean(
      ui.roomIdInput && common.sanitizeRoomId(ui.roomIdInput.value)
    );

    var roomIdInputLocked = authLocked || isHydratingState || isSpinning;
    setControlDisabled(ui.roomIdInput, isHydratingState || isSpinning);
    if (ui.roomIdInput) {
      ui.roomIdInput.readOnly = roomIdInputLocked;
      ui.roomIdInput.setAttribute("aria-readonly", roomIdInputLocked ? "true" : "false");
      ui.roomIdInput.style.cursor = "";
      if (isHydratingState || isSpinning) {
        ui.roomIdInput.setAttribute("title", "Event ID dikunci sementara.");
      }
    }
    setControlDisabled(ui.generateDisplayLinkBtn, authLocked || !hasRoomDraftId || isRoomIdDirty);
    setControlDisabled(
      ui.feedbackTriggerBtn,
      authLocked || !hasConnectedRoom || feedbackSubmitInFlight
    );
    setControlDisabled(ui.entriesTabNamesBtn, authLocked || eventInactive || isHydratingState || isSpinning);
    setControlDisabled(ui.entriesTabWinnersBtn, authLocked || eventInactive || isHydratingState || isSpinning);
    if (ui.entriesInput) {
      ui.entriesInput.readOnly = locked;
      ui.entriesInput.setAttribute("aria-disabled", locked ? "true" : "false");
    }
    setControlDisabled(ui.pasteEntriesBtn, locked);
    if (ui.entriesEventRequiredOverlay) {
      ui.entriesEventRequiredOverlay.hidden = !eventInactive;
      ui.entriesEventRequiredOverlay.setAttribute("aria-hidden", eventInactive ? "false" : "true");
    }
    setControlDisabled(ui.shuffleEntriesBtn, locked);
    setControlDisabled(ui.sortEntriesBtn, locked || entriesActionBusy);
    setControlDisabled(ui.clearEntriesBtn, locked || entriesCount === 0);
    setControlDisabled(ui.autoRemoveWinner, locked);
    setControlDisabled(ui.minSpinSeconds, locked);
    setControlDisabled(ui.winnerCategoryInput, locked);
    setControlDisabled(ui.winnerPrizeInput, locked);
    setControlDisabled(ui.slicePalette, locked);
    setControlDisabled(ui.customColor1, locked);
    setControlDisabled(ui.customColor2, locked);
    setControlDisabled(ui.customColor3, locked);
    setControlDisabled(ui.customColor4, locked);
    setControlDisabled(ui.sliceTextColorSwitch, locked);
    setControlDisabled(ui.winnerZoomEnabled, locked);
    setControlDisabled(ui.spinTickAudioEnabled, locked);
    if (ui.sliceTextColorSwitch && ui.sliceTextColorSwitch.parentElement) {
      ui.sliceTextColorSwitch.parentElement.classList.toggle("is-disabled", locked);
      ui.sliceTextColorSwitch.parentElement.setAttribute("aria-disabled", locked ? "true" : "false");
    }
    if (ui.winnerZoomEnabled && ui.winnerZoomEnabled.parentElement) {
      ui.winnerZoomEnabled.parentElement.classList.toggle("is-disabled", locked);
      ui.winnerZoomEnabled.parentElement.setAttribute("aria-disabled", locked ? "true" : "false");
    }
    if (ui.spinTickAudioEnabled && ui.spinTickAudioEnabled.parentElement) {
      ui.spinTickAudioEnabled.parentElement.classList.toggle("is-disabled", locked);
      ui.spinTickAudioEnabled.parentElement.setAttribute("aria-disabled", locked ? "true" : "false");
    }
    updateSpinTickAudioRuntimeVisual();

    if (ui.customColorCountRadios && ui.customColorCountRadios.length) {
      for (var i = 0; i < ui.customColorCountRadios.length; i += 1) {
        setControlDisabled(ui.customColorCountRadios[i], locked);
      }
    }

    updateWinnerHistoryActionState();
    updateControllerRoleBadge();
  }

  function ensureSpinUnlocked(actionText) {
    if (!isSpinning) {
      return true;
    }
    var targetAction = String(actionText || "").trim();
    if (targetAction) {
      setStatus("Sedang SPINNING.", "warn");
      return false;
    }
    setStatus("Sedang SPINNING.", "warn");
    return false;
  }

  function ensureControllerAccess(actionText) {
    var targetAction = String(actionText || "").trim();
    if (!isEventIdActive()) {
      if (targetAction) {
        setStatus("Event ID belum aktif.", "warn");
      } else {
        setStatus(EVENT_ID_REQUIRED_TOAST_MESSAGE, "warn");
      }
      return false;
    }
    if (!isReadOnlyLocked()) {
      return true;
    }
    var message = "Mode VIEW-ONLY aktif.";
    if (targetAction) {
      message = "Mode VIEW-ONLY aktif.";
    }
    setStatus(message, "warn");
    return false;
  }

  function resolveDisabledFeatureTarget(event) {
    if (!event) {
      return null;
    }
    var target = event.target;
    if (!target || typeof target.closest !== "function") {
      return null;
    }
    return target.closest(DISABLED_FEATURE_SELECTOR);
  }

  function clearDisabledFeaturePointerTrack(pointerId) {
    if (!disabledFeaturePointerTrack) {
      return;
    }
    if (pointerId == null || disabledFeaturePointerTrack.pointerId === pointerId) {
      disabledFeaturePointerTrack = null;
    }
  }

  function handleDisabledFeatureAttempt(event) {
    if (!event) {
      clearDisabledFeaturePointerTrack();
      return;
    }

    var authLocked = isAuthLocked();
    var eventIdStillMissing = !isEventIdActive() && isEventIdInputEmpty();
    if (!authLocked && !eventIdStillMissing) {
      clearDisabledFeaturePointerTrack();
      return;
    }

    var disabledHintMessage = EVENT_ID_EMPTY_TOAST_MESSAGE;

    var eventType = String(event.type || "");
    if (!eventType) {
      return;
    }

    if (eventType === "pointerdown") {
      var disabledTarget = resolveDisabledFeatureTarget(event);
      if (!disabledTarget) {
        return;
      }

      var pointerType = String(event.pointerType || "");
      var isTouchLikePointer = pointerType === "touch" || pointerType === "pen";
      if (!isTouchLikePointer) {
        setStatus(disabledHintMessage, "warn");
        return;
      }

      disabledFeaturePointerTrack = {
        pointerId: event.pointerId,
        startX: Number(event.clientX) || 0,
        startY: Number(event.clientY) || 0,
        startedAt: Date.now(),
        moved: false
      };
      return;
    }

    if (!disabledFeaturePointerTrack) {
      return;
    }
    if (typeof event.pointerId === "number" && disabledFeaturePointerTrack.pointerId !== event.pointerId) {
      return;
    }

    if (eventType === "pointermove") {
      var deltaX = Math.abs((Number(event.clientX) || 0) - disabledFeaturePointerTrack.startX);
      var deltaY = Math.abs((Number(event.clientY) || 0) - disabledFeaturePointerTrack.startY);
      if (deltaX > DISABLED_FEATURE_TAP_MAX_MOVE_PX || deltaY > DISABLED_FEATURE_TAP_MAX_MOVE_PX) {
        disabledFeaturePointerTrack.moved = true;
      }
      return;
    }

    if (eventType === "pointercancel") {
      clearDisabledFeaturePointerTrack(event.pointerId);
      return;
    }

    if (eventType !== "pointerup") {
      return;
    }

    var endedAsTap = !disabledFeaturePointerTrack.moved;
    var elapsedMs = Date.now() - disabledFeaturePointerTrack.startedAt;
    clearDisabledFeaturePointerTrack(event.pointerId);
    if (!endedAsTap || elapsedMs > DISABLED_FEATURE_TAP_MAX_DURATION_MS) {
      return;
    }

    if (!resolveDisabledFeatureTarget(event)) {
      return;
    }
    setStatus(disabledHintMessage, "warn");
  }

  function renderWinnerHistory() {
    if (!ui.winnerHistoryList || !ui.winnerHistoryEmpty) {
      return;
    }

    ui.winnerHistoryList.innerHTML = "";
    if (!winnerHistory.length) {
      ui.winnerHistoryEmpty.hidden = false;
      updateWinnerHistoryActionState();
      return;
    }

    ui.winnerHistoryEmpty.hidden = true;
    for (var i = 0; i < winnerHistory.length; i += 1) {
      var item = winnerHistory[i];
      var listItem = document.createElement("li");
      listItem.className = "winner-history-item";
      listItem.dataset.winnerId = item.id;

      var mainBlock = document.createElement("div");
      mainBlock.className = "winner-history-main";

      var nameLine = document.createElement("p");
      nameLine.className = "winner-history-name";
      nameLine.textContent = item.name;

      var contextLineText = formatWinnerContextText(item);
      var metaLine = document.createElement("p");
      metaLine.className = "winner-history-meta";
      metaLine.textContent = item.timestamp;

      var removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "winner-history-remove";
      removeButton.dataset.winnerId = item.id;
      removeButton.textContent = "x";
      removeButton.setAttribute("aria-label", "Anulir pemenang " + item.name);
      removeButton.setAttribute("data-help", "Anulir pemenang ini.");
      removeButton.setAttribute("title", "Anulir pemenang ini.");
      removeButton.disabled = isAuthLocked() || isHydratingState || isReadOnlyLocked();

      mainBlock.appendChild(nameLine);
      if (contextLineText) {
        var contextLine = document.createElement("p");
        contextLine.className = "winner-history-context";
        contextLine.textContent = contextLineText;
        mainBlock.appendChild(contextLine);
      }
      mainBlock.appendChild(metaLine);
      listItem.appendChild(mainBlock);
      listItem.appendChild(removeButton);
      ui.winnerHistoryList.appendChild(listItem);
    }

    updateWinnerHistoryActionState();
  }

  function sanitizeWinnerContext(value) {
    var raw = value && typeof value === "object" ? value : {};
    return {
      category: sanitizeBannerText(raw.category, 80),
      prize: sanitizeBannerText(raw.prize, 120)
    };
  }

  function formatWinnerContextText(value) {
    var contextValue = sanitizeWinnerContext(value);
    var segments = [];
    if (contextValue.category) {
      segments.push("Kategori: " + contextValue.category);
    }
    if (contextValue.prize) {
      segments.push("Hadiah: " + contextValue.prize);
    }
    return segments.join(" | ");
  }

  function setLastWinnerDisplay(name, timestamp, contextValue) {
    if (!ui.lastWinnerValue || !ui.lastWinnerMeta) {
      return;
    }

    var winnerName = String(name || "").trim();
    if (!winnerName) {
      ui.lastWinnerValue.textContent = "-";
      ui.lastWinnerMeta.textContent = "Menunggu putaran";
      return;
    }

    var contextText = formatWinnerContextText(contextValue);
    var timeText = String(timestamp || "").trim();
    var metaSegments = [];
    if (contextText) {
      metaSegments.push(contextText);
    }
    if (timeText) {
      metaSegments.push(timeText);
    }
    var metaText = metaSegments.join(" | ");
    if (!metaText) {
      metaText = "Menunggu putaran";
    }

    ui.lastWinnerValue.textContent = winnerName;
    ui.lastWinnerMeta.textContent = metaText;
  }

  function refreshLastWinnerDisplay() {
    if (!winnerHistory.length) {
      setLastWinnerDisplay("", "");
      return;
    }
    setLastWinnerDisplay(
      winnerHistory[0].name,
      winnerHistory[0].timestamp,
      winnerHistory[0]
    );
  }

  function addWinnerHistory(name, timestamp, contextValue) {
    if (!name) {
      return;
    }
    var winnerContext = sanitizeWinnerContext(contextValue);
    winnerHistory.unshift({
      id: common.randomId("wh"),
      name: name,
      timestamp: timestamp,
      category: winnerContext.category,
      prize: winnerContext.prize
    });
    if (winnerHistory.length > WINNER_HISTORY_MAX) {
      winnerHistory.length = WINNER_HISTORY_MAX;
    }
    renderWinnerHistory();
    refreshLastWinnerDisplay();
    postAdminState();
  }

  function removeWinnerHistoryById(winnerId) {
    var targetId = String(winnerId || "").trim();
    if (!targetId) {
      return null;
    }

    var indexValue = -1;
    for (var i = 0; i < winnerHistory.length; i += 1) {
      if (winnerHistory[i].id === targetId) {
        indexValue = i;
        break;
      }
    }
    if (indexValue < 0) {
      return null;
    }

    var removedItems = winnerHistory.splice(indexValue, 1);
    var removed = removedItems.length ? removedItems[0] : null;
    renderWinnerHistory();
    refreshLastWinnerDisplay();
    postAdminState();
    return removed;
  }

  function clearWinnerHistory(skipSync) {
    var removed = winnerHistory.slice();
    winnerHistory = [];
    renderWinnerHistory();
    refreshLastWinnerDisplay();
    if (!skipSync) {
      postAdminState();
    }
    return removed;
  }

  function resetWinnerData(skipSync) {
    clearWinnerHistory(skipSync);
  }

  function clearEntriesInput() {
    if (!ui.entriesInput) {
      return;
    }
    ui.entriesInput.value = "";
    updateEntryCount();
  }

  function buildWinnerDecisionMessage(total, isBulk) {
    var count = Math.max(1, Math.round(Number(total) || 1));
    if (!isBulk) {
      return "Pilih tindakan untuk data pemenang yang dianulir.";
    }
    return "Sebanyak " + count + " data pemenang akan dihapus.";
  }

  function isDialogVisible(target) {
    return Boolean(target && !target.hidden);
  }

  function syncDialogBodyLock() {
    var shouldLock =
      isDialogVisible(ui.winnerDecisionDialog) ||
      isDialogVisible(ui.takeOverConfirmDialog) ||
      isDialogVisible(ui.clearEntriesConfirmDialog) ||
      isDialogVisible(ui.exportChoiceDialog) ||
      isDialogVisible(ui.feedbackDialog);
    document.body.classList.toggle("dialog-open", shouldLock);
  }

  function closeWinnerDecisionDialog(decision) {
    if (ui.winnerDecisionDialog) {
      ui.winnerDecisionDialog.hidden = true;
    }
    syncDialogBodyLock();

    if (!winnerDecisionResolver) {
      return;
    }

    var resolver = winnerDecisionResolver;
    winnerDecisionResolver = null;
    resolver(decision || "cancel");
  }

  function openWinnerDecisionDialog(total, isBulk) {
    if (!ui.winnerDecisionDialog || !ui.winnerDecisionMessage) {
      return Promise.resolve("delete");
    }

    if (winnerDecisionResolver) {
      winnerDecisionResolver("cancel");
      winnerDecisionResolver = null;
    }

    ui.winnerDecisionMessage.textContent = buildWinnerDecisionMessage(total, isBulk);
    ui.winnerDecisionDialog.hidden = false;
    syncDialogBodyLock();

    return new Promise(function (resolve) {
      winnerDecisionResolver = resolve;
    });
  }

  function closeTakeOverConfirmDialog(decision) {
    if (ui.takeOverConfirmDialog) {
      ui.takeOverConfirmDialog.hidden = true;
    }
    syncDialogBodyLock();

    if (!takeOverDecisionResolver) {
      return;
    }

    var resolver = takeOverDecisionResolver;
    takeOverDecisionResolver = null;
    resolver(decision === "accept");
  }

  function openTakeOverConfirmDialog() {
    if (!ui.takeOverConfirmDialog) {
      return Promise.resolve(true);
    }

    if (takeOverDecisionResolver) {
      takeOverDecisionResolver(false);
      takeOverDecisionResolver = null;
    }

    ui.takeOverConfirmDialog.hidden = false;
    syncDialogBodyLock();

    return new Promise(function (resolve) {
      takeOverDecisionResolver = resolve;
    });
  }

  function closeClearEntriesConfirmDialog(decision) {
    if (ui.clearEntriesConfirmDialog) {
      ui.clearEntriesConfirmDialog.hidden = true;
    }
    syncDialogBodyLock();

    if (!clearEntriesDecisionResolver) {
      return;
    }

    var resolver = clearEntriesDecisionResolver;
    clearEntriesDecisionResolver = null;
    resolver(decision === "accept");
  }

  function openClearEntriesConfirmDialog() {
    if (!ui.clearEntriesConfirmDialog) {
      return Promise.resolve(true);
    }

    if (clearEntriesDecisionResolver) {
      clearEntriesDecisionResolver(false);
      clearEntriesDecisionResolver = null;
    }

    ui.clearEntriesConfirmDialog.hidden = false;
    syncDialogBodyLock();

    return new Promise(function (resolve) {
      clearEntriesDecisionResolver = resolve;
    });
  }

  function closeExportChoiceDialog(decision) {
    if (ui.exportChoiceDialog) {
      ui.exportChoiceDialog.hidden = true;
    }
    syncDialogBodyLock();

    if (!exportChoiceResolver) {
      return;
    }

    var resolver = exportChoiceResolver;
    exportChoiceResolver = null;
    resolver(String(decision || "cancel"));
  }

  function openExportChoiceDialog() {
    if (!ui.exportChoiceDialog) {
      return Promise.resolve("txt");
    }

    if (exportChoiceResolver) {
      exportChoiceResolver("cancel");
      exportChoiceResolver = null;
    }

    ui.exportChoiceDialog.hidden = false;
    syncDialogBodyLock();

    return new Promise(function (resolve) {
      exportChoiceResolver = resolve;
    });
  }

  function sanitizeFeedbackName(value) {
    var text = String(value == null ? "" : value)
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) {
      return "";
    }
    if (text.length > FEEDBACK_NAME_MAX_LENGTH) {
      return text.slice(0, FEEDBACK_NAME_MAX_LENGTH).trim();
    }
    return text;
  }

  function sanitizeFeedbackMessage(value) {
    var text = String(value == null ? "" : value)
      .replace(/\u0000/g, "")
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .trim();
    if (!text) {
      return "";
    }
    if (text.length > FEEDBACK_MESSAGE_MAX_LENGTH) {
      return text.slice(0, FEEDBACK_MESSAGE_MAX_LENGTH).trim();
    }
    return text;
  }

  function updateFeedbackMessageCounter() {
    if (!ui.feedbackMessageCounter || !ui.feedbackMessageInput) {
      return;
    }
    var maxLength = Math.max(
      1,
      Math.round(Number(ui.feedbackMessageInput.getAttribute("maxlength")) || FEEDBACK_MESSAGE_MAX_LENGTH)
    );
    var currentLength = String(ui.feedbackMessageInput.value || "").length;
    if (currentLength > maxLength) {
      currentLength = maxLength;
    }
    ui.feedbackMessageCounter.textContent = currentLength + "/" + maxLength + " karakter";
  }

  function setFeedbackSubmitting(nextValue) {
    feedbackSubmitInFlight = Boolean(nextValue);
    setControlDisabled(ui.feedbackSubmitBtn, feedbackSubmitInFlight);
    setControlDisabled(ui.feedbackCancelBtn, feedbackSubmitInFlight);
    if (ui.feedbackForm) {
      ui.feedbackForm.setAttribute("aria-busy", feedbackSubmitInFlight ? "true" : "false");
    }
    if (ui.feedbackNameInput) {
      ui.feedbackNameInput.readOnly = feedbackSubmitInFlight;
    }
    if (ui.feedbackMessageInput) {
      ui.feedbackMessageInput.readOnly = feedbackSubmitInFlight;
    }
  }

  function closeFeedbackDialog(options) {
    var opts = options && typeof options === "object" ? options : {};
    if (ui.feedbackDialog) {
      ui.feedbackDialog.hidden = true;
    }
    if (opts.reset) {
      if (ui.feedbackNameInput) {
        ui.feedbackNameInput.value = "";
      }
      if (ui.feedbackMessageInput) {
        ui.feedbackMessageInput.value = "";
      }
    }
    updateFeedbackMessageCounter();
    syncDialogBodyLock();
  }

  function openFeedbackDialog() {
    if (!ui.feedbackDialog) {
      return;
    }
    if (!hasConnectedActiveEvent() || !roomRef || !roomId) {
      setStatus("Isi Event ID aktif terlebih dahulu sebelum kirim feedback.", "warn");
      return;
    }
    ui.feedbackDialog.hidden = false;
    updateFeedbackMessageCounter();
    syncDialogBodyLock();
    var focusTarget = ui.feedbackNameInput || ui.feedbackMessageInput || ui.feedbackSubmitBtn;
    if (focusTarget && typeof focusTarget.focus === "function") {
      focusTarget.focus();
    }
  }

  function submitFeedbackForm(event) {
    if (event && typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    if (feedbackSubmitInFlight) {
      return;
    }
    if (!hasConnectedActiveEvent() || !roomRef || !roomId) {
      setStatus("Feedback hanya bisa dikirim saat Event ID aktif.", "warn");
      return;
    }

    var reporterName = sanitizeFeedbackName(ui.feedbackNameInput ? ui.feedbackNameInput.value : "");
    var message = sanitizeFeedbackMessage(ui.feedbackMessageInput ? ui.feedbackMessageInput.value : "");
    if (!message) {
      setStatus("Kolom pesan wajib diisi.", "warn");
      if (ui.feedbackMessageInput && typeof ui.feedbackMessageInput.focus === "function") {
        ui.feedbackMessageInput.focus();
      }
      return;
    }

    var submittedAtMs = Date.now();
    var roomPathId = common.composeRoomPathId(roomId, roomAccessKey);
    var feedbackRef = roomRef.child("adminFeedbackReports").push();
    var feedbackId = feedbackRef && feedbackRef.key ? String(feedbackRef.key) : common.randomId("feedback");
    var payload = {
      id: feedbackId,
      roomId: roomId,
      roomPathId: roomPathId,
      reporterName: reporterName || "Anonim",
      message: message,
      messageLength: message.length,
      submittedAt: submittedAtMs,
      submittedAtIso: new Date(submittedAtMs).toISOString(),
      source: "admin_panel",
      adminSessionId: adminSessionId,
      adminClientId: adminClientId
    };
    var patch = {};
    patch["adminFeedbackReports/" + feedbackId] = payload;
    applyRoomMetaPatch(patch, "admin-feedback", submittedAtMs);

    setFeedbackSubmitting(true);
    roomRef.update(patch).then(function () {
      closeFeedbackDialog({ reset: true });
      setStatus("Feedback berhasil dikirim. Terima kasih.", "ok");
      setFeedbackSubmitting(false);
      updateControlAccessState();
    }).catch(function (error) {
      setStatus("Gagal mengirim feedback. Coba beberapa saat lagi.", "error");
      if (common && typeof common.reportClientIndicator === "function") {
        common.reportClientIndicator("AdminFeedbackSubmitFailed", "Pengiriman feedback dari admin gagal.", {
          key: "admin_feedback_submit_failed",
          roomId: roomId,
          roomPathId: roomPathId,
          error: error && error.message ? String(error.message) : "update_failed",
          tags: ["feedback", "admin"]
        });
      }
      setFeedbackSubmitting(false);
      updateControlAccessState();
    });
  }

  function restoreWinnerNamesToEntries(names) {
    var requested = 0;
    var uniqueCandidates = [];
    var seenCandidates = Object.create(null);
    var list = Array.isArray(names) ? names : [];

    for (var i = 0; i < list.length; i += 1) {
      var value = String(list[i] || "").trim();
      if (!value) {
        continue;
      }
      requested += 1;
      if (seenCandidates[value]) {
        continue;
      }
      seenCandidates[value] = true;
      uniqueCandidates.push(value);
    }

    if (!uniqueCandidates.length) {
      return { requested: requested, added: 0 };
    }

    var entries = parseEntries(ui.entriesInput.value);
    var existing = Object.create(null);
    for (var j = 0; j < entries.length; j += 1) {
      existing[entries[j]] = true;
    }

    var added = 0;
    for (var k = 0; k < uniqueCandidates.length; k += 1) {
      var candidate = uniqueCandidates[k];
      if (existing[candidate]) {
        continue;
      }
      entries.push(candidate);
      existing[candidate] = true;
      added += 1;
    }

    if (added > 0) {
      ui.entriesInput.value = entries.join("\n");
      updateEntryCount();
      postAdminState();
    }

    return {
      requested: requested,
      added: added
    };
  }

  function handleWinnerHistoryRemoveRequest(winnerId) {
    if (!ensureControllerAccess("mengelola riwayat pemenang")) {
      return;
    }
    if (!ensureSpinUnlocked("mengelola riwayat pemenang")) {
      return;
    }

    var targetId = String(winnerId || "").trim();
    if (!targetId) {
      return;
    }

    openWinnerDecisionDialog(1, false).then(function (decision) {
      if (decision === "cancel") {
        return;
      }
      if (!ensureControllerAccess("mengelola riwayat pemenang")) {
        return;
      }
      if (!ensureSpinUnlocked("mengelola riwayat pemenang")) {
        return;
      }

      var removedItem = removeWinnerHistoryById(targetId);
      if (!removedItem) {
        setStatus("Data pemenang tidak ditemukan atau sudah berubah.", "warn");
        return;
      }

      if (decision === "restore") {
        var singleRestore = restoreWinnerNamesToEntries([removedItem.name]);
        if (singleRestore.added > 0) {
          setStatus("Pemenang dianulir. Telah dikembalikan ke daftar peserta.", "ok");
          return;
        }
        setStatus("Pemenang dianulir. Tetap tersedia pada daftar peserta.", "ok");
        return;
      }

      setStatus("Pemenang dianulir dan dihapus permanen.", "ok");
    });
  }

  function handleClearWinnerHistoryRequest() {
    if (!ensureControllerAccess("menghapus riwayat pemenang")) {
      return;
    }
    if (!ensureSpinUnlocked("menghapus riwayat pemenang")) {
      return;
    }

    if (!winnerHistory.length) {
      setStatus("Riwayat pemenang sudah kosong.", "warn");
      return;
    }

    var totalRecords = winnerHistory.length;
    openWinnerDecisionDialog(totalRecords, true).then(function (decision) {
      if (decision === "cancel") {
        return;
      }
      if (!ensureControllerAccess("menghapus riwayat pemenang")) {
        return;
      }
      if (!ensureSpinUnlocked("menghapus riwayat pemenang")) {
        return;
      }

      var removedItems = clearWinnerHistory();
      if (!removedItems.length) {
        setStatus("Riwayat pemenang sudah kosong.", "warn");
        return;
      }

      if (decision === "restore") {
        var names = [];
        for (var i = 0; i < removedItems.length; i += 1) {
          names.push(removedItems[i].name);
        }
        var bulkRestore = restoreWinnerNamesToEntries(names);
        if (bulkRestore.added > 0) {
          setStatus("Riwayat pemenang dihapus. Dikembalikan ke daftar peserta.", "ok");
          return;
        }
        setStatus("Riwayat pemenang dihapus. Tersedia pada daftar peserta.", "ok");
        return;
      }

      setStatus("Seluruh data pemenang dihapus permanen.", "ok");
    });
  }

  function padTwoDigits(value) {
    var num = Math.max(0, Math.floor(Number(value) || 0));
    return num < 10 ? "0" + String(num) : String(num);
  }

  function sanitizeExportFileNamePart(value, fallback) {
    var cleaned = String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36);
    if (cleaned) {
      return cleaned;
    }
    return String(fallback || "event");
  }

  function buildWinnerHistoryExportFileName() {
    var now = new Date();
    var stamp =
      String(now.getFullYear()) +
      padTwoDigits(now.getMonth() + 1) +
      padTwoDigits(now.getDate()) +
      "-" +
      padTwoDigits(now.getHours()) +
      padTwoDigits(now.getMinutes()) +
      padTwoDigits(now.getSeconds());
    var roomPart = sanitizeExportFileNamePart(roomId, "event");
    return "winner-history-" + roomPart + "-" + stamp + ".txt";
  }

  function buildWinnerHistoryExportText() {
    var exportDate = new Date();
    var exportDateLabel = exportDate.toLocaleString("id-ID", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });

    var lines = [];
    lines.push("WHEEL-O-ANYTHING - RIWAYAT PEMENANG");
    lines.push("EVENT ID: " + String(roomId || "-"));
    lines.push("DIEKSPOR: " + exportDateLabel);
    lines.push("TOTAL DATA: " + String(winnerHistory.length));
    lines.push("");

    var orderedHistory = winnerHistory.slice().reverse();
    for (var i = 0; i < orderedHistory.length; i += 1) {
      var item = orderedHistory[i];
      var name = String(item && item.name ? item.name : "-");
      var timestamp = String(item && item.timestamp ? item.timestamp : "-");
      var category = String(item && item.category ? item.category : "").trim();
      var prize = String(item && item.prize ? item.prize : "").trim();

      lines.push(String(i + 1) + ". " + name);
      lines.push("   Waktu: " + timestamp);
      if (category) {
        lines.push("   Kategori: " + category);
      }
      if (prize) {
        lines.push("   Hadiah: " + prize);
      }
      lines.push("");
    }

    lines.push("Powered by Krsna Visual");

    return lines.join("\n").replace(/\n+$/, "") + "\n";
  }

  function formatWaHeading(text) {
    var raw = String(text || "").trim();
    if (!raw) {
      return "";
    }
    return "*_" + raw + "_*";
  }

  function buildWinnerHistoryWhatsappText() {
    var exportDate = new Date();
    var exportDateLabel = exportDate.toLocaleString("id-ID", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });

    var lines = [];
    lines.push(formatWaHeading("WHEEL-O-ANYTHING - RIWAYAT PEMENANG"));
    lines.push(formatWaHeading("EVENT ID") + ": " + String(roomId || "-"));
    lines.push(formatWaHeading("DIEKSPOR") + ": " + exportDateLabel);
    lines.push(formatWaHeading("TOTAL DATA") + ": " + String(winnerHistory.length));
    lines.push("");

    var orderedHistory = winnerHistory.slice().reverse();
    for (var i = 0; i < orderedHistory.length; i += 1) {
      var item = orderedHistory[i];
      var name = String(item && item.name ? item.name : "-");
      var timestamp = String(item && item.timestamp ? item.timestamp : "-");
      var category = String(item && item.category ? item.category : "").trim();
      var prize = String(item && item.prize ? item.prize : "").trim();

      lines.push("*" + String(i + 1) + ". " + name + "*");
      lines.push("_Waktu:_ " + timestamp);
      if (category) {
        lines.push("_Kategori:_ " + category);
      }
      if (prize) {
        lines.push("_Hadiah:_ " + prize);
      }
      lines.push("");
    }

    lines.push("*_Powered by Krsna Visual_*");

    return lines.join("\n").replace(/\n+$/, "") + "\n";
  }

  function downloadTextFile(fileName, content) {
    if (!window.URL || typeof window.URL.createObjectURL !== "function" || typeof Blob !== "function") {
      return false;
    }

    var objectUrl = "";
    try {
      var blob = new Blob([String(content || "")], { type: "text/plain;charset=utf-8" });
      objectUrl = window.URL.createObjectURL(blob);

      var anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = String(fileName || "winner-history.txt");
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return true;
    } catch (error) {
      return false;
    } finally {
      if (objectUrl) {
        setTimeout(function () {
          try {
            window.URL.revokeObjectURL(objectUrl);
          } catch (error) {
            // no-op
          }
        }, 0);
      }
    }
  }

  function exportWinnerHistoryAsTxt() {
    if (!ensureSpinUnlocked("mengekspor riwayat pemenang")) {
      return;
    }
    var fileName = buildWinnerHistoryExportFileName();
    var notepadContent = buildWinnerHistoryExportText();
    if (downloadTextFile(fileName, notepadContent)) {
      setStatus("Riwayat pemenang berhasil diekspor ke file .txt", "ok");
      return;
    }

    copyTextToClipboard(notepadContent).then(function () {
      setStatus("Unduhan .txt tidak didukung. Konten di-copy ke clipboard.", "warn");
    }).catch(function () {
      window.prompt("Salin riwayat pemenang berikut:", notepadContent);
      setStatus("Unduhan .txt gagal. Copy manual ke Notepad.", "warn");
    });
  }

  function exportWinnerHistoryAsWhatsapp() {
    if (!ensureSpinUnlocked("mengekspor riwayat pemenang")) {
      return;
    }
    var whatsappContent = buildWinnerHistoryWhatsappText();
    copyTextToClipboard(whatsappContent).then(function () {
      setStatus("Format WhatsApp berhasil di-copy ke clipboard.", "ok");
    }).catch(function () {
      window.prompt("Salin format WhatsApp berikut:", whatsappContent);
      setStatus("Copy clipboard gagal. Salin format WhatsApp manual.", "warn");
    });
  }

  function handleExportWinnerHistoryRequest() {
    if (!ensureSpinUnlocked("mengekspor riwayat pemenang")) {
      return;
    }
    if (isHydratingState) {
      setStatus("Masih sinkronisasi. Coba ekspor lagi sesaat.", "warn");
      return;
    }

    if (!winnerHistory.length) {
      setStatus("Belum ada riwayat pemenang.", "warn");
      return;
    }

    openExportChoiceDialog().then(function (choice) {
      if (choice === "wa") {
        exportWinnerHistoryAsWhatsapp();
        return;
      }
      if (choice === "txt") {
        exportWinnerHistoryAsTxt();
      }
    });
  }

  function formatWinnerTimestamp(dateInput) {
    var dateValue = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
    if (!Number.isFinite(dateValue.getTime())) {
      dateValue = new Date();
    }

    var datePart = dateValue.toLocaleDateString("id-ID", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
    var timePart = dateValue.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    return datePart + ", " + timePart;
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

  function clearPresenceTimers() {
    if (presenceTimer) {
      clearInterval(presenceTimer);
      presenceTimer = 0;
    }
    if (presenceMonitorTimer) {
      clearInterval(presenceMonitorTimer);
      presenceMonitorTimer = 0;
    }
    if (adminMonitorTimer) {
      clearInterval(adminMonitorTimer);
      adminMonitorTimer = 0;
    }
  }

  function runInitialPageLoader() {
    var loader = ui.pageLoader;
    if (!loader) {
      document.body.classList.remove("page-preparing");
      document.body.classList.add("page-ready");
      return;
    }

    var startedAt = Date.now();
    var hasFinished = false;

    function finishLoader() {
      if (hasFinished) {
        return;
      }
      hasFinished = true;
      loader.classList.add("is-exit");
      document.body.classList.remove("page-preparing");
      document.body.classList.add("page-ready");
      setTimeout(function () {
        if (loader && loader.parentNode) {
          loader.parentNode.removeChild(loader);
        }
      }, 660);
    }

    function scheduleFinish() {
      var elapsed = Date.now() - startedAt;
      var waitMs = Math.max(0, PAGE_LOADER_MIN_MS - elapsed);
      setTimeout(finishLoader, waitMs);
    }

    if (document.readyState === "complete") {
      scheduleFinish();
    } else {
      window.addEventListener("load", scheduleFinish, { once: true });
      setTimeout(scheduleFinish, 2600);
    }
  }

  function setEntriesHydrationLoading(nextValue, loadingText) {
    var loading = Boolean(nextValue);

    if (ui.entriesTabNamesPanel) {
      ui.entriesTabNamesPanel.classList.toggle("is-loading", loading);
      ui.entriesTabNamesPanel.setAttribute("aria-busy", loading ? "true" : "false");
    }

    if (ui.entriesPanelLoaderText) {
      var message = String(loadingText || "").trim();
      ui.entriesPanelLoaderText.textContent = message || DEFAULT_ENTRIES_LOADING_TEXT;
    }
    if (ui.entriesPanelLoader) {
      ui.entriesPanelLoader.hidden = !loading;
    }
  }

  function setHydratingState(nextValue, loadingText) {
    isHydratingState = Boolean(nextValue);
    setEntriesHydrationLoading(isHydratingState, loadingText);
    updateEntryCount();
  }

  function getDisplayPresenceSnapshot() {
    var nowMs = Date.now();
    var hasPresence = lastDisplaySeenAt > 0;
    var ageMs = hasPresence ? Math.max(0, nowMs - lastDisplaySeenAt) : 0;
    var inReconnectGrace = hasPresence && nowMs <= displayReconnectGraceUntilMs;
    var isSpinFresh = hasPresence && ageMs <= DISPLAY_SPIN_STALE_MS;
    var isUiFresh = hasPresence && ageMs <= DISPLAY_UI_STALE_MS;
    var uiState = "none";

    if (!hasPresence) {
      uiState = "none";
    } else if (isSpinFresh) {
      uiState = "connected";
    } else if (isUiFresh || inReconnectGrace) {
      uiState = "unstable";
    } else {
      uiState = "disconnected";
    }

    return {
      hasPresence: hasPresence,
      ageMs: ageMs,
      isSpinFresh: isSpinFresh,
      isUiFresh: isUiFresh,
      inReconnectGrace: inReconnectGrace,
      uiState: uiState
    };
  }

  function triggerDisplayReconnectGrace() {
    displayReconnectGraceUntilMs = Date.now() + DISPLAY_RECONNECT_GRACE_MS;
    updateDisplayReadyFromPresence();
    updateInfoPanelIndicators();
  }

  function setDisplayReady(nextValue) {
    var value = Boolean(nextValue);
    if (displayReady === value) {
      return;
    }
    var wasReady = displayReady;
    displayReady = value;
    if (!wasReady && displayReady && roomRef && roomId && isEventIdActive()) {
      displayReconnectGraceUntilMs = 0;
      var displayConnectedToast = lastDisplayClientLabel
        ? "Display terhubung: " + lastDisplayClientLabel + "."
        : "Display terhubung.";
      setStatus(displayConnectedToast, "ok");
    }
    updateEntryCount();
    updateInfoPanelIndicators();
  }

  function updateDisplayReadyFromPresence() {
    var snapshot = getDisplayPresenceSnapshot();
    var wasDisplayReady = displayReady;
    setDisplayReady(snapshot.isSpinFresh);
    if (wasDisplayReady === displayReady) {
      updateInfoPanelIndicators();
    }
  }

  function adoptInFlightSpinForController() {
    if (!roomRef || !isActiveAdmin || awaitingContinue) {
      return;
    }

    roomRef.child("spinCommand").once("value").then(function (snapshot) {
      if (!roomRef || !isActiveAdmin || awaitingContinue) {
        return;
      }

      var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
      if (!payload || typeof payload !== "object" || !payload.commandId) {
        return;
      }

      var incomingSpinId = typeof payload.spinId === "string" ? payload.spinId : "";
      var sameSpin = Boolean(isSpinning && activeSpinId && incomingSpinId && activeSpinId === incomingSpinId);
      if (sameSpin) {
        return;
      }

      var adoptedSettings = sanitizeSettingsConfig(payload.settings);
      clearSpinTimeout();
      isSpinning = true;
      activeSpinId = incomingSpinId || null;
      activeSpinAutoRemove = false;
      updateEntryCount();

      spinTimeoutHandle = setTimeout(function () {
        if (!isSpinning) {
          return;
        }
        if (incomingSpinId && activeSpinId && activeSpinId !== incomingSpinId) {
          return;
        }
        failSpinRequest("Tidak ada respons dari display. Periksa halaman display, lalu ulangi SPIN.");
      }, adoptedSettings.minSpinMs + 60000);
    }).catch(function () {
      // no-op
    });
  }

  function setActiveAdminRole(nextValue, options) {
    var next = Boolean(nextValue);
    var silent = Boolean(options && options.silent);

    if (isActiveAdmin === next) {
      updateControlAccessState();
      return;
    }

    isActiveAdmin = next;
    adminClaimInFlight = false;

    if (roomRef) {
      if (isActiveAdmin) {
        try {
          roomRef.child(ACTIVE_ADMIN_NODE_KEY).onDisconnect().remove();
        } catch (error) {
          // no-op
        }
        publishAdminPresence();
        adoptInFlightSpinForController();
      } else {
        try {
          roomRef.child(ACTIVE_ADMIN_NODE_KEY).onDisconnect().cancel();
        } catch (error) {
          // no-op
        }
        clearQueuedEntriesAction();
        clearPendingAdminStatePost();
        clearSpinTimeout();
        isSpinning = false;
        activeSpinId = null;
        activeSpinAutoRemove = false;
      }
    }

    updateEntryCount();

    if (!silent && roomRef && roomId && !isHydratingState) {
      if (isActiveAdmin) {
        setStatus("Mode ADMIN aktif.", "ok");
      } else {
        setStatus("Mode VIEW-ONLY aktif.", "warn");
      }
    }
  }

  function updateActiveAdminSnapshot(payload) {
    if (!payload || typeof payload !== "object") {
      activeAdminSessionId = "";
      activeAdminLastSeen = 0;
      return;
    }
    activeAdminSessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
    activeAdminLastSeen = Number(payload.lastSeen) || 0;
  }

  function monitorActiveAdmin() {
    if (!roomRef) {
      return;
    }

    var now = Date.now();
    var hasLeader = Boolean(activeAdminSessionId);
    var isLeaderFresh = hasLeader && activeAdminLastSeen > 0 && now - activeAdminLastSeen <= ACTIVE_ADMIN_STALE_MS;
    var shouldBeActive = isLeaderFresh && activeAdminSessionId === adminSessionId;

    setActiveAdminRole(shouldBeActive, {
      silent: isHydratingState || !roomRef || !roomId || !hasLeader
    });

    if (shouldBeActive) {
      return;
    }

    if (adminClaimInFlight || now < nextAdminClaimAt) {
      return;
    }

    if (!hasLeader || !isLeaderFresh) {
      claimActiveAdmin(false);
    }
  }

  function claimActiveAdmin(forceClaim) {
    if (!roomRef || adminClaimInFlight) {
      return;
    }

    var force = Boolean(forceClaim);
    adminClaimInFlight = true;
    if (force) {
      nextAdminClaimAt = 0;
    }

    var claimAttemptAt = Date.now();
    roomRef.child(ACTIVE_ADMIN_NODE_KEY).transaction(function (current) {
      var payload = current && typeof current === "object" ? current : null;
      var currentSessionId = payload && typeof payload.sessionId === "string" ? payload.sessionId : "";
      var currentLastSeen = payload ? Number(payload.lastSeen) || 0 : 0;
      var isCurrentFresh = Boolean(
        currentSessionId &&
        currentLastSeen > 0 &&
        claimAttemptAt - currentLastSeen <= ACTIVE_ADMIN_STALE_MS
      );

      if (!force && currentSessionId && isCurrentFresh && currentSessionId !== adminSessionId) {
        return;
      }

      return {
        sessionId: adminSessionId,
        roomId: roomId,
        claimedAt: payload && Number(payload.claimedAt) > 0 ? Number(payload.claimedAt) : claimAttemptAt,
        lastSeen: claimAttemptAt
      };
    }, function (error, committed, snapshot) {
      adminClaimInFlight = false;
      nextAdminClaimAt = Date.now() + ACTIVE_ADMIN_RETRY_MS;

      if (error) {
        if (force) {
          setStatus("Gagal mengambil kontrol. Periksa koneksi.", "error");
        }
        return;
      }

      if (snapshot && typeof snapshot.val === "function") {
        updateActiveAdminSnapshot(snapshot.val());
      }

      if (committed) {
        nextAdminClaimAt = 0;
      } else if (force) {
        setStatus("Admin lain masih aktif.", "warn");
      }

      monitorActiveAdmin();
    }, false);
  }

  function requestTakeOver() {
    if (!roomRef || !roomId || isHydratingState) {
      setStatus("Event ID belum siap.", "warn");
      return;
    }
    if (isActiveAdmin) {
      setStatus("Tab ini sudah menjadi ADMIN aktif.", "info", { toast: false });
      return;
    }

    setStatus("Mengirim permintaan TAKE OVER...", "info", { toast: false });
    claimActiveAdmin(true);
  }

  function handleRoleBadgeTakeOverClick() {
    if (!roomRef || !roomId || isHydratingState) {
      setStatus("Event ID belum siap.", "warn");
      return;
    }
    if (isActiveAdmin) {
      setStatus("Tab ini sudah menjadi ADMIN aktif.", "info", { toast: false });
      return;
    }

    openTakeOverConfirmDialog().then(function (accepted) {
      if (!accepted) {
        return;
      }
      requestTakeOver();
    });
  }

  function publishAdminPresence() {
    if (!roomRef) {
      return;
    }
    var now = Date.now();
    roomRef.child("adminPresence").set({
      sessionId: adminSessionId,
      clientId: adminClientId,
      roomId: roomId,
      lastSeen: now
    });

    if (!isActiveAdmin) {
      return;
    }

    roomRef.child(ACTIVE_ADMIN_NODE_KEY).transaction(function (current) {
      var payload = current && typeof current === "object" ? current : null;
      if (!payload || payload.sessionId !== adminSessionId) {
        return;
      }
      return {
        sessionId: adminSessionId,
        clientId: adminClientId,
        roomId: roomId,
        claimedAt: Number(payload.claimedAt) > 0 ? Number(payload.claimedAt) : now,
        lastSeen: now
      };
    }, function (error, committed, snapshot) {
      if (snapshot && typeof snapshot.val === "function") {
        updateActiveAdminSnapshot(snapshot.val());
      }
      if (!error && !committed) {
        monitorActiveAdmin();
      }
    }, false);
    activeAdminSessionId = adminSessionId;
    activeAdminLastSeen = now;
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
      source = "admin";
    }
    return {
      roomId: roomId,
      lastActivityAt: now,
      lastActivityBy: adminSessionId,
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

  function getDisplayLink() {
    if (!roomId || !roomAccessKey) {
      return "";
    }
    return common.buildPageUrl(DISPLAY_PAGE_PATH, roomId, roomAccessKey);
  }

  function clearRoomIdAutoCommitTimer() {
    if (!roomIdAutoCommitTimer) {
      return;
    }
    clearTimeout(roomIdAutoCommitTimer);
    roomIdAutoCommitTimer = 0;
  }

  function scheduleRoomIdAutoCommit(delayMs) {
    if (!ui.roomIdInput) {
      return;
    }
    clearRoomIdAutoCommitTimer();
    var waitMs = Number(delayMs);
    if (!Number.isFinite(waitMs) || waitMs < 0) {
      waitMs = EVENT_ID_AUTO_COMMIT_DELAY_MS;
    }
    roomIdAutoCommitTimer = setTimeout(function () {
      roomIdAutoCommitTimer = 0;
      commitRoomIdFromInput();
    }, waitMs);
  }

  function commitRoomIdFromInput() {
    clearRoomIdAutoCommitTimer();
    if (!ui.roomIdInput) {
      return Boolean(roomId);
    }

    var displayRoomId = sanitizeRoomIdDisplayValue(ui.roomIdInput.value);
    var normalizedRoomId = common.sanitizeRoomId(displayRoomId);
    var normalizedRoomAccessKey = resolveRoomAccessKey(normalizedRoomId, roomAccessKey);
    ui.roomIdInput.value = displayRoomId;
    if (normalizedRoomId && displayRoomId) {
      saveStoredRoomIdDisplay(normalizedRoomId, displayRoomId);
      if (roomRef && normalizedRoomId === roomId) {
        pushRoomIdDisplayToMeta(roomRef, normalizedRoomId, displayRoomId);
      }
    }
    if (normalizedRoomId !== roomId || normalizedRoomAccessKey !== roomAccessKey || !roomRef) {
      isRoomIdDirty = false;
      updateEntryCount();
      return connectRoom(normalizedRoomId, normalizedRoomAccessKey, displayRoomId);
    }
    isRoomIdDirty = false;
    updateEntryCount();
    return Boolean(roomId);
  }

  function copyTextToClipboard(text) {
    var value = String(text || "");
    if (!value) {
      return Promise.reject(new Error("empty"));
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(value);
    }

    return new Promise(function (resolve, reject) {
      var tempInput = document.createElement("textarea");
      tempInput.value = value;
      tempInput.setAttribute("readonly", "readonly");
      tempInput.style.position = "fixed";
      tempInput.style.top = "-9999px";
      tempInput.style.left = "-9999px";
      document.body.appendChild(tempInput);
      tempInput.focus();
      tempInput.select();
      var copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (error) {
        copied = false;
      }
      document.body.removeChild(tempInput);
      if (copied) {
        resolve();
      } else {
        reject(new Error("copy_failed"));
      }
    });
  }

  function sanitizeSpinSeconds(raw) {
    var parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      parsed = 5;
    }
    parsed = common.clamp(parsed, 3, 15);
    return Math.round(parsed);
  }

  function sanitizeSettingsConfig(value) {
    var raw = value && typeof value === "object" ? value : {};
    var minSpinMs = Number(raw.minSpinMs);
    var audioTickEnabled = true;
    var winnerZoomEnabled = false;
    if (!Number.isFinite(minSpinMs)) {
      minSpinMs = 5000;
    }
    minSpinMs = Math.round(common.clamp(minSpinMs, 3000, 15000));
    if (typeof raw.audioTickEnabled === "boolean") {
      audioTickEnabled = raw.audioTickEnabled;
    }
    if (typeof raw.winnerZoomEnabled === "boolean") {
      winnerZoomEnabled = raw.winnerZoomEnabled;
    }
    return {
      minSpinMs: minSpinMs,
      autoRemove: Boolean(raw.autoRemove),
      audioTickEnabled: audioTickEnabled,
      winnerZoomEnabled: winnerZoomEnabled
    };
  }

  function updateSpinDurationLabel(value) {
    if (!ui.minSpinSecondsValue) {
      return;
    }
    var seconds = sanitizeSpinSeconds(value);
    ui.minSpinSecondsValue.textContent = seconds + " detik";
  }

  function readSettings() {
    var minSpinSeconds = sanitizeSpinSeconds(ui.minSpinSeconds.value);
    ui.minSpinSeconds.value = String(minSpinSeconds);
    updateSpinDurationLabel(minSpinSeconds);
    var audioTickEnabled = true;
    if (ui.spinTickAudioEnabled) {
      audioTickEnabled = Boolean(ui.spinTickAudioEnabled.checked);
    }
    var winnerZoomEnabled = false;
    if (ui.winnerZoomEnabled) {
      winnerZoomEnabled = Boolean(ui.winnerZoomEnabled.checked);
    }
    return {
      minSpinMs: Math.round(minSpinSeconds * 1000),
      autoRemove: Boolean(ui.autoRemoveWinner.checked),
      audioTickEnabled: audioTickEnabled,
      winnerZoomEnabled: winnerZoomEnabled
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

  function readBannerContext() {
    var category = sanitizeBannerText(ui.winnerCategoryInput && ui.winnerCategoryInput.value, 80);
    var prize = sanitizeBannerText(ui.winnerPrizeInput && ui.winnerPrizeInput.value, 120);

    return {
      category: category,
      prize: prize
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

  function sanitizeCustomColorCount(raw) {
    var parsed = Number(raw);
    if (parsed === 4) {
      return 4;
    }
    if (parsed === 3) {
      return 3;
    }
    return 2;
  }

  function getSelectedCustomColorCount() {
    if (!ui.customColorCountRadios || !ui.customColorCountRadios.length) {
      return 2;
    }

    for (var i = 0; i < ui.customColorCountRadios.length; i += 1) {
      if (ui.customColorCountRadios[i].checked) {
        return ui.customColorCountRadios[i].value;
      }
    }

    return ui.customColorCountRadios[0].value;
  }

  function setSelectedCustomColorCount(value) {
    if (!ui.customColorCountRadios || !ui.customColorCountRadios.length) {
      return;
    }

    var targetValue = String(sanitizeCustomColorCount(value));
    var hasMatch = false;
    for (var i = 0; i < ui.customColorCountRadios.length; i += 1) {
      var radio = ui.customColorCountRadios[i];
      var isMatch = radio.value === targetValue;
      radio.checked = isMatch;
      if (isMatch) {
        hasMatch = true;
      }
    }

    if (!hasMatch) {
      ui.customColorCountRadios[0].checked = true;
    }
  }

  function sanitizeTextColorChoice(raw) {
    var normalized = normalizeHexColor(raw, DEFAULT_TEXT_COLOR);
    if (normalized === "#ffffff") {
      return "#ffffff";
    }
    return "#000000";
  }

  function getSelectedSliceTextColor() {
    if (!ui.sliceTextColorSwitch) {
      return DEFAULT_TEXT_COLOR;
    }
    return ui.sliceTextColorSwitch.checked ? "#ffffff" : "#000000";
  }

  function setSelectedSliceTextColor(value) {
    if (!ui.sliceTextColorSwitch) {
      return;
    }
    ui.sliceTextColorSwitch.checked = sanitizeTextColorChoice(value) === "#ffffff";
  }

  function setCustomControlsVisibility(mode, customCount) {
    var isCustom = mode === "custom";
    var normalizedCount = sanitizeCustomColorCount(customCount);
    if (ui.customAppearanceControls) {
      ui.customAppearanceControls.hidden = !isCustom;
      ui.customAppearanceControls.dataset.count = String(normalizedCount);
    }
    if (ui.customColor3Wrap) {
      ui.customColor3Wrap.hidden = !isCustom || normalizedCount < 3;
    }
    if (ui.customColor4Wrap) {
      ui.customColor4Wrap.hidden = !isCustom || normalizedCount < 4;
    }
  }

  function readCustomColors(customCount) {
    var normalizedCount = sanitizeCustomColorCount(customCount);
    var color1 = normalizeHexColor(ui.customColor1 && ui.customColor1.value, DEFAULT_CUSTOM_COLORS[0]);
    var color2 = normalizeHexColor(ui.customColor2 && ui.customColor2.value, DEFAULT_CUSTOM_COLORS[1]);
    var color3 = normalizeHexColor(ui.customColor3 && ui.customColor3.value, DEFAULT_CUSTOM_COLORS[2]);
    var color4 = normalizeHexColor(ui.customColor4 && ui.customColor4.value, DEFAULT_CUSTOM_COLORS[3]);

    if (ui.customColor1) {
      ui.customColor1.value = color1;
    }
    if (ui.customColor2) {
      ui.customColor2.value = color2;
    }
    if (ui.customColor3) {
      ui.customColor3.value = color3;
    }
    if (ui.customColor4) {
      ui.customColor4.value = color4;
    }

    var colors = [color1, color2];
    if (normalizedCount >= 3) {
      colors.push(color3);
    }
    if (normalizedCount >= 4) {
      colors.push(color4);
    }
    return colors;
  }

  function buildPreviewColors(baseColors) {
    var colors = Array.isArray(baseColors) ? baseColors : [];
    if (colors.length === 0) {
      return [];
    }

    var total = 8;
    var result = [];
    for (var i = 0; i < total; i += 1) {
      result.push(colors[i % colors.length]);
    }
    return result;
  }

  function readAppearance() {
    var textColor = sanitizeTextColorChoice(getSelectedSliceTextColor());
    appearance.textColor = textColor;
    appearance.sliceOutline = false;
    setSelectedSliceTextColor(textColor);

    var selectedKey = ui.slicePalette ? ui.slicePalette.value : common.DEFAULT_PALETTE_KEY;
    if (selectedKey === CUSTOM_PALETTE_VALUE) {
      var customCount = sanitizeCustomColorCount(getSelectedCustomColorCount());
      setSelectedCustomColorCount(customCount);
      appearance.mode = "custom";
      appearance.customColors = readCustomColors(customCount);
      setCustomControlsVisibility(appearance.mode, customCount);
      return {
        mode: appearance.mode,
        paletteKey: appearance.paletteKey,
        customColors: appearance.customColors.slice(),
        textColor: appearance.textColor,
        sliceOutline: appearance.sliceOutline
      };
    }

    appearance.mode = "preset";
    appearance.paletteKey = common.normalizePaletteKey(selectedKey);
    setCustomControlsVisibility(appearance.mode, appearance.customColors.length);
    return {
      mode: appearance.mode,
      paletteKey: appearance.paletteKey,
      customColors: appearance.customColors.slice(),
      textColor: appearance.textColor,
      sliceOutline: appearance.sliceOutline
    };
  }

  function sanitizeCustomColorList(value) {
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
    return DEFAULT_CUSTOM_COLORS.slice(0, 2);
  }

  function sanitizeAppearanceConfig(value) {
    var raw = value && typeof value === "object" ? value : {};
    var mode = raw.mode === "custom" ? "custom" : "preset";
    var paletteKey = common.normalizePaletteKey(raw.paletteKey);
    var customColors = sanitizeCustomColorList(raw.customColors);
    var textColor = sanitizeTextColorChoice(raw.textColor);

    return {
      mode: mode,
      paletteKey: paletteKey,
      customColors: customColors,
      textColor: textColor,
      sliceOutline: false
    };
  }

  function renderPalettePreview(appearanceConfig) {
    if (!ui.palettePreview) {
      return;
    }

    var config = appearanceConfig || appearance;
    var sourceColors;
    if (config.mode === "custom") {
      sourceColors = Array.isArray(config.customColors) && config.customColors.length ? config.customColors : DEFAULT_CUSTOM_COLORS.slice(0, 2);
    } else {
      sourceColors = common.getPaletteOrDefault(config.paletteKey).colors;
    }

    var previewColors = buildPreviewColors(sourceColors);
    ui.palettePreview.innerHTML = "";

    for (var i = 0; i < previewColors.length; i += 1) {
      var swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.backgroundColor = previewColors[i];
      ui.palettePreview.appendChild(swatch);
    }
  }

  function initializeAppearanceControls() {
    if (!ui.slicePalette) {
      return;
    }

    var entries = common.getPaletteEntries();
    ui.slicePalette.innerHTML = "";

    for (var i = 0; i < entries.length; i += 1) {
      var item = entries[i];
      var option = document.createElement("option");
      option.value = item.key;
      option.textContent = item.label;
      ui.slicePalette.appendChild(option);
    }

    var customOption = document.createElement("option");
    customOption.value = CUSTOM_PALETTE_VALUE;
    customOption.textContent = "Custom";
    ui.slicePalette.appendChild(customOption);

    setSelectedCustomColorCount(appearance.customColors.length);
    if (ui.customColor1) {
      ui.customColor1.value = normalizeHexColor(appearance.customColors[0], DEFAULT_CUSTOM_COLORS[0]);
    }
    if (ui.customColor2) {
      ui.customColor2.value = normalizeHexColor(appearance.customColors[1], DEFAULT_CUSTOM_COLORS[1]);
    }
    if (ui.customColor3) {
      ui.customColor3.value = normalizeHexColor(appearance.customColors[2], DEFAULT_CUSTOM_COLORS[2]);
    }
    if (ui.customColor4) {
      ui.customColor4.value = normalizeHexColor(appearance.customColors[3], DEFAULT_CUSTOM_COLORS[3]);
    }
    setSelectedSliceTextColor(appearance.textColor);

    ui.slicePalette.value = appearance.mode === "custom" ? CUSTOM_PALETTE_VALUE : appearance.paletteKey;
    setCustomControlsVisibility(appearance.mode, sanitizeCustomColorCount(appearance.customColors.length));
    renderPalettePreview(appearance);
  }

  function sanitizeWinnerHistoryList(value) {
    var list = Array.isArray(value) ? value : [];
    var result = [];
    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];
      if (!item || typeof item !== "object") {
        continue;
      }

      var name = sanitizeBannerText(item.name, 160);
      if (!name) {
        continue;
      }

      var winnerContext = sanitizeWinnerContext(item);
      var timestamp = sanitizeBannerText(item.timestamp, 80);
      if (!timestamp) {
        timestamp = formatWinnerTimestamp(new Date());
      }

      result.push({
        id: sanitizeBannerText(item.id, 72) || common.randomId("wh"),
        name: name,
        timestamp: timestamp,
        category: winnerContext.category,
        prize: winnerContext.prize
      });

      if (result.length >= WINNER_HISTORY_MAX) {
        break;
      }
    }
    return result;
  }

  function sanitizeRoundControlState(value) {
    var raw = value && typeof value === "object" ? value : {};
    var awaiting = Boolean(raw.awaitingContinue);
    var pendingWinner = sanitizeBannerText(raw.pendingWinnerName, 160);
    var pendingAutoRemove = Boolean(raw.pendingWinnerAutoRemove) && Boolean(pendingWinner);
    var lastHandledResultId = sanitizeBannerText(raw.lastHandledResultId, 128);

    return {
      awaitingContinue: awaiting,
      pendingWinnerName: awaiting ? pendingWinner : "",
      pendingWinnerAutoRemove: awaiting ? pendingAutoRemove : false,
      lastHandledResultId: lastHandledResultId
    };
  }

  function sanitizePersistedState(value) {
    var raw = value && typeof value === "object" ? value : {};
    var entries = sanitizeEntriesList(raw.entries);
    var settings = sanitizeSettingsConfig(raw.settings);
    var sanitizedAppearance = sanitizeAppearanceConfig(raw.appearance);
    var banner = sanitizeWinnerContext(raw.bannerContext);
    var history = sanitizeWinnerHistoryList(raw.winnerHistory);
    var roundControl = sanitizeRoundControlState(raw.roundControl);

    return {
      entries: entries,
      settings: settings,
      appearance: sanitizedAppearance,
      bannerContext: banner,
      winnerHistory: history,
      roundControl: roundControl
    };
  }

  function hasPersistedStatePayload(value) {
    if (!value || typeof value !== "object") {
      return false;
    }
    return (
      Object.prototype.hasOwnProperty.call(value, "entries") ||
      Object.prototype.hasOwnProperty.call(value, "settings") ||
      Object.prototype.hasOwnProperty.call(value, "appearance") ||
      Object.prototype.hasOwnProperty.call(value, "bannerContext") ||
      Object.prototype.hasOwnProperty.call(value, "winnerHistory") ||
      Object.prototype.hasOwnProperty.call(value, "roundControl")
    );
  }

  function applyStateToUI(stateValue) {
    var incomingStateId = stateValue && typeof stateValue.stateId === "string" ? stateValue.stateId : "";
    if (incomingStateId) {
      lastAdminStateId = incomingStateId;
    }

    var statePayload = sanitizePersistedState(stateValue);
    var entriesSignature = buildEntriesSignature(statePayload.entries);
    if (incomingStateId) {
      latestPostedEntriesStateId = incomingStateId;
      latestDbAckEntriesStateId = incomingStateId;
    }
    latestPostedEntriesSignature = entriesSignature;
    latestDbAckEntriesSignature = entriesSignature;

    if (ui.entriesInput) {
      ui.entriesInput.value = statePayload.entries.join("\n");
    }

    var minSpinSeconds = sanitizeSpinSeconds(Math.round(statePayload.settings.minSpinMs / 1000));
    if (ui.minSpinSeconds) {
      ui.minSpinSeconds.value = String(minSpinSeconds);
    }
    updateSpinDurationLabel(minSpinSeconds);

    if (ui.autoRemoveWinner) {
      ui.autoRemoveWinner.checked = Boolean(statePayload.settings.autoRemove);
    }
    if (ui.spinTickAudioEnabled) {
      ui.spinTickAudioEnabled.checked = statePayload.settings.audioTickEnabled !== false;
    }
    if (ui.winnerZoomEnabled) {
      ui.winnerZoomEnabled.checked = statePayload.settings.winnerZoomEnabled === true;
    }

    if (ui.winnerCategoryInput) {
      ui.winnerCategoryInput.value = statePayload.bannerContext.category;
    }
    if (ui.winnerPrizeInput) {
      ui.winnerPrizeInput.value = statePayload.bannerContext.prize;
    }

    appearance = {
      mode: statePayload.appearance.mode,
      paletteKey: statePayload.appearance.paletteKey,
      customColors: statePayload.appearance.customColors.slice(),
      textColor: statePayload.appearance.textColor,
      sliceOutline: false
    };

    if (ui.slicePalette) {
      ui.slicePalette.value = appearance.mode === "custom" ? CUSTOM_PALETTE_VALUE : appearance.paletteKey;
    }
    setSelectedCustomColorCount(appearance.customColors.length);
    if (ui.customColor1) {
      ui.customColor1.value = normalizeHexColor(appearance.customColors[0], DEFAULT_CUSTOM_COLORS[0]);
    }
    if (ui.customColor2) {
      ui.customColor2.value = normalizeHexColor(appearance.customColors[1], DEFAULT_CUSTOM_COLORS[1]);
    }
    if (ui.customColor3) {
      ui.customColor3.value = normalizeHexColor(appearance.customColors[2], DEFAULT_CUSTOM_COLORS[2]);
    }
    if (ui.customColor4) {
      ui.customColor4.value = normalizeHexColor(appearance.customColors[3], DEFAULT_CUSTOM_COLORS[3]);
    }
    setSelectedSliceTextColor(appearance.textColor);
    setCustomControlsVisibility(appearance.mode, appearance.customColors.length);
    renderPalettePreview(appearance);

    winnerHistory = statePayload.winnerHistory.slice();
    renderWinnerHistory();
    refreshLastWinnerDisplay();

    clearSpinTimeout();
    isSpinning = false;
    activeSpinId = null;
    activeSpinAutoRemove = false;
    awaitingContinue = Boolean(statePayload.roundControl.awaitingContinue);
    pendingWinnerName = awaitingContinue ? statePayload.roundControl.pendingWinnerName : "";
    pendingWinnerAutoRemove = awaitingContinue && Boolean(statePayload.roundControl.pendingWinnerAutoRemove);
    lastSpinResultId = statePayload.roundControl.lastHandledResultId || "";

    updateEntryCount();
  }

  function getLocalStateKey(targetRoomId, targetRoomAccessKey) {
    var roomPathId = common.composeRoomPathId(targetRoomId || roomId, targetRoomAccessKey || roomAccessKey);
    if (!roomPathId) {
      return "";
    }
    return LOCAL_STORAGE_PREFIX + roomPathId;
  }

  function buildStateSnapshot() {
    var entriesSnapshot = getCurrentEntriesSnapshot();
    return {
      entries: entriesSnapshot.entries.slice(),
      settings: readSettings(),
      appearance: readAppearance(),
      bannerContext: readBannerContext(),
      winnerHistory: sanitizeWinnerHistoryList(winnerHistory),
      roundControl: sanitizeRoundControlState({
        awaitingContinue: awaitingContinue,
        pendingWinnerName: pendingWinnerName,
        pendingWinnerAutoRemove: pendingWinnerAutoRemove,
        lastHandledResultId: lastSpinResultId
      })
    };
  }

  function buildAdminStatePayload() {
    var snapshot = buildStateSnapshot();
    return {
      stateId: common.randomId("state"),
      entries: snapshot.entries,
      settings: snapshot.settings,
      appearance: snapshot.appearance,
      bannerContext: snapshot.bannerContext,
      winnerHistory: snapshot.winnerHistory,
      roundControl: snapshot.roundControl,
      sentAt: Date.now(),
      roomId: roomId,
      adminSessionId: adminSessionId
    };
  }

  function saveStateToLocal(targetRoomId, statePayload) {
    var key = getLocalStateKey(targetRoomId, roomAccessKey);
    if (!key || !window.localStorage) {
      return;
    }

    var payload = sanitizePersistedState(statePayload || buildStateSnapshot());
    try {
      window.localStorage.setItem(key, JSON.stringify({
        version: 1,
        roomId: common.sanitizeRoomId(targetRoomId || roomId),
        savedAt: Date.now(),
        data: payload
      }));
    } catch (error) {
      // no-op
    }
  }

  function loadStateFromLocal(targetRoomId) {
    var key = getLocalStateKey(targetRoomId, roomAccessKey);
    if (!key || !window.localStorage) {
      return null;
    }

    var rawText = "";
    try {
      rawText = window.localStorage.getItem(key);
    } catch (error) {
      rawText = "";
    }
    if (!rawText) {
      return null;
    }

    try {
      var parsed = JSON.parse(rawText);
      var payload = parsed && typeof parsed === "object" && parsed.data ? parsed.data : parsed;
      if (!payload || typeof payload !== "object") {
        return null;
      }
      return sanitizePersistedState(payload);
    } catch (error) {
      return null;
    }
  }

  function hydrateStateForRoom(targetRoomRef, targetRoomId, token) {
    var localFallback = loadStateFromLocal(targetRoomId);

    return targetRoomRef.child("adminState").once("value").then(function (snapshot) {
      if (token !== roomHydrationToken || targetRoomRef !== roomRef || targetRoomId !== roomId) {
        return;
      }

      var remoteRaw = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
      if (hasPersistedStatePayload(remoteRaw)) {
        applyStateToUI(remoteRaw);
        saveStateToLocal(targetRoomId);
        if (awaitingContinue) {
          if (isActiveAdmin) {
            setStatus("Terhubung ke Event ID: " + targetRoomId + ". Klik READY untuk melanjutkan.", "warn");
          } else {
            setStatus("Terhubung ke Event ID: " + targetRoomId + ". Menunggu READY oleh admin.", "warn");
          }
        } else {
          setStatus("Terhubung ke Event ID: " + targetRoomId, "ok");
        }
        return;
      }

      if (localFallback) {
        applyStateToUI(localFallback);
        setHydratingState(false);
        postAdminState();
        if (awaitingContinue) {
          if (isActiveAdmin) {
            setStatus("Data lokal dipulihkan. Klik READY untuk melanjutkan.", "warn");
          } else {
            setStatus("Data lokal dipulihkan. Menunggu READY oleh admin.", "warn");
          }
        } else {
          setStatus("Data lokal dipulihkan untuk Event ID: " + targetRoomId, "ok");
        }
        return;
      }

      clearEntriesInput();
      setStatus("Terhubung ke Event ID: " + targetRoomId, "ok");
    }).catch(function (error) {
      if (token !== roomHydrationToken || targetRoomRef !== roomRef || targetRoomId !== roomId) {
        return;
      }

      var errorCode = String(
        (error && (error.code || error.message)) || ""
      ).toLowerCase();
      var isPermissionDenied = errorCode.indexOf("permission_denied") >= 0 || errorCode.indexOf("permission denied") >= 0;
      if (common && typeof common.reportClientIndicator === "function") {
        common.reportClientIndicator(
          isPermissionDenied ? "AdminSyncPermissionDenied" : "AdminRealtimeSyncDegraded",
          isPermissionDenied ?
            "Akses room ditolak saat sinkronisasi admin." :
            "Sinkronisasi realtime admin terganggu.",
          {
            key: isPermissionDenied ? "admin_sync_permission_denied" : "admin_sync_degraded",
            severity: isPermissionDenied ? "warning" : "error",
            cooldownMs: 30000,
            tags: ["realtime_sync", "room_access"],
            context: {
              roomId: targetRoomId || "-",
              hasLocalFallback: Boolean(localFallback),
              code: errorCode || "-"
            },
            roomId: targetRoomId || ""
          }
        );
      }

      if (localFallback) {
        applyStateToUI(localFallback);
        setHydratingState(false);
        if (!isPermissionDenied) {
          postAdminState();
          setStatus("Koneksi tidak stabil. Data lokal berhasil dipulihkan.", "warn", { toast: false });
          return;
        }
        setStatus("Akses Event ID ditolak. Gunakan URL admin terbaru.", "warn");
        return;
      }

      if (isPermissionDenied) {
        setStatus("Akses Event ID ditolak. Gunakan URL admin terbaru.", "warn");
        return;
      }
      setStatus("Sinkronisasi Event ID tertunda. Sistem akan mencoba ulang otomatis.", "info", { toast: false });
    }).finally(function () {
      if (token !== roomHydrationToken || targetRoomRef !== roomRef || targetRoomId !== roomId) {
        return;
      }
      setHydratingState(false);
    });
  }

  function handleDisplayPresenceSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    if (!payload || typeof payload !== "object") {
      if (lastDisplaySeenAt > 0) {
        displayReconnectGraceUntilMs = Date.now() + DISPLAY_RECONNECT_GRACE_MS;
      }
      lastDisplayClientLabel = "";
      displayAppliedStateId = "";
      displayAppliedEntriesSignature = "";
      displayAppliedEntriesCount = -1;
      displayAudioRuntime = createDefaultDisplayAudioRuntime();
      updateDisplayReadyFromPresence();
      updateEntryCount();
      return;
    }
    hasDisplayLinkBeenClicked = true;
    var seenAt = Number(payload.lastSeen) || 0;
    if (seenAt > lastDisplaySeenAt) {
      lastDisplaySeenAt = seenAt;
    }
    displayReconnectGraceUntilMs = 0;
    lastDisplayClientLabel = sanitizeDisplayClientLabel(payload.clientLabel);
    displayAppliedStateId = typeof payload.appliedStateId === "string" ? payload.appliedStateId : "";
    displayAppliedEntriesSignature = typeof payload.appliedEntriesSignature === "string"
      ? payload.appliedEntriesSignature
      : "";
    var presenceEntriesCount = Number(payload.entriesCount);
    displayAppliedEntriesCount = Number.isFinite(presenceEntriesCount)
      ? Math.max(0, Math.round(presenceEntriesCount))
      : -1;
    displayAudioRuntime = sanitizeDisplayAudioRuntime(payload.audio);
    updateDisplayReadyFromPresence();
    updateEntryCount();
  }

  function handleAdminStateRealtimeSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    if (!hasPersistedStatePayload(payload)) {
      return;
    }

    var payloadStateId = typeof payload.stateId === "string" ? payload.stateId : "";
    if (payloadStateId && payloadStateId === lastAdminStateId) {
      return;
    }

    var payloadAdminSessionId = typeof payload.adminSessionId === "string" ? payload.adminSessionId : "";
    var fromThisSession = Boolean(payloadAdminSessionId && payloadAdminSessionId === adminSessionId);
    if (isActiveAdmin && (fromThisSession || !payloadAdminSessionId)) {
      if (payloadStateId) {
        lastAdminStateId = payloadStateId;
      }
      return;
    }

    applyStateToUI(payload);
    saveStateToLocal(roomId, payload);
  }

  function handleActiveAdminSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    updateActiveAdminSnapshot(payload);
    monitorActiveAdmin();
  }

  function handleSpinResultSnapshot(snapshot) {
    var payload = snapshot && typeof snapshot.val === "function" ? snapshot.val() : null;
    if (!payload || typeof payload !== "object") {
      return;
    }
    var rotationValue = Number(payload.rotation);
    if (Number.isFinite(rotationValue)) {
      lastKnownDisplayRotation = common.normalizeAngle(rotationValue);
    }

    var resultSignature = String(
      payload.resultId ||
      (payload.spinId ? payload.spinId + ":" + String(payload.finishedAt || 0) : "")
    );
    if (!resultSignature || resultSignature === lastSpinResultId) {
      return;
    }

    var isActiveSpinResult = Boolean(
      isSpinning &&
      activeSpinId &&
      payload.spinId &&
      payload.spinId === activeSpinId
    );

    if (!isActiveSpinResult) {
      if (!isActiveAdmin) {
        return;
      }
      if (isHydratingState || isSpinning || awaitingContinue) {
        return;
      }

      var finishedAt = Number(payload.finishedAt) || 0;
      if (!finishedAt) {
        return;
      }
      if (Date.now() - finishedAt > SPIN_RESULT_RECOVERY_MAX_AGE_MS) {
        return;
      }
    }

    lastSpinResultId = resultSignature;
    onSpinResult(payload);
  }

  function connectRoom(nextRoomId, nextRoomAccessKey, nextRoomIdDisplay) {
    var previousRoomId = roomId;
    var previousRoomAccessKey = roomAccessKey;
    var previousRoomRef = roomRef;
    var previousWasActiveAdmin = isActiveAdmin;
    var candidateRoomId = typeof nextRoomId === "string" ? nextRoomId : roomId;
    var candidateRoomAccessKey = typeof nextRoomAccessKey === "string" ? nextRoomAccessKey : roomAccessKey;
    var candidateRoomIdDisplay = typeof nextRoomIdDisplay === "string" ? nextRoomIdDisplay : "";
    var token = 0;
    clearRoomIdAutoCommitTimer();
    closeWinnerDecisionDialog("cancel");
    roomId = common.sanitizeRoomId(candidateRoomId);
    roomAccessKey = resolveRoomAccessKey(roomId, candidateRoomAccessKey);
    var preferredRoomIdDisplay = sanitizeRoomIdDisplayForRoom(roomId, candidateRoomIdDisplay);
    var storedRoomIdDisplay = loadStoredRoomIdDisplay(roomId);
    var resolvedRoomIdDisplay = preferredRoomIdDisplay || storedRoomIdDisplay || roomId;
    if (ui.roomIdInput) {
      ui.roomIdInput.value = resolvedRoomIdDisplay;
      if (roomId && resolvedRoomIdDisplay && resolvedRoomIdDisplay !== roomId) {
        saveStoredRoomIdDisplay(roomId, resolvedRoomIdDisplay);
      }
    }
    isRoomIdDirty = false;
    if (roomId && roomAccessKey) {
      saveStoredRoomAccessKey(roomId, roomAccessKey);
    }
    if (previousRoomId !== roomId || previousRoomAccessKey !== roomAccessKey) {
      resetWinnerData(true);
      clearEntriesInput();
    }
    try {
      window.history.replaceState({}, "", common.buildPageUrl(ADMIN_PAGE_PATH, roomId, roomAccessKey));
    } catch (error) {
      // no-op
    }

    clearRoomSubscriptions();
    clearPresenceTimers();
    if (previousRoomRef) {
      try {
        previousRoomRef.child("adminPresence").onDisconnect().cancel();
      } catch (error) {
        // no-op
      }
      try {
        previousRoomRef.child(ACTIVE_ADMIN_NODE_KEY).onDisconnect().cancel();
      } catch (error) {
        // no-op
      }
      try {
        previousRoomRef.child("adminPresence").remove();
      } catch (error) {
        // no-op
      }
      if (previousWasActiveAdmin) {
        try {
          previousRoomRef.child(ACTIVE_ADMIN_NODE_KEY).remove();
        } catch (error) {
          // no-op
        }
      }
    }
    roomRef = null;
    roomHydrationToken += 1;
    clearQueuedEntriesAction();
    clearPendingAdminStatePost();
    setHydratingState(false);
    clearSpinTimeout();
    isSpinning = false;
    activeSpinId = null;
    activeSpinAutoRemove = false;
    clearPendingContinuation();
    lastSpinResultId = "";
    lastKnownDisplayRotation = NaN;
    lastDisplaySeenAt = 0;
    displayReconnectGraceUntilMs = 0;
    lastDisplayClientLabel = "";
    lastAdminStateId = "";
    isActiveAdmin = false;
    activeAdminSessionId = "";
    activeAdminLastSeen = 0;
    adminClaimInFlight = false;
    nextAdminClaimAt = 0;
    latestPostedEntriesStateId = "";
    latestPostedEntriesSignature = "";
    latestDbAckEntriesStateId = "";
    latestDbAckEntriesSignature = "";
    displayAppliedStateId = "";
    displayAppliedEntriesSignature = "";
    displayAppliedEntriesCount = -1;
    displayAudioRuntime = createDefaultDisplayAudioRuntime();
    isAdminStateWriteInFlight = false;
    adminStateWriteSeq = 0;
    adminStateWriteAckSeq = 0;
    lastAdminStateWriteAt = 0;
    lastSpinCommandWriteAt = 0;
    lastContinueCommandWriteAt = 0;
    setDisplayReady(false);
    updateControlAccessState();

    if (!roomId) {
      setStatus(EVENT_ID_REQUIRED_TOAST_MESSAGE, "warn", {
        toast: hasShownInitialGuideToasts
      });
      return false;
    }

    if (!common.isValidRoomAccessKey(roomAccessKey)) {
      setStatus("Kunci akses Event ID belum tersedia.", "error");
      return false;
    }

    roomRef = common.createRoomRef(roomId, roomAccessKey);
    if (!roomRef) {
      setStatus("Layanan sinkronisasi aman belum siap.", "error");
      return false;
    }
    if (preferredRoomIdDisplay) {
      pushRoomIdDisplayToMeta(roomRef, roomId, preferredRoomIdDisplay);
    }
    touchRoomMeta("admin-connect", Date.now());

    token = roomHydrationToken;
    var connectedRoomRef = roomRef;
    var connectedRoomId = roomId;
    if (!preferredRoomIdDisplay) {
      hydrateRoomIdDisplayFromMeta(connectedRoomRef, connectedRoomId, token);
    }
    setHydratingState(true, "Memuat data peserta Event ID: " + roomId + "...");
    attachRoomListener(roomRef.child("displayPresence"), "value", handleDisplayPresenceSnapshot);
    attachRoomListener(roomRef.child(ACTIVE_ADMIN_NODE_KEY), "value", handleActiveAdminSnapshot);

    try {
      roomRef.child("adminPresence").onDisconnect().remove();
    } catch (error) {
      // no-op
    }
    try {
      roomRef.child(ACTIVE_ADMIN_NODE_KEY).onDisconnect().cancel();
    } catch (error) {
      // no-op
    }

    claimActiveAdmin(false);
    monitorActiveAdmin();
    publishAdminPresence();
    presenceTimer = setInterval(publishAdminPresence, 2000);
    presenceMonitorTimer = setInterval(updateDisplayReadyFromPresence, 1200);
    adminMonitorTimer = setInterval(monitorActiveAdmin, ACTIVE_ADMIN_MONITOR_MS);

    setStatus("Memuat data Event ID: " + roomId + "...", "info");
    hydrateStateForRoom(connectedRoomRef, connectedRoomId, token).finally(function () {
      if (token !== roomHydrationToken || connectedRoomRef !== roomRef || connectedRoomId !== roomId) {
        return;
      }
      attachRoomListener(connectedRoomRef.child("adminState"), "value", handleAdminStateRealtimeSnapshot);
      attachRoomListener(connectedRoomRef.child("spinResult"), "value", handleSpinResultSnapshot);
    });
    return true;
  }

  function resolveStatusTone(tone) {
    if (tone === "ok" || tone === "warn" || tone === "error" || tone === "info") {
      return tone;
    }
    return "info";
  }

  function setIndicatorValue(target, value, tone) {
    if (!target) {
      return;
    }
    var text = String(value || "");
    target.textContent = text;
    target.setAttribute("title", text);
    if (typeof target.closest !== "function") {
      return;
    }
    var indicator = target.closest(".status-indicator");
    if (indicator) {
      indicator.dataset.tone = resolveStatusTone(tone);
    }
  }

  function getRoundModeIndicator() {
    if (isSpinning) {
      return { value: "SPINNING", tone: "info", detail: "Sedang spinning" };
    }
    if (awaitingContinue) {
      return { value: "IDLE", tone: "warn", detail: "Menunggu READY" };
    }
    if (isHydratingState) {
      return { value: "SYNC", tone: "info", detail: "Sinkronisasi awal" };
    }
    if (!isEventIdActive()) {
      return { value: "SETUP", tone: "warn", detail: "Event ID belum aktif" };
    }
    if (isReadOnlyLocked()) {
      return { value: "IDLE", tone: "warn", detail: "Read-only" };
    }
    if (roomRef && roomId) {
      return { value: "READY", tone: "ok", detail: "Siap spin" };
    }
    return { value: "SETUP", tone: "warn", detail: "Menunggu setup" };
  }

  function updateInfoPanelIndicators() {
    var authLocked = isAuthLocked();
    var displayTone = "warn";
    var displayStateLabel = "NONE";
    var displayStateDetail = "Belum dibuka";
    var entriesCount = ui.entriesInput ? getCurrentEntriesSnapshot().count : 0;
    var winsCount = Array.isArray(winnerHistory) ? winnerHistory.length : 0;
    var entriesLabel = entriesCount === 0 && winsCount === 0
      ? "NONE"
      : entriesCount + " DATA | " + winsCount + " WIN";
    var entriesTone = entriesCount > 0 ? "ok" : "warn";
    var hasActiveEventId = isEventIdActive();
    var displaySnapshot = getDisplayPresenceSnapshot();
    var displayAgeSeconds = displaySnapshot.hasPresence
      ? Math.max(1, Math.round(displaySnapshot.ageMs / 1000))
      : 0;
    if (!hasActiveEventId) {
      displayTone = "warn";
      displayStateLabel = "NONE";
      displayStateDetail = "Event ID belum aktif";
    } else if (isHydratingState) {
      displayTone = "info";
      displayStateLabel = "DISCONNECTED";
      displayStateDetail = "Mengecek koneksi";
    } else if (displaySnapshot.uiState === "connected") {
      displayTone = "ok";
      displayStateLabel = lastDisplayClientLabel
        ? String(lastDisplayClientLabel).toUpperCase()
        : "CONNECTED";
      displayStateDetail = "Connected";
    } else if (displaySnapshot.uiState === "unstable") {
      displayTone = "info";
      displayStateLabel = "UNSTABLE";
      displayStateDetail = "Heartbeat melambat (" + displayAgeSeconds + " dtk)";
    } else if (displaySnapshot.hasPresence || hasDisplayLinkBeenClicked) {
      displayTone = "warn";
      displayStateLabel = "DISCONNECTED";
      displayStateDetail = displayAgeSeconds > 0
        ? ("Last seen " + displayAgeSeconds + " dtk lalu")
        : "Display belum terdeteksi";
    } else {
      displayTone = "warn";
      displayStateLabel = "NONE";
      displayStateDetail = "Belum dibuka";
    }

    var roundIndicator = getRoundModeIndicator();
    var isRoomConnected = hasConnectedActiveEvent();

    setIndicatorValue(ui.panelIndicatorDisplay, displayStateLabel, displayTone);
    if (ui.panelIndicatorDisplay) {
      ui.panelIndicatorDisplay.setAttribute(
        "title",
        "Display: " + (displayStateDetail || displayStateLabel)
      );
      ui.panelIndicatorDisplay.setAttribute("aria-label", "Display " + displayStateDetail);
    }
    if (ui.roomIdInput) {
      ui.roomIdInput.classList.toggle("is-connected", isRoomConnected);
      if (authLocked) {
        ui.roomIdInput.setAttribute("title", "Isi Event ID.");
      } else if (isRoomConnected) {
        ui.roomIdInput.setAttribute("title", "Event ID aktif.");
      } else {
        ui.roomIdInput.removeAttribute("title");
      }
      var roomInputWrap = null;
      if (typeof ui.roomIdInput.closest === "function") {
        roomInputWrap = ui.roomIdInput.closest(".room-input-wrap");
      }
      var shouldHighlightEventId = Boolean(!authLocked && !isRoomConnected && !isHydratingState);
      if (roomInputWrap) {
        roomInputWrap.classList.toggle("is-priority", shouldHighlightEventId);
      }
      if (typeof ui.roomIdInput.closest === "function") {
        var roomRow = ui.roomIdInput.closest(".room-row");
        if (roomRow) {
          roomRow.classList.toggle("is-connected", isRoomConnected);
          roomRow.classList.toggle("is-priority-attention", shouldHighlightEventId);
        }
      }
    }
    if (ui.roomVerifiedBadge) {
      var typedRoomId = ui.roomIdInput ? common.sanitizeRoomId(ui.roomIdInput.value) : roomId;
      var hasTypedRoomId = Boolean(typedRoomId);
      var isRoomDraft = Boolean(isRoomIdDirty && hasTypedRoomId);
      var hasValidRoomKey = common.isValidRoomAccessKey(roomAccessKey);
      var isRoomKeyConfirmed = Boolean(
        hasTypedRoomId &&
        !isRoomDraft &&
        hasValidRoomKey &&
        typedRoomId === roomId
      );
      var isRoomKeyVerifying = Boolean(isRoomDraft && hasTypedRoomId);
      var shouldShowRoomBadge = Boolean(isRoomKeyConfirmed || isRoomKeyVerifying);

      ui.roomVerifiedBadge.hidden = !shouldShowRoomBadge;
      ui.roomVerifiedBadge.classList.toggle("is-pending", isRoomKeyVerifying && !isRoomKeyConfirmed);
      if (isRoomKeyConfirmed) {
        if (isRoomConnected) {
          ui.roomVerifiedBadge.setAttribute("title", "Event ID + key terverifikasi");
        } else {
          ui.roomVerifiedBadge.setAttribute("title", "Key Event ID valid");
        }
      } else if (isRoomKeyVerifying) {
        ui.roomVerifiedBadge.setAttribute("title", "Memverifikasi Event ID...");
      } else {
        ui.roomVerifiedBadge.removeAttribute("title");
      }
    }
    setIndicatorValue(ui.panelIndicatorRound, roundIndicator.value, roundIndicator.tone);
    if (ui.panelIndicatorRound) {
      ui.panelIndicatorRound.setAttribute("title", "Fase: " + (roundIndicator.detail || roundIndicator.value));
      ui.panelIndicatorRound.setAttribute("aria-label", "Fase " + (roundIndicator.detail || roundIndicator.value));
    }
    setIndicatorValue(ui.panelIndicatorEntries, entriesLabel, entriesTone);
    if (ui.panelIndicatorEntries) {
      ui.panelIndicatorEntries.setAttribute("title", "Peserta aktif: " + entriesLabel);
      ui.panelIndicatorEntries.setAttribute("aria-label", "Peserta aktif " + entriesLabel);
    }
    updateSpinTickAudioRuntimeVisual();
  }

  function dismissToastNode(node) {
    if (!node || node.dataset.leaving === "1") {
      return;
    }
    node.dataset.leaving = "1";
    node.classList.remove("is-visible");
    node.classList.add("is-leaving");
    setTimeout(function () {
      if (node && node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }, 220);
  }

  function appendStatusToastNode(message, tone) {
    var toast = document.createElement("div");
    toast.className = "status-toast";
    toast.dataset.tone = resolveStatusTone(tone);
    toast.setAttribute("role", "status");
    toast.textContent = String(message || "");

    ui.statusToastStack.appendChild(toast);
    while (ui.statusToastStack.children.length > TOAST_MAX_ITEMS) {
      dismissToastNode(ui.statusToastStack.firstElementChild);
    }

    requestAnimationFrame(function () {
      toast.classList.add("is-visible");
    });
    setTimeout(function () {
      dismissToastNode(toast);
    }, TOAST_HIDE_DELAY_MS);
  }

  function canEmitToast(now) {
    if (!toastRateWindowStartedAt || now - toastRateWindowStartedAt > TOAST_RATE_WINDOW_MS) {
      toastRateWindowStartedAt = now;
      toastRateCount = 0;
    }

    if (toastRateCount >= TOAST_RATE_LIMIT) {
      return false;
    }

    toastRateCount += 1;
    return true;
  }

  function showStatusToast(message, tone) {
    if (!ui.statusToastStack) {
      return;
    }

    var text = String(message || "").trim();
    if (!text) {
      return;
    }

    var normalizedTone = resolveStatusTone(tone);
    var signature = normalizedTone + "|" + text;
    var now = Date.now();
    if (signature === lastToastSignature && now - lastToastAt < TOAST_DEDUP_WINDOW_MS) {
      return;
    }

    if (!canEmitToast(now)) {
      if (now - lastToastSuppressionNoticeAt >= TOAST_SUPPRESS_NOTICE_COOLDOWN_MS) {
        var suppressionSignature = "info|" + TOAST_SUPPRESS_MESSAGE;
        if (suppressionSignature !== lastToastSignature || now - lastToastAt >= TOAST_DEDUP_WINDOW_MS) {
          lastToastSuppressionNoticeAt = now;
          lastToastSignature = suppressionSignature;
          lastToastAt = now;
          appendStatusToastNode(TOAST_SUPPRESS_MESSAGE, "info");
        }
      }
      return;
    }

    lastToastSignature = signature;
    lastToastAt = now;
    appendStatusToastNode(text, normalizedTone);
  }

  function shouldShowStatusToast(tone, options) {
    var opts = options && typeof options === "object" ? options : {};
    if (opts.toast === false) {
      return false;
    }
    if (opts.toast === true) {
      return true;
    }
    if (tone === "info") {
      return false;
    }
    if (document.body && document.body.classList.contains("page-preparing")) {
      return false;
    }
    return true;
  }

  function setStatus(message, tone, options) {
    var resolvedTone = resolveStatusTone(tone);
    var text = String(message == null ? "" : message).trim();
    if (!text) {
      text = DEFAULT_STATUS_MESSAGE;
    }

    updateInfoPanelIndicators();

    if (shouldShowStatusToast(resolvedTone, options)) {
      showStatusToast(text, resolvedTone);
    }
  }

  function clearInitialGuideToastTimer() {
    if (!initialGuideToastTimer) {
      return;
    }
    clearTimeout(initialGuideToastTimer);
    initialGuideToastTimer = 0;
  }

  function scheduleInitialGuideToasts() {
    if (hasScheduledInitialGuideToasts) {
      return;
    }
    hasScheduledInitialGuideToasts = true;
    initialGuideToastStartedAt = Date.now();

    function emitWhenReady() {
      if (hasShownInitialGuideToasts) {
        clearInitialGuideToastTimer();
        return;
      }

      var waitingForLoader = Boolean(
        document.body && document.body.classList.contains("page-preparing")
      );
      var elapsedMs = Date.now() - initialGuideToastStartedAt;
      if (waitingForLoader && elapsedMs < INITIAL_TOAST_MAX_WAIT_MS) {
        clearInitialGuideToastTimer();
        initialGuideToastTimer = setTimeout(emitWhenReady, INITIAL_TOAST_RETRY_MS);
        return;
      }

      clearInitialGuideToastTimer();
      hasShownInitialGuideToasts = true;
      setStatus(INITIAL_WELCOME_TOAST_MESSAGE, "ok", { toast: true });

      var typedRoomId = ui.roomIdInput
        ? common.sanitizeRoomId(ui.roomIdInput.value)
        : common.sanitizeRoomId(roomId);
      if (!typedRoomId) {
        setTimeout(function () {
          setStatus(EVENT_ID_REQUIRED_TOAST_MESSAGE, "warn", { toast: true });
        }, 240);
      }
    }

    emitWhenReady();
  }

  function bindHelpTooltips() {
    var shell = document.querySelector(".admin-shell");
    if (!shell || typeof shell.querySelectorAll !== "function") {
      return;
    }

    var helpNodes = shell.querySelectorAll("[data-help]");
    for (var i = 0; i < helpNodes.length; i += 1) {
      var node = helpNodes[i];
      if (!node || typeof node.getAttribute !== "function") {
        continue;
      }
      var helpText = String(node.getAttribute("data-help") || "").trim();
      if (!helpText) {
        continue;
      }
      var existingTitle = String(node.getAttribute("title") || "").trim();
      if (!existingTitle) {
        node.setAttribute("title", helpText);
      }
    }
  }

  function writeEntries(entries) {
    ui.entriesInput.value = entries.join("\n");
    updateEntryCount();
    postAdminState({ debounce: true });
  }

  function clearQueuedEntriesAction() {
    if (entriesActionFrame) {
      cancelAnimationFrame(entriesActionFrame);
      entriesActionFrame = 0;
    }
    if (entriesActionTimer) {
      clearTimeout(entriesActionTimer);
      entriesActionTimer = 0;
    }
    queuedEntriesActions = [];
    if (entriesActionBusy) {
      entriesActionBusy = false;
      updateControlAccessState();
    }
  }

  function executeEntriesAction(actionKey) {
    if (actionKey === "shuffle") {
      if (!ensureControllerAccess("mengacak daftar nama")) {
        return false;
      }

      var shuffleSource = parseEntries(ui.entriesInput.value);
      if (shuffleSource.length < 2) {
        setStatus("Data hanya satu.", "warn");
        return false;
      }
      writeEntries(shuffleEntries(shuffleSource));
      setStatus("Daftar nama berhasil diacak.", "ok", { toast: false });
      return true;
    }

    if (actionKey === "sort") {
      if (!ensureControllerAccess("mengurutkan daftar nama")) {
        return false;
      }

      var sortSource = parseEntries(ui.entriesInput.value);
      if (sortSource.length === 0) {
        setStatus("Data masih kosong.", "warn");
        return false;
      }
      writeEntries(sortEntriesAlphabetical(sortSource));
      setStatus("Daftar nama berhasil diurutkan A-Z.", "ok", { toast: false });
      return true;
    }

    return false;
  }

  function runQueuedEntriesAction() {
    entriesActionFrame = 0;
    if (!queuedEntriesActions.length) {
      if (entriesActionBusy && !entriesActionTimer) {
        entriesActionBusy = false;
        updateControlAccessState();
      }
      return;
    }

    var elapsed = Date.now() - lastEntriesActionAt;
    var waitMs = ENTRIES_ACTION_MIN_INTERVAL_MS - elapsed;
    if (waitMs > 0) {
      if (!entriesActionTimer) {
        entriesActionTimer = setTimeout(function () {
          entriesActionTimer = 0;
          runQueuedEntriesAction();
        }, waitMs);
      }
      return;
    }

    var action = queuedEntriesActions.shift();
    lastEntriesActionAt = Date.now();
    var completed = executeEntriesAction(action);
    if (!completed) {
      queuedEntriesActions = [];
    }

    if (queuedEntriesActions.length && !entriesActionFrame) {
      entriesActionFrame = requestAnimationFrame(runQueuedEntriesAction);
      return;
    }

    if (!entriesActionTimer && !entriesActionFrame && !queuedEntriesActions.length && entriesActionBusy) {
      entriesActionBusy = false;
      updateControlAccessState();
    }
  }

  function queueEntriesAction(actionKey) {
    var normalizedAction = actionKey === "sort" ? "sort" : "shuffle";
    if (normalizedAction === "shuffle") {
      if (queuedEntriesActions.length < 80) {
        queuedEntriesActions.push("shuffle");
      }
    } else if (
      !queuedEntriesActions.length ||
      queuedEntriesActions[queuedEntriesActions.length - 1] !== "sort"
    ) {
      queuedEntriesActions.push("sort");
    }

    if (!entriesActionBusy) {
      entriesActionBusy = true;
      updateControlAccessState();
    }
    if (entriesActionFrame || entriesActionTimer) {
      return;
    }
    entriesActionFrame = requestAnimationFrame(runQueuedEntriesAction);
  }

  function shuffleEntries(entries) {
    var list = entries.slice();
    for (var i = list.length - 1; i > 0; i -= 1) {
      var rnd = typeof common.secureUnitRandom === "function" ? common.secureUnitRandom() : Math.random();
      var j = Math.floor(rnd * (i + 1));
      var temp = list[i];
      list[i] = list[j];
      list[j] = temp;
    }
    return list;
  }

  function sortEntriesAlphabetical(entries) {
    return entries.slice().sort(function (left, right) {
      return left.localeCompare(right, "id", { sensitivity: "base", numeric: true });
    });
  }

  function shuffleEntryList() {
    if (!ensureControllerAccess("mengacak daftar nama")) {
      return;
    }
    if (!ensureSpinUnlocked("mengacak daftar nama")) {
      return;
    }
    queueEntriesAction("shuffle");
  }

  function sortEntryList() {
    if (!ensureControllerAccess("mengurutkan daftar nama")) {
      return;
    }
    if (!ensureSpinUnlocked("mengurutkan daftar nama")) {
      return;
    }
    queueEntriesAction("sort");
  }

  function handleClearEntriesRequest() {
    if (!ensureControllerAccess("menghapus data peserta")) {
      return;
    }
    if (!ensureSpinUnlocked("menghapus data peserta")) {
      return;
    }

    var entries = parseEntries(ui.entriesInput && ui.entriesInput.value);
    if (!entries.length) {
      setStatus("Data masih kosong.", "warn");
      return;
    }

    openClearEntriesConfirmDialog().then(function (accepted) {
      if (!accepted) {
        return;
      }
      if (!ensureControllerAccess("menghapus data peserta")) {
        return;
      }
      if (!ensureSpinUnlocked("menghapus data peserta")) {
        return;
      }

      var latestEntries = parseEntries(ui.entriesInput && ui.entriesInput.value);
      if (!latestEntries.length) {
        setStatus("Data masih kosong.", "warn");
        return;
      }

      clearEntriesInput();
      postAdminState({ debounce: true });
    });
  }

  function updateEntryCount() {
    var entriesSnapshot = getCurrentEntriesSnapshot();
    var count = entriesSnapshot.count;
    var countText = count > MAX_DISPLAY_ENTRIES
      ? "MAX " + count + " DATA"
      : count + " DATA";
    if (ui.entryCountText) {
      ui.entryCountText.textContent = countText;
    } else if (ui.entryCount) {
      ui.entryCount.textContent = countText;
    }
    if (ui.entryCount) {
      ui.entryCount.dataset.hasData = count > 0 ? "1" : "0";
    }
    if (ui.entryCountChecks) {
      ui.entryCountChecks.hidden = count === 0;
    }
    updateEntrySyncIndicator(entriesSnapshot.signature, count);
    var readyMode = awaitingContinue;
    var roomHasId = Boolean(roomId);
    var roomReady = Boolean(roomRef && roomHasId && !isHydratingState);
    var canControlSpin = roomReady && displayReady && isActiveAdmin && isEventIdActive();
    if (ui.spinBtn) {
      ui.spinBtn.textContent = readyMode ? READY_BUTTON_LABEL : SPIN_BUTTON_LABEL;
      ui.spinBtn.classList.toggle("success", readyMode);
      ui.spinBtn.classList.toggle("primary", !readyMode);
      ui.spinBtn.disabled = isSpinning || !canControlSpin || (!readyMode && count === 0);
    }
    updateControlAccessState();
    updateInfoPanelIndicators();
  }

  function scheduleEntryCountUpdate() {
    if (entryCountUpdateFrame) {
      return;
    }
    entryCountUpdateFrame = requestAnimationFrame(function () {
      entryCountUpdateFrame = 0;
      updateEntryCount();
    });
  }

  function setWinner(name, contextValue) {
    var winnerName = String(name || "").trim();
    if (!winnerName) {
      setLastWinnerDisplay("", "");
      return;
    }

    var timestamp = formatWinnerTimestamp(new Date());
    var winnerContext = contextValue ? sanitizeWinnerContext(contextValue) : readBannerContext();
    addWinnerHistory(winnerName, timestamp, winnerContext);
  }

  function clearSpinTimeout() {
    if (!spinTimeoutHandle) {
      return;
    }
    clearTimeout(spinTimeoutHandle);
    spinTimeoutHandle = 0;
  }

  function clearPendingContinuation() {
    awaitingContinue = false;
    pendingWinnerName = "";
    pendingWinnerAutoRemove = false;
  }

  function clearSpinCommandNode() {
    if (!roomRef || !isActiveAdmin) {
      return;
    }
    roomRef.child("spinCommand").remove();
  }

  function failSpinRequest(message) {
    clearSpinTimeout();
    isSpinning = false;
    activeSpinId = null;
    activeSpinAutoRemove = false;
    clearPendingContinuation();
    clearSpinCommandNode();
    updateEntryCount();
    setStatus(message, "error");
    if (common && typeof common.reportClientIndicator === "function") {
      common.reportClientIndicator("AdminSpinRequestFailed", "Permintaan spin gagal.", {
        key: "admin_spin_request_failed",
        severity: "error",
        cooldownMs: 20000,
        tags: ["spin", "realtime_sync"],
        context: {
          roomId: roomId || "-",
          reason: String(message || "").slice(0, 240)
        },
        roomId: roomId || ""
      });
    }
  }

  function clearPendingAdminStatePost() {
    if (adminStatePostTimer) {
      clearTimeout(adminStatePostTimer);
      adminStatePostTimer = 0;
    }
    adminStatePostPending = false;
  }

  function flushAdminStatePost() {
    var payload = buildAdminStatePayload();
    var stateId = typeof payload.stateId === "string" ? payload.stateId : "";
    var entriesSignature = buildEntriesSignature(payload.entries);
    if (payload.stateId) {
      lastAdminStateId = payload.stateId;
    }
    latestPostedEntriesStateId = stateId;
    latestPostedEntriesSignature = entriesSignature;
    saveStateToLocal(roomId, payload);

    if (!roomRef || isHydratingState || !isActiveAdmin) {
      isAdminStateWriteInFlight = false;
      updateEntryCount();
      return Promise.resolve();
    }

    var now = Date.now();
    var elapsedSinceLastAdminStateWrite = now - lastAdminStateWriteAt;
    if (
      Number.isFinite(elapsedSinceLastAdminStateWrite) &&
      elapsedSinceLastAdminStateWrite >= 0 &&
      elapsedSinceLastAdminStateWrite < ADMIN_STATE_MIN_WRITE_INTERVAL_MS
    ) {
      var waitMs = Math.max(0, ADMIN_STATE_MIN_WRITE_INTERVAL_MS - elapsedSinceLastAdminStateWrite);
      postAdminState({
        debounce: true,
        delayMs: waitMs
      });
      isAdminStateWriteInFlight = false;
      updateEntryCount();
      return Promise.resolve();
    }
    lastAdminStateWriteAt = now;

    var adminStateWritePayload = {
      adminState: payload
    };
    applyRoomMetaPatch(adminStateWritePayload, "admin-state", now);

    adminStateWriteSeq += 1;
    var writeSeq = adminStateWriteSeq;
    isAdminStateWriteInFlight = true;
    updateEntryCount();

    return roomRef.update(adminStateWritePayload).then(function () {
      if (writeSeq >= adminStateWriteAckSeq) {
        adminStateWriteAckSeq = writeSeq;
        latestDbAckEntriesStateId = stateId;
        latestDbAckEntriesSignature = entriesSignature;
      }
    }).catch(function () {
      // local backup is already updated
    }).finally(function () {
      if (writeSeq === adminStateWriteSeq) {
        isAdminStateWriteInFlight = false;
      }
      updateEntryCount();
    });
  }

  function postAdminState(options) {
    var opts = options && typeof options === "object" ? options : {};
    var useDebounce = Boolean(opts.debounce);

    if (!useDebounce) {
      clearPendingAdminStatePost();
      return flushAdminStatePost();
    }

    var delayMs = Number(opts.delayMs);
    if (!Number.isFinite(delayMs) || delayMs < 0) {
      delayMs = ADMIN_STATE_DEBOUNCE_MS;
    }

    adminStatePostPending = true;
    if (adminStatePostTimer) {
      clearTimeout(adminStatePostTimer);
      adminStatePostTimer = 0;
    }

    adminStatePostTimer = setTimeout(function () {
      adminStatePostTimer = 0;
      if (!adminStatePostPending) {
        return;
      }
      adminStatePostPending = false;
      flushAdminStatePost();
    }, delayMs);
    return Promise.resolve();
  }

  function copyDisplayLink() {
    hasDisplayLinkBeenClicked = true;
    updateInfoPanelIndicators();

    if (!roomId) {
      setStatus("Silakan isi Event ID, lalu salin tautan display.", "warn");
      return;
    }
    if (isRoomIdDirty) {
      setStatus("Event ID sedang dikonfirmasi otomatis. Coba lagi.", "warn");
      return;
    }

    var link = getDisplayLink();
    if (!link) {
      setStatus("Display link tidak dapat dibuat.", "error");
      return;
    }

    copyTextToClipboard(link).then(function () {
      setStatus("Display link berhasil di-copy. Buka di tab/device lain.", "ok");
    }).catch(function () {
      setStatus("Penyalinan otomatis gagal.", "warn");
      window.prompt("Salin tautan display ini untuk VJ:", link);
    });
  }

  function normalizeClipboardMultilineText(value) {
    return String(value == null ? "" : value).replace(/\r\n?/g, "\n");
  }

  function insertTextIntoEntriesInput(text) {
    if (!ui.entriesInput) {
      return;
    }
    var input = ui.entriesInput;
    var insertText = String(text == null ? "" : text);
    var start = Number(input.selectionStart);
    var end = Number(input.selectionEnd);
    var currentValue = String(input.value || "");
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      start = currentValue.length;
      end = currentValue.length;
    }
    var nextValue = currentValue.slice(0, start) + insertText + currentValue.slice(end);
    input.value = nextValue;
    var caretPos = start + insertText.length;
    if (typeof input.setSelectionRange === "function") {
      input.setSelectionRange(caretPos, caretPos);
    }
  }

  function pasteEntriesFromClipboard() {
    if (!ensureSpinUnlocked("menempel data peserta")) {
      return;
    }
    if (!ensureControllerAccess("menempel data peserta")) {
      return;
    }
    if (!ui.entriesInput) {
      return;
    }
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      setStatus("Browser tidak mendukung tombol paste. Lakukan secara manual.", "warn");
      ui.entriesInput.focus();
      return;
    }

    navigator.clipboard.readText().then(function (rawText) {
      var normalizedText = normalizeClipboardMultilineText(rawText);
      if (!normalizedText.trim()) {
        setStatus("Tidak ada data yang di-copy.", "warn");
        return;
      }
      var pastedCount = parseEntries(normalizedText).length;
      if (!pastedCount) {
        setStatus("Data yang di-copy tidak valid.", "warn");
        return;
      }

      ui.entriesInput.focus();
      insertTextIntoEntriesInput(normalizedText);
      updateEntryCount();
      postAdminState({ debounce: true });
      setStatus("Data peserta berhasil ditempel dari clipboard (" + pastedCount + " item).", "ok", { toast: false });
    }).catch(function () {
      setStatus("Akses clipboard ditolak. Izinkan clipboard atau gunakan Ctrl+V.", "warn");
      ui.entriesInput.focus();
    });
  }

  function removeWinnerOnce(name) {
    var entries = parseEntries(ui.entriesInput.value);
    var index = entries.indexOf(name);
    if (index < 0) {
      return false;
    }
    entries.splice(index, 1);
    ui.entriesInput.value = entries.join("\n");
    updateEntryCount();
    return true;
  }

  function buildSpinPlan(minSpinMs) {
    var durationMs = Math.max(1000, Math.round(Number(minSpinMs) || 5000));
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
    var minDurationSeconds = durationMs / 1000;
    var desiredStopSeconds = minDurationSeconds + common.randomRange(1.15, 3.75);
    var drag = Math.log(omegaMagnitude / threshold) / desiredStopSeconds;
    var plan = {
      direction: direction,
      omegaMagnitude: omegaMagnitude,
      threshold: threshold,
      anticipationDurationMs: anticipationDurationMs,
      anticipationPeakAt: anticipationPeakAt,
      launchDurationMs: launchDurationMs,
      anticipationAngle: anticipationAngle,
      drag: drag
    };

    if (Number.isFinite(lastKnownDisplayRotation)) {
      plan.baseRotation = common.normalizeAngle(lastKnownDisplayRotation);
    }

    return plan;
  }

  function getServerTimestampValue() {
    var firebaseGlobal = window.firebase;
    if (
      firebaseGlobal &&
      firebaseGlobal.database &&
      firebaseGlobal.database.ServerValue &&
      typeof firebaseGlobal.database.ServerValue === "object"
    ) {
      return firebaseGlobal.database.ServerValue.TIMESTAMP;
    }
    return Date.now();
  }

  function requestSpin() {
    if (!ensureControllerAccess("menjalankan putaran")) {
      return;
    }

    if (!roomRef) {
      setStatus("Panel belum terhubung ke Event ID.", "error");
      return;
    }

    var entries = parseEntries(ui.entriesInput.value);
    if (entries.length === 0) {
      setStatus("Data masih kosong.", "warn");
      return;
    }

    if (isSpinning) {
      setStatus("Putaran sedang berlangsung. Mohon tunggu hasilnya.", "warn");
      return;
    }

    if (awaitingContinue) {
      setStatus("Klik READY terlebih dahulu.", "warn");
      return;
    }

    var now = Date.now();
    if (now - lastSpinCommandWriteAt < SPIN_COMMAND_MIN_INTERVAL_MS) {
      setStatus("Permintaan SPIN terlalu cepat. Mohon tunggu sebentar.", "warn", { toast: false });
      return;
    }
    lastSpinCommandWriteAt = now;

    var settings = readSettings();
    var spinId = common.randomId("spin");
    var spinPlan = buildSpinPlan(settings.minSpinMs);

    isSpinning = true;
    activeSpinId = spinId;
    activeSpinAutoRemove = settings.autoRemove;
    updateEntryCount();
    if (!isActiveAdmin) {
      isSpinning = false;
      activeSpinId = null;
      activeSpinAutoRemove = false;
      updateEntryCount();
      setStatus("Kontrol berpindah ke admin lain. SPIN dibatalkan.", "warn");
      return;
    }
    clearSpinTimeout();
    spinTimeoutHandle = setTimeout(function () {
      if (!isSpinning) {
        return;
      }
      failSpinRequest("Tidak ada respons dari display. Periksa halaman display, lalu ulangi SPIN.");
    }, settings.minSpinMs + 60000);

    postAdminState();
    var spinPayload = {
      commandId: common.randomId("cmd"),
      spinId: spinId,
      entries: entries,
      stateId: latestPostedEntriesStateId || latestDbAckEntriesStateId || "",
      entriesSignature: buildEntriesSignature(entries),
      settings: settings,
      spinPlan: spinPlan,
      appearance: readAppearance(),
      bannerContext: readBannerContext(),
      requestedAt: Date.now(),
      requestedAtServer: getServerTimestampValue(),
      startDelayMs: SPIN_COMMAND_START_DELAY_MS,
      roomId: roomId,
      adminSessionId: adminSessionId
    };
    var spinWritePayload = {
      spinResult: null,
      spinCommand: spinPayload
    };
    applyRoomMetaPatch(spinWritePayload, "spin-command", spinPayload.requestedAt);
    roomRef.update(spinWritePayload).then(function () {
      if (!isSpinning || activeSpinId !== spinId) {
        return;
      }
      if (!displayReady) {
        setStatus("Perintah SPIN telah dikirim. Pastikan VJ menampilkan tautan display.", "warn");
        return;
      }
      setStatus("Perintah putaran berhasil dikirim ke display.", "info");
    }).catch(function () {
      if (!isSpinning || activeSpinId !== spinId) {
        return;
      }
      failSpinRequest("Perintah SPIN gagal dikirim. Silakan coba lagi.");
    });
  }

  function onSpinResult(message) {
    if (activeSpinId && message.spinId && message.spinId !== activeSpinId) {
      return;
    }

    clearSpinTimeout();
    isSpinning = false;
    activeSpinId = null;
    clearSpinCommandNode();
    updateEntryCount();

    if (message.error) {
      setStatus("SPIN gagal: " + message.error, "error");
      if (common && typeof common.reportClientIndicator === "function") {
        common.reportClientIndicator("AdminSpinExecutionFailed", "Display melaporkan spin gagal.", {
          key: "admin_spin_execution_failed",
          severity: "error",
          cooldownMs: 20000,
          tags: ["spin", "display_feedback"],
          context: {
            roomId: roomId || "-",
            spinId: String(message.spinId || "").slice(0, 120),
            displayError: String(message.error || "").slice(0, 240)
          },
          roomId: roomId || ""
        });
      }
      activeSpinAutoRemove = false;
      clearPendingContinuation();
      updateEntryCount();
      postAdminState();
      return;
    }

    var winnerName = typeof message.winnerName === "string" ? message.winnerName : "";
    var winnerContext = sanitizeWinnerContext({
      category: message.winnerCategory,
      prize: message.winnerPrize
    });
    if (!winnerContext.category && !winnerContext.prize) {
      winnerContext = readBannerContext();
    }
    setWinner(winnerName, winnerContext);
    awaitingContinue = true;
    pendingWinnerName = winnerName;
    pendingWinnerAutoRemove = activeSpinAutoRemove && Boolean(winnerName);
    setStatus("Klik READY untuk melanjutkan.", "info");
    updateEntryCount();
    postAdminState();

    activeSpinAutoRemove = false;
  }

  function continueRound() {
    if (!ensureControllerAccess("mengirim READY")) {
      return;
    }

    if (!roomRef) {
      setStatus("Panel belum terhubung ke Event ID.", "error");
      return;
    }

    if (isSpinning) {
      setStatus("SPIN sedang berlangsung; Belum READY.", "warn");
      return;
    }

    if (!awaitingContinue) {
      setStatus("Belum ada hasil yang menunggu konfirmasi READY.", "warn");
      return;
    }

    var now = Date.now();
    if (now - lastContinueCommandWriteAt < CONTINUE_COMMAND_MIN_INTERVAL_MS) {
      setStatus("Permintaan READY terlalu cepat. Mohon tunggu sebentar.", "warn", { toast: false });
      return;
    }
    lastContinueCommandWriteAt = now;

    var removed = false;
    var winnerNameForMessage = pendingWinnerName;
    if (pendingWinnerAutoRemove && pendingWinnerName) {
      removed = removeWinnerOnce(pendingWinnerName);
    }

    clearPendingContinuation();
    updateEntryCount();
    postAdminState();
    if (!isActiveAdmin) {
      setStatus("Kontrol berpindah ke tab/device lain. READY dibatalkan.", "warn");
      return;
    }
    var continuePayload = {
      commandId: common.randomId("cmd"),
      continuedAt: Date.now(),
      roomId: roomId,
      adminSessionId: adminSessionId
    };
    var continueWritePayload = {
      continueCommand: continuePayload
    };
    applyRoomMetaPatch(continueWritePayload, "continue-command", continuePayload.continuedAt);
    roomRef.update(continueWritePayload);

    if (removed && winnerNameForMessage) {
      setStatus("Daftar peserta telah diperbarui. SPIN berikutnya siap dimulai.", "ok");
      return;
    }

    setStatus("Display siap menerima SPIN berikutnya.", "ok");
  }

  function triggerSpinOrReady() {
    if (awaitingContinue) {
      continueRound();
      return;
    }
    requestSpin();
  }

  function bootstrapSecureRealtime() {
    setStatus("Silakan isi Event ID untuk memulai sinkronisasi.", "warn", { toast: false });
    updateAdminAuthUi();
    connectRoom(roomId, roomAccessKey);
  }

  function bindRealtimeLifecycle() {
    window.addEventListener("online", function () {
      triggerDisplayReconnectGrace();
    });
    window.addEventListener("focus", function () {
      triggerDisplayReconnectGrace();
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        triggerDisplayReconnectGrace();
      }
    });

    window.addEventListener("beforeunload", function () {
      var activeBeforeUnload = isActiveAdmin;
      clearRoomIdAutoCommitTimer();
      clearQueuedEntriesAction();
      clearPendingAdminStatePost();
      clearSpinTimeout();
      clearRoomSubscriptions();
      clearPresenceTimers();
      if (roomRef) {
        try {
          roomRef.child("adminPresence").onDisconnect().cancel();
        } catch (error) {
          // no-op
        }
        try {
          roomRef.child(ACTIVE_ADMIN_NODE_KEY).onDisconnect().cancel();
        } catch (error) {
          // no-op
        }
        try {
          roomRef.child("adminPresence").remove();
        } catch (error) {
          // no-op
        }
        if (activeBeforeUnload) {
          try {
            roomRef.child(ACTIVE_ADMIN_NODE_KEY).remove();
          } catch (error) {
            // no-op
          }
        }
      }
    });
  }

  function bindUI() {
    var shell = document.querySelector(".admin-shell");
    if (shell) {
      shell.addEventListener("pointerdown", handleDisabledFeatureAttempt, true);
      shell.addEventListener("pointermove", handleDisabledFeatureAttempt, true);
      shell.addEventListener("pointerup", handleDisabledFeatureAttempt, true);
      shell.addEventListener("pointercancel", handleDisabledFeatureAttempt, true);
    }

    if (ui.entriesTabNamesBtn) {
      ui.entriesTabNamesBtn.addEventListener("click", function () {
        setEntriesTab("names");
      });
    }
    if (ui.entriesTabWinnersBtn) {
      ui.entriesTabWinnersBtn.addEventListener("click", function () {
        setEntriesTab("winners");
      });
    }

    ui.generateDisplayLinkBtn.addEventListener("click", copyDisplayLink);
    if (ui.pasteEntriesBtn) {
      ui.pasteEntriesBtn.addEventListener("click", pasteEntriesFromClipboard);
    }
    if (ui.adminRoleBadge) {
      ui.adminRoleBadge.addEventListener("click", handleRoleBadgeTakeOverClick);
    }
    ui.spinBtn.addEventListener("click", triggerSpinOrReady);
    if (ui.shuffleEntriesBtn) {
      ui.shuffleEntriesBtn.addEventListener("click", shuffleEntryList);
    }
    if (ui.sortEntriesBtn) {
      ui.sortEntriesBtn.addEventListener("click", sortEntryList);
    }
    if (ui.clearEntriesBtn) {
      ui.clearEntriesBtn.addEventListener("click", handleClearEntriesRequest);
    }
    if (ui.winnerHistoryList) {
      ui.winnerHistoryList.addEventListener("click", function (event) {
        var target = event.target;
        if (!target || typeof target.closest !== "function") {
          return;
        }

        var removeBtn = target.closest(".winner-history-remove");
        if (!removeBtn) {
          return;
        }

        var targetWinnerId = removeBtn.dataset.winnerId;
        handleWinnerHistoryRemoveRequest(targetWinnerId);
      });
    }
    if (ui.clearWinnerHistoryBtn) {
      ui.clearWinnerHistoryBtn.addEventListener("click", function () {
        handleClearWinnerHistoryRequest();
      });
    }
    if (ui.exportWinnerHistoryBtn) {
      ui.exportWinnerHistoryBtn.addEventListener("click", function () {
        handleExportWinnerHistoryRequest();
      });
    }
    if (ui.winnerDecisionRestoreBtn) {
      ui.winnerDecisionRestoreBtn.addEventListener("click", function () {
        closeWinnerDecisionDialog("restore");
      });
    }
    if (ui.winnerDecisionDeleteBtn) {
      ui.winnerDecisionDeleteBtn.addEventListener("click", function () {
        closeWinnerDecisionDialog("delete");
      });
    }
    if (ui.winnerDecisionCancelBtn) {
      ui.winnerDecisionCancelBtn.addEventListener("click", function () {
        closeWinnerDecisionDialog("cancel");
      });
    }
    if (ui.winnerDecisionDialog) {
      ui.winnerDecisionDialog.addEventListener("click", function (event) {
        if (event.target && event.target.classList && event.target.classList.contains("winner-decision-backdrop")) {
          closeWinnerDecisionDialog("cancel");
        }
      });
    }
    if (ui.takeOverConfirmAcceptBtn) {
      ui.takeOverConfirmAcceptBtn.addEventListener("click", function () {
        closeTakeOverConfirmDialog("accept");
      });
    }
    if (ui.takeOverConfirmCancelBtn) {
      ui.takeOverConfirmCancelBtn.addEventListener("click", function () {
        closeTakeOverConfirmDialog("cancel");
      });
    }
    if (ui.takeOverConfirmDialog) {
      ui.takeOverConfirmDialog.addEventListener("click", function (event) {
        if (event.target && event.target.classList && event.target.classList.contains("winner-decision-backdrop")) {
          closeTakeOverConfirmDialog("cancel");
        }
      });
    }
    if (ui.clearEntriesConfirmAcceptBtn) {
      ui.clearEntriesConfirmAcceptBtn.addEventListener("click", function () {
        closeClearEntriesConfirmDialog("accept");
      });
    }
    if (ui.clearEntriesConfirmCancelBtn) {
      ui.clearEntriesConfirmCancelBtn.addEventListener("click", function () {
        closeClearEntriesConfirmDialog("cancel");
      });
    }
    if (ui.clearEntriesConfirmDialog) {
      ui.clearEntriesConfirmDialog.addEventListener("click", function (event) {
        if (event.target && event.target.classList && event.target.classList.contains("winner-decision-backdrop")) {
          closeClearEntriesConfirmDialog("cancel");
        }
      });
    }
    if (ui.exportChoiceWhatsappBtn) {
      ui.exportChoiceWhatsappBtn.addEventListener("click", function () {
        closeExportChoiceDialog("wa");
      });
    }
    if (ui.exportChoiceTxtBtn) {
      ui.exportChoiceTxtBtn.addEventListener("click", function () {
        closeExportChoiceDialog("txt");
      });
    }
    if (ui.exportChoiceCancelBtn) {
      ui.exportChoiceCancelBtn.addEventListener("click", function () {
        closeExportChoiceDialog("cancel");
      });
    }
    if (ui.exportChoiceDialog) {
      ui.exportChoiceDialog.addEventListener("click", function (event) {
        if (event.target && event.target.classList && event.target.classList.contains("winner-decision-backdrop")) {
          closeExportChoiceDialog("cancel");
        }
      });
    }
    if (ui.feedbackTriggerBtn) {
      ui.feedbackTriggerBtn.addEventListener("click", function () {
        openFeedbackDialog();
      });
    }
    if (ui.feedbackCancelBtn) {
      ui.feedbackCancelBtn.addEventListener("click", function () {
        closeFeedbackDialog();
      });
    }
    if (ui.feedbackDialog) {
      ui.feedbackDialog.addEventListener("click", function (event) {
        if (
          feedbackSubmitInFlight ||
          !event.target ||
          !event.target.classList ||
          !event.target.classList.contains("winner-decision-backdrop")
        ) {
          return;
        }
        closeFeedbackDialog();
      });
    }
    if (ui.feedbackMessageInput) {
      ui.feedbackMessageInput.addEventListener("input", function () {
        updateFeedbackMessageCounter();
      });
    }
    if (ui.feedbackForm) {
      ui.feedbackForm.addEventListener("submit", submitFeedbackForm);
    }

    ui.entriesInput.addEventListener("input", function () {
      scheduleEntryCountUpdate();
      postAdminState({ debounce: true });
    });

    if (ui.roomIdInput) {
      ui.roomIdInput.addEventListener("input", function () {
        isRoomIdDirty = true;
        updateEntryCount();
        scheduleRoomIdAutoCommit(EVENT_ID_AUTO_COMMIT_DELAY_MS);
      });
      ui.roomIdInput.addEventListener("blur", function () {
        ui.roomIdInput.value = sanitizeRoomIdDisplayValue(ui.roomIdInput.value);
        commitRoomIdFromInput();
      });
    }

    ui.minSpinSeconds.addEventListener("change", function () {
      readSettings();
      postAdminState();
    });
    ui.minSpinSeconds.addEventListener("input", function () {
      updateSpinDurationLabel(ui.minSpinSeconds.value);
    });
    if (ui.winnerCategoryInput) {
      ui.winnerCategoryInput.addEventListener("input", function () {
        postAdminState({ debounce: true });
      });
    }
    if (ui.winnerPrizeInput) {
      ui.winnerPrizeInput.addEventListener("input", function () {
        postAdminState({ debounce: true });
      });
    }

    ui.autoRemoveWinner.addEventListener("change", postAdminState);
    if (ui.slicePalette) {
      ui.slicePalette.addEventListener("change", function () {
        var nextAppearance = readAppearance();
        renderPalettePreview(nextAppearance);
        postAdminState();
      });
    }

    if (ui.customColorCountRadios && ui.customColorCountRadios.length) {
      for (var i = 0; i < ui.customColorCountRadios.length; i += 1) {
        ui.customColorCountRadios[i].addEventListener("change", function () {
          var nextAppearance = readAppearance();
          renderPalettePreview(nextAppearance);
          postAdminState();
        });
      }
    }

    if (ui.customColor1) {
      ui.customColor1.addEventListener("input", function () {
        var nextAppearance = readAppearance();
        renderPalettePreview(nextAppearance);
        postAdminState({ debounce: true });
      });
    }

    if (ui.customColor2) {
      ui.customColor2.addEventListener("input", function () {
        var nextAppearance = readAppearance();
        renderPalettePreview(nextAppearance);
        postAdminState({ debounce: true });
      });
    }

    if (ui.customColor3) {
      ui.customColor3.addEventListener("input", function () {
        var nextAppearance = readAppearance();
        renderPalettePreview(nextAppearance);
        postAdminState({ debounce: true });
      });
    }

    if (ui.customColor4) {
      ui.customColor4.addEventListener("input", function () {
        var nextAppearance = readAppearance();
        renderPalettePreview(nextAppearance);
        postAdminState({ debounce: true });
      });
    }

    if (ui.sliceTextColorSwitch) {
      ui.sliceTextColorSwitch.addEventListener("change", postAdminState);
    }
    if (ui.winnerZoomEnabled) {
      ui.winnerZoomEnabled.addEventListener("change", postAdminState);
    }
    if (ui.spinTickAudioEnabled) {
      ui.spinTickAudioEnabled.addEventListener("change", function () {
        updateSpinTickAudioRuntimeVisual();
        postAdminState();
      });
    }

    window.addEventListener("keydown", function (event) {
      if (
        event.key === "Escape" &&
        ui.feedbackDialog &&
        !ui.feedbackDialog.hidden &&
        !feedbackSubmitInFlight
      ) {
        closeFeedbackDialog();
        return;
      }
      if (event.key === "Escape" && ui.exportChoiceDialog && !ui.exportChoiceDialog.hidden) {
        closeExportChoiceDialog("cancel");
        return;
      }
      if (event.key === "Escape" && ui.clearEntriesConfirmDialog && !ui.clearEntriesConfirmDialog.hidden) {
        closeClearEntriesConfirmDialog("cancel");
        return;
      }
      if (event.key === "Escape" && ui.takeOverConfirmDialog && !ui.takeOverConfirmDialog.hidden) {
        closeTakeOverConfirmDialog("cancel");
        return;
      }
      if (event.key === "Escape" && ui.winnerDecisionDialog && !ui.winnerDecisionDialog.hidden) {
        closeWinnerDecisionDialog("cancel");
        return;
      }
      if (event.ctrlKey && event.key === "Enter") {
        triggerSpinOrReady();
      }
    });
  }

  function init() {
    if (redirectToCanonicalAdminOriginIfNeeded()) {
      return;
    }
    runInitialPageLoader();
    scheduleInitialGuideToasts();
    if (ui.roomIdInput) {
      ui.roomIdInput.value = resolveRoomIdDisplayValue(roomId, "");
    }
    ui.minSpinSeconds.value = String(sanitizeSpinSeconds(ui.minSpinSeconds.value));
    updateSpinDurationLabel(ui.minSpinSeconds.value);
    initializeAppearanceControls();
    renderPalettePreview(readAppearance());
    setEntriesTab("names");
    resetWinnerData(true);
    setHydratingState(false);
    bindUI();
    bindHelpTooltips();
    updateFeedbackMessageCounter();
    setFeedbackSubmitting(false);
    bindRealtimeLifecycle();
    updateAdminAuthUi();
    bootstrapSecureRealtime();
  }

  init();
})();




