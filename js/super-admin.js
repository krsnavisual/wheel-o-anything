(function () {
  "use strict";

  var PIN_DIGITS = 4;
  var AUTO_GOOGLE_POPUP_DELAY_MS = 300;
  var GOOGLE_REDIRECT_ATTEMPT_KEY = "wheel_super_admin_google_redirect_attempt_ms";
  var GOOGLE_REDIRECT_ATTEMPT_TTL_MS = 2 * 60 * 1000;
  var DEFAULT_FUNCTIONS_REGION = "asia-southeast2";
  var MONITOR_FUNCTION_NAME = "getSuperAdminErrorMonitor";
  var UPDATE_STATUS_FUNCTION_NAME = "updateSuperAdminErrorGroupStatus";
  var CREATE_SESSION_FUNCTION_NAME = "createSuperAdminSession";
  var REVOKE_SESSION_FUNCTION_NAME = "revokeSuperAdminSession";
  var DEFAULT_GROUP_LIMIT = 30;
  var DEFAULT_REPORT_LIMIT = 50;

  var state = {
    sessionToken: "",
    selectedFingerprint: "",
    isLoading: false,
    isVerifyingPin: false,
    data: null,
    firebaseAuth: null,
    firebaseUser: null,
    suppressAutoGoogleSignIn: false,
    autoGooglePopupInProgress: false,
    authBootstrapDone: false,
    hasAttemptedAutoGoogleSignIn: false,
    autoGooglePopupTimerId: 0,
    googlePopupRetryArmed: false,
    googlePopupRetryHandler: null,
    currentStage: "login"
  };

  var elements = {};
  var numberFormatter = new Intl.NumberFormat("id-ID");
  var dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "short",
    timeStyle: "short"
  });
  var hourFormatter = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit"
  });

  function byId(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toNumber(value) {
    var numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : 0;
  }

  function formatNumber(value) {
    return numberFormatter.format(Math.round(toNumber(value)));
  }

  function formatDateTime(value) {
    var numericValue = toNumber(value);
    if (!numericValue && typeof value === "string") {
      numericValue = Date.parse(value);
    }
    if (!numericValue) {
      return "-";
    }
    try {
      return dateTimeFormatter.format(new Date(numericValue));
    } catch (error) {
      return "-";
    }
  }

  function formatHour(value) {
    var numericValue = toNumber(value);
    if (!numericValue && typeof value === "string") {
      numericValue = Date.parse(value);
    }
    if (!numericValue) {
      return "--:--";
    }
    try {
      return hourFormatter.format(new Date(numericValue));
    } catch (error) {
      return "--:--";
    }
  }

  function shortFingerprint(value) {
    var text = String(value == null ? "" : value);
    if (text.length <= 18) {
      return text || "-";
    }
    return text.slice(0, 8) + "..." + text.slice(-6);
  }

  function normalizeStatus(value) {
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

  function setStatus(message, tone) {
    var text = String(message == null ? "" : message).trim();
    var normalizedTone = String(tone == null ? "" : tone).trim().toLowerCase();
    var statusElements = [elements.statusBanner, elements.loginStatus];
    for (var index = 0; index < statusElements.length; index += 1) {
      var statusElement = statusElements[index];
      if (!statusElement) {
        continue;
      }
      statusElement.className = statusElement.id === "loginStatus" ? "login-status" : "";
      statusElement.classList.add(normalizedTone || "warn");
      statusElement.textContent = text || "-";
    }
  }

  function setStage(stage) {
    var normalizedStage = stage === "dashboard" ? "dashboard" : "login";
    state.currentStage = normalizedStage;
    var isDashboard = normalizedStage === "dashboard";
    if (elements.loginStage) {
      elements.loginStage.hidden = isDashboard;
    }
    if (elements.dashboardStage) {
      elements.dashboardStage.hidden = !isDashboard;
    }
    if (document && document.body) {
      document.body.classList.toggle("dashboard-mode", isDashboard);
    }
  }

  function isPinValid(pin) {
    return /^[0-9]{4}$/.test(String(pin == null ? "" : pin).trim());
  }

  function cancelAutoGooglePopupSchedule() {
    if (state.autoGooglePopupTimerId) {
      clearTimeout(state.autoGooglePopupTimerId);
      state.autoGooglePopupTimerId = 0;
    }
  }

  function disarmGooglePopupRetry() {
    if (!state.googlePopupRetryArmed || !state.googlePopupRetryHandler) {
      state.googlePopupRetryArmed = false;
      state.googlePopupRetryHandler = null;
      return;
    }
    window.removeEventListener("pointerdown", state.googlePopupRetryHandler, true);
    window.removeEventListener("keydown", state.googlePopupRetryHandler, true);
    state.googlePopupRetryArmed = false;
    state.googlePopupRetryHandler = null;
  }

  function armGooglePopupRetry() {
    if (state.googlePopupRetryArmed) {
      return;
    }
    state.googlePopupRetryArmed = true;
    state.googlePopupRetryHandler = function () {
      disarmGooglePopupRetry();
      attemptAutoGoogleSignIn();
    };
    window.addEventListener("pointerdown", state.googlePopupRetryHandler, true);
    window.addEventListener("keydown", state.googlePopupRetryHandler, true);
  }

  function readRedirectAttemptMs() {
    var rawValue = String(sessionStorage.getItem(GOOGLE_REDIRECT_ATTEMPT_KEY) || "").trim();
    var parsedValue = Number(rawValue);
    if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
      return 0;
    }
    return parsedValue;
  }

  function markRedirectAttemptNow() {
    sessionStorage.setItem(GOOGLE_REDIRECT_ATTEMPT_KEY, String(Date.now()));
  }

  function clearRedirectAttempt() {
    sessionStorage.removeItem(GOOGLE_REDIRECT_ATTEMPT_KEY);
  }

  function hasFreshRedirectAttempt() {
    var timestampMs = readRedirectAttemptMs();
    if (!timestampMs) {
      return false;
    }
    if (Date.now() - timestampMs > GOOGLE_REDIRECT_ATTEMPT_TTL_MS) {
      clearRedirectAttempt();
      return false;
    }
    return true;
  }

  function shouldUseRedirectAuth() {
    var userAgent = String(navigator.userAgent || "").toLowerCase();
    var isMobileUserAgent =
      /android|iphone|ipad|ipod|mobile|opera mini|iemobile|blackberry|windows phone/.test(userAgent);
    var hasCoarsePointer = false;
    if (window.matchMedia) {
      try {
        hasCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
      } catch (error) {
        hasCoarsePointer = false;
      }
    }
    var shortestViewportSide = Math.min(
      Number(window.innerWidth || 0),
      Number(window.innerHeight || 0)
    );
    var isNarrowViewport = shortestViewportSide > 0 && shortestViewportSide <= 900;
    return isMobileUserAgent || (hasCoarsePointer && isNarrowViewport);
  }

  function sanitizeDigits(value) {
    return String(value == null ? "" : value).replace(/[^0-9]/g, "");
  }

  function getPinInputs() {
    return [
      elements.pinDigit1,
      elements.pinDigit2,
      elements.pinDigit3,
      elements.pinDigit4
    ];
  }

  function setPinPanelVisible(visible) {
    elements.pinField.hidden = !Boolean(visible);
  }

  function setPinInputsDisabled(disabled) {
    var isDisabled = Boolean(disabled);
    var inputs = getPinInputs();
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

  function updatePinPanelState() {
    var showPanel = (
      state.currentStage === "login" &&
      Boolean(state.firebaseUser) &&
      !state.sessionToken
    );
    setPinPanelVisible(showPanel);
    setPinInputsDisabled(state.isLoading || !showPanel);
  }

  function updateAuthIdentity() {
    var userEmail =
      state.firebaseUser && typeof state.firebaseUser.email === "string"
        ? String(state.firebaseUser.email).trim()
        : "";
    var sessionText = state.sessionToken ? "Session aktif" : "Session belum aktif";
    if (!userEmail) {
      elements.authIdentityInput.value = "Belum login Google";
      if (elements.dashboardIdentity) {
        elements.dashboardIdentity.textContent = "Belum login Google";
      }
      return;
    }
    elements.authIdentityInput.value = userEmail + " | " + sessionText;
    if (elements.dashboardIdentity) {
      elements.dashboardIdentity.textContent = userEmail + " | " + sessionText;
    }
  }

  function setLoading(loading) {
    state.isLoading = Boolean(loading);
    var disabled = state.isLoading;
    elements.refreshBtn.disabled = disabled;
    elements.logoutBtn.disabled = disabled;
    elements.applyFilterBtn.disabled = disabled;
    elements.updateStatusBtn.disabled = disabled || !state.selectedFingerprint || !state.sessionToken;
    updatePinPanelState();
  }

  function getFirebaseConfig() {
    if (!window.WheelFirebaseConfig || typeof window.WheelFirebaseConfig !== "object") {
      return null;
    }
    return window.WheelFirebaseConfig;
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
    return (
      "https://" +
      getFunctionsRegion() +
      "-" +
      projectId +
      ".cloudfunctions.net/" +
      functionName
    );
  }

  function getMonitorEndpoint() {
    return getFunctionUrl(MONITOR_FUNCTION_NAME, "superAdminMonitorUrl");
  }

  function getStatusUpdateEndpoint() {
    return getFunctionUrl(UPDATE_STATUS_FUNCTION_NAME, "superAdminUpdateStatusUrl");
  }

  function getCreateSessionEndpoint() {
    return getFunctionUrl(CREATE_SESSION_FUNCTION_NAME, "superAdminCreateSessionUrl");
  }

  function getRevokeSessionEndpoint() {
    return getFunctionUrl(REVOKE_SESSION_FUNCTION_NAME, "superAdminRevokeSessionUrl");
  }

  function persistSessionToken(token) {
    var text = String(token == null ? "" : token).trim();
    state.sessionToken = text;
    setStage(state.sessionToken ? "dashboard" : "login");
    updateAuthIdentity();
    updatePinPanelState();
  }

  function getHeaders(includeJsonContentType) {
    var headers = {};
    if (state.sessionToken) {
      headers["X-Super-Admin-Session"] = state.sessionToken;
    }
    if (includeJsonContentType) {
      headers["Content-Type"] = "application/json";
    }
    return headers;
  }

  function readFilters() {
    return {
      hours: Math.max(1, Number(elements.hoursSelect.value || 24)),
      status: String(elements.statusSelect.value || "").trim().toLowerCase(),
      severity: String(elements.severitySelect.value || "").trim().toLowerCase(),
      source: String(elements.sourceSelect.value || "").trim().toLowerCase(),
      search: String(elements.searchInput.value || "").trim()
    };
  }

  function buildMonitorUrl() {
    var endpoint = getMonitorEndpoint();
    var filters = readFilters();
    var params = new URLSearchParams();
    params.set("hours", String(filters.hours));
    params.set("limit", String(DEFAULT_GROUP_LIMIT));
    params.set("reportLimit", String(DEFAULT_REPORT_LIMIT));
    if (filters.status) {
      params.set("status", filters.status);
    }
    if (filters.severity) {
      params.set("severity", filters.severity);
    }
    if (filters.source) {
      params.set("source", filters.source);
    }
    if (filters.search) {
      params.set("search", filters.search);
    }
    if (state.selectedFingerprint) {
      params.set("fingerprint", state.selectedFingerprint);
    }
    return endpoint + "?" + params.toString();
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

  function buildStatusBadge(statusValue) {
    var status = normalizeStatus(statusValue);
    return '<span class="badge ' + status + '">' + escapeHtml(status) + "</span>";
  }

  function renderKpi(data) {
    var overview = data && data.overview ? data.overview : {};
    var summary = overview.summary || {};
    var groups = data && data.groups && Array.isArray(data.groups.items) ? data.groups.items : [];
    var hourly = Array.isArray(overview.hourly) ? overview.hourly : [];
    var windowReports = 0;
    for (var index = 0; index < hourly.length; index += 1) {
      windowReports += toNumber(hourly[index].totalReports);
    }
    var openGroups = groups.filter(function (group) {
      var status = normalizeStatus(group && group.status);
      return status === "new" || status === "investigating";
    }).length;

    elements.kpiTotalReports.textContent = formatNumber(summary.totalReports);
    elements.kpiFingerprints.textContent = formatNumber(summary.totalFingerprints);
    elements.kpiWindowReports.textContent = formatNumber(windowReports);
    elements.kpiWindowText.textContent = formatNumber(windowReports) + " report pada periode aktif";
    elements.kpiOpenGroups.textContent = formatNumber(openGroups);
  }

  function renderHourlyChart(data) {
    var overview = data && data.overview ? data.overview : {};
    var hourly = Array.isArray(overview.hourly) ? overview.hourly : [];
    elements.hourlyChart.innerHTML = "";
    if (!hourly.length) {
      elements.hourlyChart.innerHTML = '<div class="empty">Belum ada data trend.</div>';
      elements.chartMeta.textContent = "-";
      return;
    }
    var maxValue = 1;
    var totalReports = 0;
    for (var index = 0; index < hourly.length; index += 1) {
      var reportCount = toNumber(hourly[index].totalReports);
      totalReports += reportCount;
      if (reportCount > maxValue) {
        maxValue = reportCount;
      }
    }
    var fragment = document.createDocumentFragment();
    for (var barIndex = 0; barIndex < hourly.length; barIndex += 1) {
      var point = hourly[barIndex];
      var value = toNumber(point.totalReports);
      var percentage = value > 0 ? Math.max(4, Math.round((value / maxValue) * 100)) : 0;
      var bar = document.createElement("div");
      bar.className = "bar-item";
      bar.dataset.value = String(value);
      bar.style.height = percentage + "%";
      bar.title = formatHour(point.periodStartAtMs || point.periodStartAt) +
        " - " + formatNumber(value) + " report";
      fragment.appendChild(bar);
    }
    elements.hourlyChart.appendChild(fragment);
    elements.chartMeta.textContent =
      formatNumber(totalReports) + " report | puncak " + formatNumber(maxValue) + " / jam";
  }

  function renderGroupsTable(data) {
    var groups = data && data.groups && Array.isArray(data.groups.items) ? data.groups.items : [];
    elements.groupCountMeta.textContent = formatNumber(groups.length) + " group";
    if (!groups.length) {
      elements.groupsTableBody.innerHTML =
        '<tr><td colspan="6" class="empty">Tidak ada group untuk filter ini.</td></tr>';
      return;
    }

    var rowsHtml = groups
      .map(function (group) {
        var fingerprint = escapeHtml(group.fingerprint || "");
        var selectedClass =
          state.selectedFingerprint && state.selectedFingerprint === group.fingerprint
            ? " selected"
            : "";
        var title = escapeHtml(group.title || group.sampleMessage || "(tanpa judul)");
        var lastSeen = escapeHtml(formatDateTime(group.lastSeenAtMs || group.lastSeenAt));
        var totalReports = escapeHtml(formatNumber(group.totalReports));
        var severity = escapeHtml(group.lastSeverity || "-");
        var source = escapeHtml(group.lastSource || "-");
        return (
          '<tr class="group-row' + selectedClass + '" data-fingerprint="' + fingerprint + '">' +
            "<td>" + lastSeen + "</td>" +
            "<td>" + title + '<br><span class="mono">' + escapeHtml(shortFingerprint(group.fingerprint)) + "</span></td>" +
            "<td>" + buildStatusBadge(group.status) + "</td>" +
            "<td>" + totalReports + "</td>" +
            "<td>" + severity + "</td>" +
            "<td>" + source + "</td>" +
          "</tr>"
        );
      })
      .join("");
    elements.groupsTableBody.innerHTML = rowsHtml;
  }

  function renderSelectedGroup(data) {
    var selected = data && data.selected ? data.selected : {};
    var group = selected.group || null;
    var reports = Array.isArray(selected.reports) ? selected.reports : [];
    if (!group) {
      elements.selectedFingerprint.textContent = "-";
      elements.groupDetailContent.className = "empty";
      elements.groupDetailContent.textContent = "Pilih salah satu group untuk melihat detail report.";
      elements.statusUpdateForm.hidden = true;
      elements.reportList.innerHTML = '<div class="empty">Belum ada report untuk group ini.</div>';
      elements.updateStatusBtn.disabled = true;
      return;
    }

    elements.selectedFingerprint.textContent = group.fingerprint || "-";
    elements.groupStatusSelect.value = normalizeStatus(group.status);
    elements.groupStatusNote.value = "";
    elements.statusUpdateForm.hidden = false;
    elements.updateStatusBtn.disabled = state.isLoading || !state.sessionToken;

    var detailHtml = [
      '<div class="kv">',
      "<div><strong>Fingerprint</strong><span class=\"mono\">" + escapeHtml(group.fingerprint) + "</span></div>",
      "<div><strong>Status</strong>" + buildStatusBadge(group.status) + "</div>",
      "<div><strong>Total Reports</strong>" + escapeHtml(formatNumber(group.totalReports)) + "</div>",
      "<div><strong>Last Seen</strong>" + escapeHtml(formatDateTime(group.lastSeenAtMs || group.lastSeenAt)) + "</div>",
      "<div><strong>Last Severity</strong>" + escapeHtml(group.lastSeverity || "-") + "</div>",
      "<div><strong>Last Source</strong>" + escapeHtml(group.lastSource || "-") + "</div>",
      "</div>",
      '<p class="report-message">' + escapeHtml(group.title || "(tanpa judul)") + "</p>"
    ];
    if (group.sampleMessage) {
      detailHtml.push('<p class="report-meta">' + escapeHtml(group.sampleMessage) + "</p>");
    }
    elements.groupDetailContent.className = "";
    elements.groupDetailContent.innerHTML = detailHtml.join("");

    if (!reports.length) {
      elements.reportList.innerHTML = '<div class="empty">Belum ada report detail untuk group ini.</div>';
      return;
    }

    var reportHtml = reports
      .map(function (report) {
        var message = report.message || report.errorName || "(tanpa pesan)";
        var stackText = report.stack || "(stack trace kosong)";
        var whenText = formatDateTime(report.occurredAtMs || report.occurredAt);
        var routeText = report.route || report.page || "-";
        return (
          '<article class="report-item">' +
            '<div class="report-head">' +
              '<p class="report-message">' + escapeHtml(message) + "</p>" +
              "<div>" + buildStatusBadge(report.status) + "</div>" +
            "</div>" +
            '<p class="report-meta">' +
              "<span>" + escapeHtml(whenText) + "</span>" +
              "<span>severity: " + escapeHtml(report.severity || "-") + "</span>" +
              "<span>source: " + escapeHtml(report.source || "-") + "</span>" +
            "</p>" +
            '<p class="report-meta"><span>route: ' + escapeHtml(routeText) + "</span></p>" +
            '<pre class="stack">' + escapeHtml(stackText) + "</pre>" +
          "</article>"
        );
      })
      .join("");
    elements.reportList.innerHTML = reportHtml;
  }

  function renderAll() {
    var data = state.data || {};
    renderKpi(data);
    renderHourlyChart(data);
    renderGroupsTable(data);
    renderSelectedGroup(data);
  }

  function scheduleAutoGoogleSignIn() {
    if (
      !state.authBootstrapDone ||
      state.suppressAutoGoogleSignIn ||
      state.firebaseUser ||
      state.autoGooglePopupInProgress
    ) {
      return;
    }
    cancelAutoGooglePopupSchedule();
    state.autoGooglePopupTimerId = setTimeout(function () {
      state.autoGooglePopupTimerId = 0;
      if (!state.firebaseUser && !state.suppressAutoGoogleSignIn) {
        attemptAutoGoogleSignIn();
      }
    }, AUTO_GOOGLE_POPUP_DELAY_MS);
  }

  function handleGoogleAuthStateChange(user) {
    state.firebaseUser = user || null;
    updateAuthIdentity();
    updatePinPanelState();
    var useRedirectAuth = shouldUseRedirectAuth();
    if (state.firebaseUser) {
      state.suppressAutoGoogleSignIn = false;
      state.autoGooglePopupInProgress = false;
      state.hasAttemptedAutoGoogleSignIn = true;
      clearRedirectAttempt();
      disarmGooglePopupRetry();
      cancelAutoGooglePopupSchedule();
      if (!state.sessionToken) {
        clearPinInputs(true);
        setStatus("Akun Google terdeteksi. Masukkan PIN 4 digit.", "warn");
      }
      return;
    }

    persistSessionToken("");
    state.selectedFingerprint = "";
    state.data = null;
    renderAll();
    if (state.suppressAutoGoogleSignIn) {
      disarmGooglePopupRetry();
      cancelAutoGooglePopupSchedule();
      setStatus("Anda sudah logout dari Google.", "warn");
      return;
    }
    if (!state.authBootstrapDone) {
      setStatus("Memeriksa akun Google...", "warn");
      return;
    }
    if (!state.hasAttemptedAutoGoogleSignIn) {
      state.hasAttemptedAutoGoogleSignIn = true;
      if (useRedirectAuth) {
        setStatus("Mengalihkan ke login Google...", "warn");
      } else {
        setStatus("Membuka popup login Google...", "warn");
      }
      scheduleAutoGoogleSignIn();
      return;
    }
    if (useRedirectAuth && hasFreshRedirectAttempt()) {
      setStatus("Menyelesaikan login Google...", "warn");
      return;
    }
    if (state.googlePopupRetryArmed) {
      if (useRedirectAuth) {
        setStatus("Ketuk area halaman untuk membuka login Google.", "warn");
      } else {
        setStatus("Klik area halaman untuk membuka popup login Google.", "warn");
      }
      return;
    }
    setStatus("Belum login Google.", "warn");
  }

  async function attemptAutoGoogleSignIn() {
    if (!state.firebaseAuth || state.firebaseUser || state.suppressAutoGoogleSignIn) {
      return;
    }
    if (state.autoGooglePopupInProgress) {
      return;
    }
    var useRedirectAuth = shouldUseRedirectAuth();
    if (useRedirectAuth && hasFreshRedirectAttempt()) {
      setStatus("Menyelesaikan login Google...", "warn");
      return;
    }
    state.autoGooglePopupInProgress = true;
    try {
      var provider = new window.firebase.auth.GoogleAuthProvider();
      if (useRedirectAuth) {
        markRedirectAttemptNow();
        setStatus("Mengalihkan ke login Google...", "warn");
        await state.firebaseAuth.signInWithRedirect(provider);
      } else {
        setStatus("Membuka popup login Google...", "warn");
        await state.firebaseAuth.signInWithPopup(provider);
      }
      disarmGooglePopupRetry();
    } catch (error) {
      var code = String(error && error.code ? error.code : "").toLowerCase();
      if (
        code === "auth/popup-blocked" ||
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        armGooglePopupRetry();
        if (useRedirectAuth) {
          setStatus("Login Google belum selesai. Ketuk area halaman untuk coba lagi.", "warn");
        } else if (code === "auth/popup-blocked") {
          setStatus("Popup login diblokir browser. Klik area halaman untuk membuka popup Google.", "warn");
        } else if (code === "auth/popup-closed-by-user") {
          setStatus("Popup login ditutup. Klik area halaman untuk coba lagi.", "warn");
        } else {
          setStatus("Permintaan login dibatalkan. Klik area halaman untuk coba lagi.", "warn");
        }
      } else if (code === "auth/unauthorized-domain") {
        clearRedirectAttempt();
        setStatus(
          "Domain belum terdaftar di Google Auth. Tambahkan domain ini di Firebase Authentication > Authorized domains.",
          "error"
        );
      } else {
        clearRedirectAttempt();
        setStatus(error && error.message ? error.message : "Gagal login Google.", "error");
      }
    } finally {
      state.autoGooglePopupInProgress = false;
    }
  }

  function initializeFirebaseAuth() {
    var config = getFirebaseConfig();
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
    state.authBootstrapDone = false;
    cancelAutoGooglePopupSchedule();
    disarmGooglePopupRetry();
    state.hasAttemptedAutoGoogleSignIn = false;

    state.firebaseAuth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL)
      .catch(function (error) {
        // Tetap lanjut walau persistence gagal, agar auth flow tidak berhenti.
        console.warn("setPersistence LOCAL gagal:", error && error.message ? error.message : error);
      });

    state.firebaseAuth.onAuthStateChanged(function (user) {
      if (!state.authBootstrapDone) {
        state.authBootstrapDone = true;
      }
      handleGoogleAuthStateChange(user);
    });

    state.firebaseAuth.getRedirectResult()
      .then(function (result) {
        var hasRedirectUser = Boolean(result && result.user);
        if (hasRedirectUser) {
          clearRedirectAttempt();
          return;
        }
        if (hasFreshRedirectAttempt() && !state.firebaseAuth.currentUser) {
          clearRedirectAttempt();
          armGooglePopupRetry();
          setStatus("Login Google dibatalkan. Ketuk area halaman untuk coba lagi.", "warn");
        }
      })
      .catch(function (error) {
        clearRedirectAttempt();
        setStatus(error && error.message ? error.message : "Autentikasi Google gagal.", "error");
      });
  }

  function tryAutoVerifyPin() {
    if (state.isLoading || state.isVerifyingPin || !state.firebaseUser || state.sessionToken) {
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
    if (state.isVerifyingPin || state.sessionToken) {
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
      setStage("dashboard");
      clearPinInputs(false);
      setStatus("Verifikasi berhasil. Session super admin aktif.", "ok");
      await refreshData();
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

  async function revokeSessionSilently() {
    if (!state.sessionToken) {
      return;
    }
    var endpoint = getRevokeSessionEndpoint();
    if (!endpoint) {
      persistSessionToken("");
      return;
    }
    try {
      await fetch(endpoint, {
        method: "POST",
        headers: getHeaders(true),
        mode: "cors",
        body: JSON.stringify({
          sessionToken: state.sessionToken
        })
      });
    } catch (error) {
      // no-op
    }
    persistSessionToken("");
  }

  async function logoutSuperAdmin() {
    state.suppressAutoGoogleSignIn = true;
    state.autoGooglePopupInProgress = false;
    state.authBootstrapDone = true;
    state.hasAttemptedAutoGoogleSignIn = true;
    clearRedirectAttempt();
    cancelAutoGooglePopupSchedule();
    disarmGooglePopupRetry();
    setLoading(true);
    try {
      await revokeSessionSilently();
      state.selectedFingerprint = "";
      state.data = null;
      setStage("login");
      renderAll();
      if (state.firebaseAuth && state.firebaseAuth.currentUser) {
        await state.firebaseAuth.signOut();
      } else {
        setStatus("Session super admin ditutup.", "warn");
      }
    } catch (error) {
      setStatus(error && error.message ? error.message : "Gagal logout super admin.", "error");
    } finally {
      setLoading(false);
    }
  }

  async function refreshData() {
    if (!state.sessionToken) {
      setStage("login");
      setStatus("Masukkan PIN 4 digit untuk membuka dashboard.", "warn");
      return;
    }
    var endpoint = getMonitorEndpoint();
    if (!endpoint) {
      setStatus("Konfigurasi Firebase belum lengkap. Cek projectId/functionsRegion.", "error");
      return;
    }

    setLoading(true);
    try {
      var response = await fetch(buildMonitorUrl(), {
        method: "GET",
        headers: getHeaders(false),
        mode: "cors"
      });
      var body = await parseJsonResponse(response);
      state.data = body;
      setStatus("Data monitor berhasil diperbarui pada " + formatDateTime(Date.now()) + ".", "ok");
      renderAll();
    } catch (error) {
      var statusCode = Number(error && error.statusCode);
      if (statusCode === 401) {
        persistSessionToken("");
        setStage("login");
        clearPinInputs(Boolean(state.firebaseUser));
        setStatus("Session super admin tidak valid. Masukkan PIN kembali.", "error");
      } else {
        setStatus(error && error.message ? error.message : "Gagal memuat data monitor.", "error");
      }
    } finally {
      setLoading(false);
    }
  }

  async function submitStatusUpdate(event) {
    event.preventDefault();
    if (!state.selectedFingerprint) {
      setStatus("Pilih group terlebih dahulu.", "warn");
      return;
    }
    if (!state.sessionToken) {
      setStatus("Session super admin belum aktif.", "warn");
      return;
    }

    var endpoint = getStatusUpdateEndpoint();
    if (!endpoint) {
      setStatus("Endpoint update status tidak tersedia.", "error");
      return;
    }

    setLoading(true);
    try {
      var payload = {
        fingerprint: state.selectedFingerprint,
        status: String(elements.groupStatusSelect.value || "").trim().toLowerCase(),
        note: String(elements.groupStatusNote.value || "").trim()
      };
      var response = await fetch(endpoint, {
        method: "POST",
        headers: getHeaders(true),
        mode: "cors",
        body: JSON.stringify(payload)
      });
      await parseJsonResponse(response);
      setStatus("Status group berhasil diperbarui.", "ok");
      await refreshData();
    } catch (error) {
      setStatus(error && error.message ? error.message : "Gagal update status group.", "error");
    } finally {
      setLoading(false);
    }
  }

  function bindEvents() {
    elements.logoutBtn.addEventListener("click", function () {
      logoutSuperAdmin();
    });

    elements.refreshBtn.addEventListener("click", function () {
      refreshData();
    });

    var pinInputs = getPinInputs();
    for (var index = 0; index < pinInputs.length; index += 1) {
      pinInputs[index].addEventListener("input", onPinInput);
      pinInputs[index].addEventListener("keydown", onPinKeyDown);
      pinInputs[index].addEventListener("paste", onPinPaste);
    }

    elements.filterForm.addEventListener("submit", function (event) {
      event.preventDefault();
      state.selectedFingerprint = "";
      refreshData();
    });

    elements.groupsTableBody.addEventListener("click", function (event) {
      var row = event.target.closest("tr[data-fingerprint]");
      if (!row) {
        return;
      }
      var fingerprint = String(row.getAttribute("data-fingerprint") || "").trim();
      if (!fingerprint) {
        return;
      }
      state.selectedFingerprint = fingerprint;
      refreshData();
    });

    elements.statusUpdateForm.addEventListener("submit", submitStatusUpdate);
  }

  function captureElements() {
    elements.loginStage = byId("loginStage");
    elements.dashboardStage = byId("dashboardStage");
    elements.loginStatus = byId("loginStatus");
    elements.authIdentityInput = byId("authIdentityInput");
    elements.dashboardIdentity = byId("dashboardIdentity");
    elements.pinField = byId("pinField");
    elements.pinDigit1 = byId("pinDigit1");
    elements.pinDigit2 = byId("pinDigit2");
    elements.pinDigit3 = byId("pinDigit3");
    elements.pinDigit4 = byId("pinDigit4");
    elements.logoutBtn = byId("logoutBtn");
    elements.refreshBtn = byId("refreshBtn");
    elements.statusBanner = byId("statusBanner");
    elements.filterForm = byId("filterForm");
    elements.hoursSelect = byId("hoursSelect");
    elements.statusSelect = byId("statusSelect");
    elements.severitySelect = byId("severitySelect");
    elements.sourceSelect = byId("sourceSelect");
    elements.searchInput = byId("searchInput");
    elements.applyFilterBtn = byId("applyFilterBtn");
    elements.kpiTotalReports = byId("kpiTotalReports");
    elements.kpiFingerprints = byId("kpiFingerprints");
    elements.kpiWindowReports = byId("kpiWindowReports");
    elements.kpiWindowText = byId("kpiWindowText");
    elements.kpiOpenGroups = byId("kpiOpenGroups");
    elements.hourlyChart = byId("hourlyChart");
    elements.chartMeta = byId("chartMeta");
    elements.groupCountMeta = byId("groupCountMeta");
    elements.groupsTableBody = byId("groupsTableBody");
    elements.selectedFingerprint = byId("selectedFingerprint");
    elements.groupDetailContent = byId("groupDetailContent");
    elements.statusUpdateForm = byId("statusUpdateForm");
    elements.groupStatusSelect = byId("groupStatusSelect");
    elements.groupStatusNote = byId("groupStatusNote");
    elements.updateStatusBtn = byId("updateStatusBtn");
    elements.reportList = byId("reportList");
  }

  function initialize() {
    captureElements();
    bindEvents();
    setStage("login");
    renderAll();
    state.suppressAutoGoogleSignIn = false;
    state.autoGooglePopupInProgress = false;
    state.authBootstrapDone = false;
    state.hasAttemptedAutoGoogleSignIn = false;
    cancelAutoGooglePopupSchedule();
    disarmGooglePopupRetry();
    persistSessionToken("");
    setStatus("Memeriksa akun Google...", "warn");
    initializeFirebaseAuth();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
