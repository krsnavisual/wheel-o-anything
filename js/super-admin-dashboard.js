(function () {
  "use strict";

  var SESSION_STORAGE_KEY = "wheel_super_admin_session_token_v2";
  var DEFAULT_FUNCTIONS_REGION = "asia-southeast2";
  var MONITOR_FUNCTION_NAME = "getSuperAdminErrorMonitor";
  var UPDATE_STATUS_FUNCTION_NAME = "updateSuperAdminErrorGroupStatus";
  var REVOKE_SESSION_FUNCTION_NAME = "revokeSuperAdminSession";
  var DEFAULT_GROUP_LIMIT = 30;
  var DEFAULT_REPORT_LIMIT = 50;
  var EXPORT_GROUP_LIMIT = 100;
  var EXPORT_REPORT_LIMIT = 200;
  var AUTO_REFRESH_INTERVAL_MS = 15 * 1000;
  var ADMIN_CANONICAL_ORIGIN = "https://wheel.krsnavisual.com";
  var ADMIN_ALIAS_HOSTS = {
    "krsnavisual.com": true,
    "www.krsnavisual.com": true
  };

  var state = {
    sessionToken: "",
    selectedFingerprint: "",
    selectedFingerprints: {},
    isLoading: false,
    data: null,
    firebaseAuth: null,
    firebaseUser: null,
    authEmail: "",
    autoRefreshTimerId: 0,
    activeTab: "ops"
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

  function formatRelativeDuration(durationMs) {
    var totalMs = toNumber(durationMs);
    if (!totalMs) {
      return "-";
    }
    var totalMinutes = Math.max(1, Math.round(totalMs / (60 * 1000)));
    if (totalMinutes < 60) {
      return totalMinutes + " mnt";
    }
    var totalHours = Math.round(totalMinutes / 60);
    if (totalHours < 24) {
      return totalHours + " jam";
    }
    var totalDays = Math.round(totalHours / 24);
    return totalDays + " hari";
  }

  function shortFingerprint(value) {
    var text = String(value == null ? "" : value);
    if (text.length <= 18) {
      return text || "-";
    }
    return text.slice(0, 8) + "..." + text.slice(-6);
  }

  function getSelectedFingerprintList() {
    var selectedMap =
      state.selectedFingerprints &&
      typeof state.selectedFingerprints === "object" &&
      !Array.isArray(state.selectedFingerprints)
        ? state.selectedFingerprints
        : {};
    return Object.keys(selectedMap).filter(function (fingerprint) {
      return Boolean(selectedMap[fingerprint]);
    });
  }

  function isFingerprintSelected(fingerprint) {
    var key = String(fingerprint || "").trim();
    if (!key) {
      return false;
    }
    return Boolean(state.selectedFingerprints && state.selectedFingerprints[key]);
  }

  function setFingerprintSelected(fingerprint, selected) {
    var key = String(fingerprint || "").trim();
    if (!key) {
      return;
    }
    if (!state.selectedFingerprints || typeof state.selectedFingerprints !== "object") {
      state.selectedFingerprints = {};
    }
    if (selected) {
      state.selectedFingerprints[key] = true;
      return;
    }
    delete state.selectedFingerprints[key];
  }

  function clearSelectedFingerprints() {
    state.selectedFingerprints = {};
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

  function normalizeOpsStage(value) {
    var normalized = String(value == null ? "" : value).trim().toLowerCase();
    if (normalized === "warning" || normalized === "delete_due") {
      return normalized;
    }
    return "active";
  }

  function normalizeOpsStageFilter(value) {
    var normalized = String(value == null ? "" : value).trim().toLowerCase();
    if (normalized === "active" || normalized === "warning" || normalized === "delete_due") {
      return normalized;
    }
    return "";
  }

  function normalizeOpsPresenceFilter(value) {
    var normalized = String(value == null ? "" : value).trim().toLowerCase();
    if (
      normalized === "both" ||
      normalized === "admin_only" ||
      normalized === "display_only" ||
      normalized === "offline"
    ) {
      return normalized;
    }
    return "";
  }

  function normalizeOpsSpinResultFilter(value) {
    var normalized = String(value == null ? "" : value).trim().toLowerCase();
    if (normalized === "success" || normalized === "error") {
      return normalized;
    }
    return "";
  }

  function getOpsRoomPresenceKind(room) {
    var hasAdmin = Boolean(room && room.adminPresenceActive);
    var hasDisplay = Boolean(room && room.displayPresenceActive);
    if (hasAdmin && hasDisplay) {
      return "both";
    }
    if (hasAdmin) {
      return "admin_only";
    }
    if (hasDisplay) {
      return "display_only";
    }
    return "offline";
  }

  function buildOpsStageBadge(stageValue) {
    var stage = normalizeOpsStage(stageValue);
    var label = "active";
    var css = "ops-active";
    if (stage === "warning") {
      label = "warning";
      css = "ops-warning";
    } else if (stage === "delete_due") {
      label = "delete_due";
      css = "ops-delete";
    }
    return '<span class="badge ' + css + '">' + escapeHtml(label) + "</span>";
  }

  function setStatus(message, tone) {
    var text = String(message == null ? "" : message).trim();
    var normalizedTone = String(tone == null ? "" : tone).trim().toLowerCase();
    elements.statusBanner.className = "";
    elements.statusBanner.classList.add(normalizedTone || "warn");
    elements.statusBanner.textContent = text || "-";
  }

  function updateDashboardIdentity() {
    var email = String(state.authEmail || "").trim();
    if (!email && state.firebaseUser && typeof state.firebaseUser.email === "string") {
      email = String(state.firebaseUser.email).trim();
    }
    var sessionText = state.sessionToken ? "Session aktif" : "Session belum aktif";
    if (!email) {
      elements.dashboardIdentity.textContent = "Belum login Google";
      return;
    }
    elements.dashboardIdentity.textContent = email + " | " + sessionText;
  }

  function setLoading(loading) {
    state.isLoading = Boolean(loading);
    var disabled = state.isLoading;
    elements.logoutBtn.disabled = disabled;
    elements.opsApplyFilterBtn.disabled = disabled;
    elements.applyFilterBtn.disabled = disabled;
    elements.exportJsonBtn.disabled = disabled;
    elements.exportCsvBtn.disabled = disabled;
    var selectedCount = getSelectedFingerprintList().length;
    var hasUpdateTarget = selectedCount > 0 || Boolean(state.selectedFingerprint);
    elements.updateStatusBtn.disabled = disabled || !hasUpdateTarget || !state.sessionToken;
  }

  function normalizeTabKey(value) {
    var key = String(value == null ? "" : value).trim().toLowerCase();
    if (key === "error") {
      return "error";
    }
    return "ops";
  }

  function applyActiveTab(tabKey) {
    var nextTab = normalizeTabKey(tabKey);
    state.activeTab = nextTab;
    var isOpsTab = nextTab === "ops";

    elements.opsTabBtn.classList.toggle("is-active", isOpsTab);
    elements.opsTabBtn.setAttribute("aria-selected", isOpsTab ? "true" : "false");
    elements.errorTabBtn.classList.toggle("is-active", !isOpsTab);
    elements.errorTabBtn.setAttribute("aria-selected", isOpsTab ? "false" : "true");

    elements.opsTabPanel.hidden = !isOpsTab;
    elements.errorTabPanel.hidden = isOpsTab;
  }

  function applyTooltips() {
    var idTooltips = {
      dashboardIdentity: "Akun Google super admin yang sedang aktif.",
      logoutBtn: "Akhiri sesi super admin dan kembali ke halaman login.",
      statusBanner: "Status proses terbaru pada dashboard super admin.",
      opsTabBtn: "Buka tab Operational Snapshot untuk status room, display, dan spin.",
      errorTabBtn: "Buka tab Monitoring Error & Health untuk error, crash, lag, dan indikator client.",
      opsHoursSelect: "Pilih rentang waktu data operasional (room activity dan spin).",
      opsStageSelect: "Filter room berdasarkan stage cleanup operasional.",
      opsPresenceSelect: "Filter room berdasarkan kehadiran admin/display.",
      opsSpinStatusSelect: "Filter list spin berdasarkan hasil success atau error.",
      opsSearchInput: "Cari event, room path, winner, atau hadiah spin.",
      opsApplyFilterBtn: "Terapkan filter tab Operational Snapshot.",
      hoursSelect: "Pilih rentang waktu monitoring.",
      statusSelect: "Filter group berdasarkan status penanganan. Default: Open (new + investigating).",
      severitySelect: "Filter group berdasarkan tingkat severity.",
      sourceSelect: "Filter group berdasarkan sumber error.",
      searchInput: "Cari fingerprint, pesan, atau route.",
      applyFilterBtn: "Terapkan filter monitoring error dan health indicator.",
      exportJsonBtn: "Ekspor data error sesuai filter aktif ke file JSON.",
      exportCsvBtn: "Ekspor ringkasan group error sesuai filter aktif ke file CSV.",
      kpiTotalReports: "Jumlah total report yang tercatat.",
      kpiFingerprints: "Jumlah fingerprint error unik.",
      kpiWindowReports: "Jumlah report dalam rentang waktu aktif.",
      kpiOpenGroups: "Jumlah group dengan status NEW atau INVESTIGATING.",
      hourlyChart: "Tren report error/health indicator per jam dalam window aktif.",
      opsKpiAdminActive: "Jumlah admin yang sedang online.",
      opsKpiRoomsTotal: "Jumlah total event room yang terdeteksi.",
      opsKpiDisplayActive: "Jumlah display yang sedang online.",
      opsKpiSpinsRecent: "Jumlah spin pada window aktif.",
      opsRoomTableBody: "Daftar ringkas room dan status kehadiran admin/display.",
      opsSpinList: "Histori spin terbaru dari room aktif.",
      opsFeedbackMeta: "Ringkasan jumlah feedback admin yang masuk.",
      opsFeedbackList: "Daftar feedback/masalah yang dikirim dari panel admin.",
      groupSelectAllChk: "Pilih atau batalkan semua group yang sedang tampil di tabel.",
      groupsTableBody: "Pilih salah satu group untuk melihat detail report.",
      selectedFingerprint: "Fingerprint group error yang sedang dipilih.",
      groupStatusSelect: "Pilih status baru untuk group terpilih.",
      groupStatusNote: "Catatan opsional saat mengubah status group.",
      updateStatusBtn: "Simpan perubahan status untuk satu atau beberapa group terpilih.",
      reportList: "Daftar report terbaru dari group terpilih."
    };

    var tooltipIds = Object.keys(idTooltips);
    for (var i = 0; i < tooltipIds.length; i += 1) {
      var id = tooltipIds[i];
      var node = byId(id);
      if (node) {
        node.setAttribute("title", idTooltips[id]);
      }
    }

    var selectorTooltips = [
      { selector: ".tab-switch", text: "Switch tampilan dashboard super admin." },
      { selector: "#opsTabPanel #opsFilterForm", text: "Filter khusus untuk data operasional room dan spin." },
      { selector: "#opsTabPanel .table-head", text: "Ringkasan operasional dari data Realtime Database." },
      { selector: "#errorTabPanel #filterForm", text: "Filter monitoring error dan health indicator untuk analisis cepat." },
      { selector: "#errorTabPanel .main-grid", text: "Daftar group error dan detail report." }
    ];

    for (var j = 0; j < selectorTooltips.length; j += 1) {
      var entry = selectorTooltips[j];
      var nodes = document.querySelectorAll(entry.selector);
      for (var k = 0; k < nodes.length; k += 1) {
        nodes[k].setAttribute("title", entry.text);
      }
    }

    var interactiveNodes = document.querySelectorAll(
      "main.shell button, main.shell input, main.shell select, main.shell textarea"
    );
    for (var n = 0; n < interactiveNodes.length; n += 1) {
      var element = interactiveNodes[n];
      if (element.getAttribute("title")) {
        continue;
      }
      var fallback = "";
      var idValue = String(element.id || "").trim();
      if (idValue) {
        var labelNode = document.querySelector('label[for="' + idValue + '"]');
        if (labelNode) {
          fallback = String(labelNode.textContent || "").replace(/\s+/g, " ").trim();
        }
      }
      if (!fallback && element.getAttribute("aria-label")) {
        fallback = String(element.getAttribute("aria-label") || "").trim();
      }
      if (!fallback && element.tagName === "BUTTON") {
        fallback = String(element.textContent || "").replace(/\s+/g, " ").trim();
      }
      if (fallback) {
        element.setAttribute("title", fallback);
      }
    }
  }

  function stopAutoRefresh() {
    if (!state.autoRefreshTimerId) {
      return;
    }
    clearInterval(state.autoRefreshTimerId);
    state.autoRefreshTimerId = 0;
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    state.autoRefreshTimerId = setInterval(function () {
      if (document.hidden || state.isLoading || !state.sessionToken) {
        return;
      }
      refreshData();
    }, AUTO_REFRESH_INTERVAL_MS);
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

  function getRevokeSessionEndpoint() {
    return getFunctionUrl(REVOKE_SESSION_FUNCTION_NAME, "superAdminRevokeSessionUrl");
  }

  function getLoginUrl() {
    if (window.location.protocol === "file:") {
      return "./super-admin.html";
    }
    return "/super-admin/login";
  }

  function loadSessionToken() {
    state.sessionToken = String(sessionStorage.getItem(SESSION_STORAGE_KEY) || "").trim();
    updateDashboardIdentity();
  }

  function clearSessionToken() {
    state.sessionToken = "";
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    updateDashboardIdentity();
  }

  function redirectToLogin() {
    window.location.replace(getLoginUrl());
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

  function readErrorFilters() {
    return {
      hours: Math.max(1, Number(elements.hoursSelect.value || 24)),
      status: String(elements.statusSelect.value || "").trim().toLowerCase(),
      severity: String(elements.severitySelect.value || "").trim().toLowerCase(),
      source: String(elements.sourceSelect.value || "").trim().toLowerCase(),
      search: String(elements.searchInput.value || "").trim()
    };
  }

  function readOperationsFilters() {
    return {
      hours: Math.max(1, Number(elements.opsHoursSelect.value || 24)),
      stage: normalizeOpsStageFilter(elements.opsStageSelect.value),
      presence: normalizeOpsPresenceFilter(elements.opsPresenceSelect.value),
      spinResult: normalizeOpsSpinResultFilter(elements.opsSpinStatusSelect.value),
      search: String(elements.opsSearchInput.value || "").trim().toLowerCase()
    };
  }

  function toBoundedInteger(value, fallback, min, max) {
    var parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) {
      parsed = Math.round(Number(fallback));
    }
    if (!Number.isFinite(parsed)) {
      parsed = min;
    }
    if (parsed < min) {
      parsed = min;
    }
    if (parsed > max) {
      parsed = max;
    }
    return parsed;
  }

  function buildMonitorUrl(overrides) {
    var options = overrides && typeof overrides === "object" ? overrides : {};
    var endpoint = getMonitorEndpoint();
    var errorFilters = readErrorFilters();
    var operationsFilters = readOperationsFilters();
    var groupsLimit = toBoundedInteger(options.groupsLimit, DEFAULT_GROUP_LIMIT, 1, EXPORT_GROUP_LIMIT);
    var reportsLimit = toBoundedInteger(options.reportsLimit, DEFAULT_REPORT_LIMIT, 1, EXPORT_REPORT_LIMIT);
    var selectedFingerprint =
      typeof options.selectedFingerprint === "string"
        ? String(options.selectedFingerprint || "").trim()
        : state.selectedFingerprint;

    var params = new URLSearchParams();
    params.set("hours", String(errorFilters.hours));
    params.set("opsHours", String(operationsFilters.hours));
    params.set("limit", String(groupsLimit));
    params.set("reportLimit", String(reportsLimit));

    if (errorFilters.status) {
      params.set("status", errorFilters.status);
    }
    if (errorFilters.severity) {
      params.set("severity", errorFilters.severity);
    }
    if (errorFilters.source) {
      params.set("source", errorFilters.source);
    }
    if (errorFilters.search) {
      params.set("search", errorFilters.search);
    }
    if (selectedFingerprint) {
      params.set("fingerprint", selectedFingerprint);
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

  async function fetchMonitorData(overrides) {
    var endpoint = getMonitorEndpoint();
    if (!endpoint) {
      throw new Error("Konfigurasi Firebase belum lengkap. Cek projectId/functionsRegion.");
    }
    var response = await fetch(buildMonitorUrl(overrides), {
      method: "GET",
      headers: getHeaders(false),
      mode: "cors"
    });
    return parseJsonResponse(response);
  }

  function createExportFileStamp() {
    var now = new Date();
    var year = String(now.getFullYear());
    var month = String(now.getMonth() + 1).padStart(2, "0");
    var day = String(now.getDate()).padStart(2, "0");
    var hour = String(now.getHours()).padStart(2, "0");
    var minute = String(now.getMinutes()).padStart(2, "0");
    var second = String(now.getSeconds()).padStart(2, "0");
    return year + month + day + "-" + hour + minute + second;
  }

  function triggerFileDownload(fileName, mimeType, content) {
    var blob = new Blob([content], { type: mimeType });
    var objectUrl = window.URL.createObjectURL(blob);
    var anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.URL.revokeObjectURL(objectUrl);
  }

  function createErrorReportExportPayload(data) {
    var body = data && typeof data === "object" ? data : {};
    var groups = body.groups && Array.isArray(body.groups.items) ? body.groups.items : [];
    return {
      exportType: "super_admin_error_report",
      exportedAt: new Date().toISOString(),
      exportedAtMs: Date.now(),
      exportedBy: String(state.authEmail || "").trim().toLowerCase(),
      filters: {
        error: readErrorFilters(),
        operations: readOperationsFilters()
      },
      resultSummary: {
        totalGroups: groups.length,
        selectedFingerprint: String(state.selectedFingerprint || "").trim(),
        selectedFingerprints: getSelectedFingerprintList()
      },
      options: body.options || {},
      overview: body.overview || {},
      groups: body.groups || { total: 0, items: [] },
      selected: body.selected || { group: null, reports: [] }
    };
  }

  function csvEscape(value) {
    var text = String(value == null ? "" : value);
    if (text.indexOf('"') >= 0) {
      text = text.replace(/"/g, '""');
    }
    if (/[",\r\n]/.test(text)) {
      return '"' + text + '"';
    }
    return text;
  }

  function buildErrorGroupsCsv(groups) {
    var list = Array.isArray(groups) ? groups : [];
    var headers = [
      "fingerprint",
      "title",
      "status",
      "total_reports",
      "last_seen_at",
      "last_severity",
      "last_source",
      "sample_message",
      "sample_route",
      "sample_page"
    ];
    var rows = [headers.join(",")];
    for (var index = 0; index < list.length; index += 1) {
      var group = list[index] || {};
      var cells = [
        group.fingerprint,
        group.title,
        group.status,
        toNumber(group.totalReports),
        group.lastSeenAt,
        group.lastSeverity,
        group.lastSource,
        group.sampleMessage,
        group.sampleRoute,
        group.samplePage
      ];
      rows.push(
        cells
          .map(function (cell) {
            return csvEscape(cell);
          })
          .join(",")
      );
    }
    return rows.join("\r\n");
  }

  async function exportErrorReportJson() {
    if (!state.sessionToken) {
      setStatus("Session super admin belum aktif. Silakan login ulang.", "warn");
      redirectToLogin();
      return;
    }

    setLoading(true);
    try {
      var data = await fetchMonitorData({
        groupsLimit: EXPORT_GROUP_LIMIT,
        reportsLimit: EXPORT_REPORT_LIMIT,
        selectedFingerprint: state.selectedFingerprint || ""
      });
      var payload = createErrorReportExportPayload(data);
      var fileName = "wheel-error-report-" + createExportFileStamp() + ".json";
      triggerFileDownload(fileName, "application/json;charset=utf-8", JSON.stringify(payload, null, 2));
      setStatus("Export JSON selesai: " + formatNumber(payload.resultSummary.totalGroups) + " group.", "ok");
    } catch (error) {
      var statusCode = Number(error && error.statusCode);
      if (statusCode === 401) {
        clearSessionToken();
        setStatus("Session tidak valid. Mengarahkan ke login...", "error");
        redirectToLogin();
      } else {
        setStatus(error && error.message ? error.message : "Gagal export JSON.", "error");
      }
    } finally {
      setLoading(false);
    }
  }

  async function exportErrorReportCsv() {
    if (!state.sessionToken) {
      setStatus("Session super admin belum aktif. Silakan login ulang.", "warn");
      redirectToLogin();
      return;
    }

    setLoading(true);
    try {
      var data = await fetchMonitorData({
        groupsLimit: EXPORT_GROUP_LIMIT,
        reportsLimit: 1,
        selectedFingerprint: ""
      });
      var groups = data && data.groups && Array.isArray(data.groups.items) ? data.groups.items : [];
      var csvContent = "\uFEFF" + buildErrorGroupsCsv(groups);
      var fileName = "wheel-error-groups-" + createExportFileStamp() + ".csv";
      triggerFileDownload(fileName, "text/csv;charset=utf-8", csvContent);
      setStatus("Export CSV selesai: " + formatNumber(groups.length) + " group.", "ok");
    } catch (error) {
      var statusCode = Number(error && error.statusCode);
      if (statusCode === 401) {
        clearSessionToken();
        setStatus("Session tidak valid. Mengarahkan ke login...", "error");
        redirectToLogin();
      } else {
        setStatus(error && error.message ? error.message : "Gagal export CSV.", "error");
      }
    } finally {
      setLoading(false);
    }
  }

  function buildStatusBadge(statusValue) {
    var status = normalizeStatus(statusValue);
    return '<span class="badge ' + status + '">' + escapeHtml(status) + "</span>";
  }

  function syncSelectedFingerprintsWithVisibleGroups(groups) {
    var list = Array.isArray(groups) ? groups : [];
    var allowedMap = {};
    for (var index = 0; index < list.length; index += 1) {
      var fingerprint = String(list[index] && list[index].fingerprint ? list[index].fingerprint : "").trim();
      if (!fingerprint) {
        continue;
      }
      allowedMap[fingerprint] = true;
    }

    var selectedList = getSelectedFingerprintList();
    for (var selectedIndex = 0; selectedIndex < selectedList.length; selectedIndex += 1) {
      var selectedFingerprint = selectedList[selectedIndex];
      if (!allowedMap[selectedFingerprint]) {
        setFingerprintSelected(selectedFingerprint, false);
      }
    }
  }

  function getStatusUpdateTargets() {
    var selectedList = getSelectedFingerprintList();
    if (selectedList.length) {
      return selectedList.slice();
    }
    if (state.selectedFingerprint) {
      return [state.selectedFingerprint];
    }
    return [];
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
      bar.title =
        formatHour(point.periodStartAtMs || point.periodStartAt) +
        " - " +
        formatNumber(value) +
        " report";
      fragment.appendChild(bar);
    }

    elements.hourlyChart.appendChild(fragment);
    elements.chartMeta.textContent =
      formatNumber(totalReports) + " report | puncak " + formatNumber(maxValue) + " / jam";
  }

  function countActiveOperationsFilters(filters) {
    var total = 0;
    if (filters.stage) {
      total += 1;
    }
    if (filters.presence) {
      total += 1;
    }
    if (filters.spinResult) {
      total += 1;
    }
    if (filters.search) {
      total += 1;
    }
    return total;
  }

  function roomMatchesOperationsFilters(room, filters) {
    if (filters.stage && normalizeOpsStage(room && room.cleanupStage) !== filters.stage) {
      return false;
    }
    if (filters.presence && getOpsRoomPresenceKind(room) !== filters.presence) {
      return false;
    }
    if (filters.search) {
      var roomHaystack = [
        room && room.roomId,
        room && room.roomPathId,
        room && room.lastWinnerName,
        room && room.lastWinnerCategory,
        room && room.lastWinnerPrize
      ]
        .join(" ")
        .toLowerCase();
      if (roomHaystack.indexOf(filters.search) < 0) {
        return false;
      }
    }
    return true;
  }

  function spinMatchesOperationsFilters(spin, filters) {
    var hasError = Boolean(spin && spin.error);
    if (filters.spinResult === "error" && !hasError) {
      return false;
    }
    if (filters.spinResult === "success" && hasError) {
      return false;
    }
    if (filters.search) {
      var spinHaystack = [
        spin && spin.roomId,
        spin && spin.roomPathId,
        spin && spin.winnerName,
        spin && spin.winnerCategory,
        spin && spin.winnerPrize,
        spin && spin.error
      ]
        .join(" ")
        .toLowerCase();
      if (spinHaystack.indexOf(filters.search) < 0) {
        return false;
      }
    }
    return true;
  }

  function renderOperationsSnapshot(data) {
    var opsFilters = readOperationsFilters();
    var operations = data && data.operations ? data.operations : {};
    var rooms = operations && operations.rooms ? operations.rooms : {};
    var users = operations && operations.users ? operations.users : {};
    var spins = operations && operations.spins ? operations.spins : {};
    var feedback = operations && operations.feedback ? operations.feedback : {};
    var roomItems = Array.isArray(rooms.items) ? rooms.items : [];
    var spinItems = Array.isArray(spins.items) ? spins.items : [];
    var filteredRoomItems = roomItems.filter(function (room) {
      return roomMatchesOperationsFilters(room, opsFilters);
    });
    var filteredSpinItems = spinItems.filter(function (spin) {
      return spinMatchesOperationsFilters(spin, opsFilters);
    });
    var filteredActivePresenceRooms = filteredRoomItems.filter(function (room) {
      return Boolean(room && room.hasActivePresence);
    }).length;
    var filteredWarningRooms = filteredRoomItems.filter(function (room) {
      var stage = normalizeOpsStage(room && room.cleanupStage);
      return stage === "warning" || stage === "delete_due";
    }).length;
    var filteredDisplayRooms = filteredRoomItems.filter(function (room) {
      return Boolean(room && room.displayPresenceActive);
    }).length;
    var filteredAdminRooms = filteredRoomItems.filter(function (room) {
      return Boolean(room && room.adminPresenceActive);
    }).length;
    var activeOpsFilterCount = countActiveOperationsFilters(opsFilters);

    var generatedAtText = formatDateTime(operations.generatedAtMs || operations.generatedAt);
    var generatedLabel = generatedAtText === "-" ? "-" : "Update " + generatedAtText;
    if (generatedLabel !== "-") {
      generatedLabel += " | window " + formatNumber(opsFilters.hours) + " jam";
      if (activeOpsFilterCount > 0) {
        generatedLabel += " | filter " + formatNumber(activeOpsFilterCount) + " aktif";
      }
    }
    elements.opsGeneratedMeta.textContent = generatedLabel;

    elements.opsKpiAdminActive.textContent = formatNumber(filteredAdminRooms);
    elements.opsKpiAdminMeta.textContent =
      formatNumber(users.uniqueAdminUsers) + " user admin unik";

    elements.opsKpiDisplayActive.textContent = formatNumber(filteredDisplayRooms);
    elements.opsKpiDisplayMeta.textContent =
      formatNumber(users.uniqueDisplayUsers) + " user display unik";

    elements.opsKpiRoomsTotal.textContent = formatNumber(filteredRoomItems.length);
    elements.opsKpiRoomsMeta.textContent =
      formatNumber(filteredActivePresenceRooms) +
      " aktif | " +
      formatNumber(filteredWarningRooms) +
      " warning | total " +
      formatNumber(rooms.totalRooms);

    elements.opsKpiSpinsRecent.textContent = formatNumber(filteredSpinItems.length);
    elements.opsKpiSpinsMeta.textContent =
      "window " +
      formatNumber(spins.windowHours || 0) +
      " jam | tampil " +
      formatNumber(filteredSpinItems.length) +
      " dari " +
      formatNumber(spins.totalSpins);

    renderRoomOpsTable(filteredRoomItems, roomItems.length);
    renderSpinOpsList(filteredSpinItems, spins.totalSpins);
    renderOperationsFeedback(feedback);
  }

  function renderRoomOpsTable(roomItems, totalRooms) {
    var list = Array.isArray(roomItems) ? roomItems : [];
    var staleRooms = list.filter(function (room) {
      var stage = normalizeOpsStage(room && room.cleanupStage);
      return stage === "warning" || stage === "delete_due";
    }).length;
    elements.opsRoomMeta.textContent =
      formatNumber(list.length) +
      " room tampil | stale " +
      formatNumber(staleRooms) +
      " | total " +
      formatNumber(totalRooms);

    if (!list.length) {
      elements.opsRoomTableBody.innerHTML =
        '<tr><td colspan="6" class="empty">Tidak ada room yang cocok dengan filter operational.</td></tr>';
      return;
    }

    elements.opsRoomTableBody.innerHTML = list
      .map(function (room) {
        var roomIdText = escapeHtml(room.roomId || "-");
        var roomPathText = escapeHtml(shortFingerprint(room.roomPathId || ""));
        var lastActivityText = escapeHtml(formatDateTime(room.lastActivityAtMs || room.lastActivityAt));
        var ageValue = formatRelativeDuration(room.lastActivityAgeMs);
        var ageText = ageValue === "-" ? "-" : (ageValue + " lalu");
        var entriesText = escapeHtml(formatNumber(room.entriesCount));
        var winnerText = escapeHtml(room.lastWinnerName || "-");
        var presenceChannels = [];
        if (room.adminPresenceActive) {
          presenceChannels.push("admin");
        }
        if (room.displayPresenceActive) {
          presenceChannels.push("display");
        }
        var presenceText = presenceChannels.length ? presenceChannels.join(" + ") : "-";
        var rowTitle = escapeHtml(
          "Room " +
            (room.roomId || "-") +
            " | last activity " +
            (lastActivityText || "-") +
            " | presence " +
            presenceText
        );

        return (
          '<tr title="' + rowTitle + '">' +
            "<td><span class=\"mono\">" + roomIdText + "</span><br><span class=\"report-meta\">" + roomPathText + "</span></td>" +
            "<td>" + buildOpsStageBadge(room.cleanupStage) + "</td>" +
            "<td>" + lastActivityText + "<br><span class=\"report-meta\">" + escapeHtml(ageText) + "</span></td>" +
            "<td>" + entriesText + "</td>" +
            "<td>" + winnerText + "</td>" +
            "<td>" + escapeHtml(presenceText) + "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function renderSpinOpsList(spinItems, totalSpins) {
    var list = Array.isArray(spinItems) ? spinItems : [];
    var failedSpins = list.filter(function (spin) {
      return Boolean(spin && spin.error);
    }).length;
    elements.opsSpinMeta.textContent =
      formatNumber(list.length) +
      " spin tampil | error " +
      formatNumber(failedSpins) +
      " | total " +
      formatNumber(totalSpins);

    if (!list.length) {
      elements.opsSpinList.innerHTML = '<div class="empty">Tidak ada spin yang cocok dengan filter operational.</div>';
      return;
    }

    elements.opsSpinList.innerHTML = list
      .map(function (spin) {
        var roomText = escapeHtml(spin.roomId || "-");
        var finishedAtText = escapeHtml(formatDateTime(spin.finishedAtMs || spin.finishedAt));
        var entriesText = escapeHtml(formatNumber(spin.entriesCount));
        var outcomeText = spin.error
          ? ("Error: " + escapeHtml(spin.error))
          : (spin.winnerName ? ("Winner: " + escapeHtml(spin.winnerName)) : "Spin selesai");
        var prizeLine = "";
        if (spin.winnerCategory || spin.winnerPrize) {
          prizeLine =
            '<p class="report-meta"><span>' +
            escapeHtml(spin.winnerCategory || "-") +
            "</span><span>" +
            escapeHtml(spin.winnerPrize || "-") +
            "</span></p>";
        }

        return (
          '<article class="report-item" title="Detail spin room ' + roomText + '">' +
            '<p class="report-message">' + outcomeText + "</p>" +
            '<p class="report-meta">' +
              "<span>room: " + roomText + "</span>" +
              "<span>waktu: " + finishedAtText + "</span>" +
              "<span>entries: " + entriesText + "</span>" +
            "</p>" +
            prizeLine +
          "</article>"
        );
      })
      .join("");
  }

  function renderOperationsFeedback(feedbackData) {
    if (!elements.opsFeedbackMeta || !elements.opsFeedbackList) {
      return;
    }
    var feedback = feedbackData && typeof feedbackData === "object" ? feedbackData : {};
    var list = Array.isArray(feedback.items) ? feedback.items : [];
    var totalReports = toNumber(feedback.totalReports);
    var recentWindowCount = toNumber(feedback.recentWindowCount);
    var windowHours = Math.max(
      1,
      Math.round(toNumber(feedback.windowHours) || readOperationsFilters().hours)
    );

    elements.opsFeedbackMeta.textContent =
      formatNumber(list.length) +
      " tampil | window " +
      formatNumber(recentWindowCount) +
      " / " +
      formatNumber(windowHours) +
      " jam | total " +
      formatNumber(totalReports);

    if (!list.length) {
      elements.opsFeedbackList.innerHTML =
        '<div class="empty">Belum ada feedback dari panel admin.</div>';
      return;
    }

    elements.opsFeedbackList.innerHTML = list
      .map(function (entry) {
        var reporterName = escapeHtml(entry && entry.reporterName ? entry.reporterName : "Anonim");
        var message = escapeHtml(entry && entry.message ? entry.message : "(tanpa pesan)");
        var submittedAtText = escapeHtml(formatDateTime(entry && (entry.submittedAtMs || entry.submittedAt)));
        var roomIdText = escapeHtml(entry && entry.roomId ? entry.roomId : "-");
        var roomPathText = escapeHtml(shortFingerprint(entry && entry.roomPathId ? entry.roomPathId : ""));
        var sourceText = escapeHtml(entry && entry.source ? entry.source : "admin_panel");
        var lengthText = escapeHtml(formatNumber(entry && entry.messageLength ? entry.messageLength : 0));

        return (
          '<article class="report-item" title="Feedback dari event ' + roomIdText + '">' +
            '<div class="report-head">' +
              '<p class="report-message">' + reporterName + "</p>" +
              '<span class="badge new">feedback</span>' +
            "</div>" +
            '<p class="feedback-copy">' + message + "</p>" +
            '<p class="report-meta">' +
              "<span>event: " + roomIdText + "</span>" +
              "<span>waktu: " + submittedAtText + "</span>" +
              "<span>chars: " + lengthText + "</span>" +
            "</p>" +
            '<p class="report-meta">' +
              "<span>room: " + roomPathText + "</span>" +
              "<span>source: " + sourceText + "</span>" +
            "</p>" +
          "</article>"
        );
      })
      .join("");
  }

  function renderGroupsTable(data) {
    var groups = data && data.groups && Array.isArray(data.groups.items) ? data.groups.items : [];
    syncSelectedFingerprintsWithVisibleGroups(groups);
    var selectedCount = getSelectedFingerprintList().length;
    elements.groupCountMeta.textContent =
      formatNumber(groups.length) +
      " group" +
      (selectedCount > 0 ? (" | " + formatNumber(selectedCount) + " terpilih") : "");

    if (!groups.length) {
      elements.groupsTableBody.innerHTML =
        '<tr><td colspan="7" class="empty">Tidak ada group untuk filter ini.</td></tr>';
      if (elements.groupSelectAllChk) {
        elements.groupSelectAllChk.checked = false;
        elements.groupSelectAllChk.indeterminate = false;
        elements.groupSelectAllChk.disabled = true;
      }
      return;
    }

    var rowsHtml = groups
      .map(function (group) {
        var fingerprint = escapeHtml(group.fingerprint || "");
        var isChecked = isFingerprintSelected(group.fingerprint);
        var selectedClass =
          (state.selectedFingerprint && state.selectedFingerprint === group.fingerprint) || isChecked
            ? " selected"
            : "";
        var title = escapeHtml(group.title || group.sampleMessage || "(tanpa judul)");
        var lastSeen = escapeHtml(formatDateTime(group.lastSeenAtMs || group.lastSeenAt));
        var totalReports = escapeHtml(formatNumber(group.totalReports));
        var severity = escapeHtml(group.lastSeverity || "-");
        var source = escapeHtml(group.lastSource || "-");

        return (
          '<tr class="group-row' + selectedClass + '" data-fingerprint="' + fingerprint + '" title="Klik untuk buka detail group ini.">' +
            '<td><input class="group-select-checkbox" type="checkbox" data-role="group-select" data-fingerprint="' + fingerprint + '"' +
              (isChecked ? " checked" : "") +
              ' aria-label="Pilih group ' + fingerprint + '"></td>' +
            "<td>" + lastSeen + "</td>" +
            "<td>" +
              title +
              '<br><span class="mono">' + escapeHtml(shortFingerprint(group.fingerprint)) + "</span></td>" +
            "<td>" + buildStatusBadge(group.status) + "</td>" +
            "<td>" + totalReports + "</td>" +
            "<td>" + severity + "</td>" +
            "<td>" + source + "</td>" +
          "</tr>"
        );
      })
      .join("");

    elements.groupsTableBody.innerHTML = rowsHtml;
    if (elements.groupSelectAllChk) {
      elements.groupSelectAllChk.disabled = false;
      elements.groupSelectAllChk.checked = selectedCount > 0 && selectedCount === groups.length;
      elements.groupSelectAllChk.indeterminate = selectedCount > 0 && selectedCount < groups.length;
    }
  }

  function formatReportTags(tags) {
    if (!Array.isArray(tags) || !tags.length) {
      return "-";
    }
    var cleaned = tags
      .map(function (entry) {
        return String(entry || "").trim();
      })
      .filter(function (entry) {
        return Boolean(entry);
      })
      .slice(0, 8);
    return cleaned.length ? cleaned.join(", ") : "-";
  }

  function formatReportContextPreview(context) {
    if (!context || typeof context !== "object" || Array.isArray(context)) {
      return "-";
    }
    var keys = Object.keys(context).slice(0, 6);
    if (!keys.length) {
      return "-";
    }
    var parts = [];
    for (var index = 0; index < keys.length; index += 1) {
      var key = keys[index];
      var value = context[key];
      if (value == null) {
        continue;
      }
      parts.push(key + "=" + String(value));
    }
    if (!parts.length) {
      return "-";
    }
    return parts.join(" | ");
  }

  function formatReportScope(report) {
    var parts = [];
    if (report && report.roomId) {
      parts.push("room:" + report.roomId);
    }
    if (report && report.eventId) {
      parts.push("event:" + report.eventId);
    }
    if (report && report.sessionId) {
      parts.push("session:" + shortFingerprint(report.sessionId));
    }
    if (report && report.requestTraceId) {
      parts.push("trace:" + shortFingerprint(report.requestTraceId));
    }
    return parts.length ? parts.join(" | ") : "-";
  }

  function renderSelectedGroup(data) {
    var selected = data && data.selected ? data.selected : {};
    var group = selected.group || null;
    var reports = Array.isArray(selected.reports) ? selected.reports : [];
    var selectedCount = getSelectedFingerprintList().length;
    var updateTargets = getStatusUpdateTargets();
    var updateTargetCount = updateTargets.length;
    var updateButtonLabel =
      updateTargetCount > 1
        ? ("Update Status (" + formatNumber(updateTargetCount) + " Selected)")
        : "Update Status (Selected)";

    if (!group) {
      if (selectedCount > 0) {
        elements.selectedFingerprint.textContent = formatNumber(selectedCount) + " group terpilih";
        elements.groupDetailContent.className = "empty";
        elements.groupDetailContent.textContent =
          "Mode multi-select aktif. Pilih status lalu update untuk semua group terpilih.";
        elements.statusUpdateForm.hidden = false;
        elements.updateStatusBtn.textContent = updateButtonLabel;
        elements.updateStatusBtn.disabled = state.isLoading || !state.sessionToken;
        elements.reportList.innerHTML =
          '<div class="empty">Detail report menampilkan group yang dipilih lewat klik baris (bukan checkbox).</div>';
        return;
      }

      elements.selectedFingerprint.textContent = "-";
      elements.groupDetailContent.className = "empty";
      elements.groupDetailContent.textContent = "Pilih salah satu group untuk melihat detail report.";
      elements.statusUpdateForm.hidden = true;
      elements.reportList.innerHTML = '<div class="empty">Belum ada report untuk group ini.</div>';
      elements.updateStatusBtn.textContent = updateButtonLabel;
      elements.updateStatusBtn.disabled = true;
      return;
    }

    elements.selectedFingerprint.textContent =
      selectedCount > 0
        ? shortFingerprint(group.fingerprint || "-") + " | " + formatNumber(selectedCount) + " dipilih"
        : (group.fingerprint || "-");
    elements.groupStatusSelect.value = normalizeStatus(group.status);
    elements.groupStatusNote.value = "";
    elements.statusUpdateForm.hidden = false;
    elements.updateStatusBtn.textContent = updateButtonLabel;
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
        var tagsText = formatReportTags(report.tags);
        var contextText = formatReportContextPreview(report.context);
        var scopeText = formatReportScope(report);

        return (
          '<article class="report-item" title="Detail report error">' +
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
            '<p class="report-meta"><span>scope: ' + escapeHtml(scopeText) + "</span></p>" +
            '<p class="report-meta"><span>tags: ' + escapeHtml(tagsText) + "</span></p>" +
            '<p class="report-meta"><span>context: ' + escapeHtml(contextText) + "</span></p>" +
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
    renderOperationsSnapshot(data);
    renderGroupsTable(data);
    renderSelectedGroup(data);
  }

  function initializeFirebaseAuth() {
    var config = getRuntimeFirebaseConfig();
    var firebaseGlobal = window.firebase;
    if (!config || !firebaseGlobal || typeof firebaseGlobal.initializeApp !== "function") {
      return;
    }

    var app;
    if (firebaseGlobal.apps && firebaseGlobal.apps.length) {
      app = firebaseGlobal.app();
    } else {
      app = firebaseGlobal.initializeApp(config);
    }

    state.firebaseAuth = app.auth();
    state.firebaseAuth.onAuthStateChanged(function (user) {
      state.firebaseUser = user || null;
      updateDashboardIdentity();
    });
  }

  async function revokeSessionSilently() {
    if (!state.sessionToken) {
      return;
    }

    var endpoint = getRevokeSessionEndpoint();
    if (!endpoint) {
      clearSessionToken();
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

    clearSessionToken();
  }

  async function logoutSuperAdmin() {
    setLoading(true);
    try {
      await revokeSessionSilently();
      if (state.firebaseAuth && state.firebaseAuth.currentUser) {
        await state.firebaseAuth.signOut();
      }
    } catch (error) {
      // no-op
    } finally {
      setLoading(false);
      redirectToLogin();
    }
  }

  async function refreshData() {
    if (!state.sessionToken) {
      setStatus("Session tidak ditemukan. Mengarahkan ke login...", "warn");
      redirectToLogin();
      return;
    }

    var endpoint = getMonitorEndpoint();
    if (!endpoint) {
      setStatus("Konfigurasi Firebase belum lengkap. Cek projectId/functionsRegion.", "error");
      return;
    }

    setLoading(true);
    try {
      var body = await fetchMonitorData();
      state.data = body;
      state.authEmail =
        body && body.auth && typeof body.auth.email === "string"
          ? String(body.auth.email).trim()
          : state.authEmail;
      updateDashboardIdentity();
      setStatus("Data monitor berhasil diperbarui pada " + formatDateTime(Date.now()) + ".", "ok");
      renderAll();
    } catch (error) {
      var statusCode = Number(error && error.statusCode);
      if (statusCode === 401) {
        clearSessionToken();
        setStatus("Session tidak valid. Mengarahkan ke login...", "error");
        redirectToLogin();
      } else {
        setStatus(error && error.message ? error.message : "Gagal memuat data monitor.", "error");
      }
    } finally {
      setLoading(false);
    }
  }

  async function submitStatusUpdate(event) {
    event.preventDefault();

    var targetFingerprints = getStatusUpdateTargets();
    if (!targetFingerprints.length) {
      setStatus("Pilih minimal satu group terlebih dahulu.", "warn");
      return;
    }
    if (!state.sessionToken) {
      setStatus("Session super admin belum aktif.", "warn");
      redirectToLogin();
      return;
    }

    var endpoint = getStatusUpdateEndpoint();
    if (!endpoint) {
      setStatus("Endpoint update status tidak tersedia.", "error");
      return;
    }

    setLoading(true);
    try {
      var nextStatus = String(elements.groupStatusSelect.value || "").trim().toLowerCase();
      var noteText = String(elements.groupStatusNote.value || "").trim();
      var failureItems = [];

      for (var index = 0; index < targetFingerprints.length; index += 1) {
        var fingerprint = targetFingerprints[index];
        var payload = {
          fingerprint: fingerprint,
          status: nextStatus,
          note: noteText
        };
        try {
          var response = await fetch(endpoint, {
            method: "POST",
            headers: getHeaders(true),
            mode: "cors",
            body: JSON.stringify(payload)
          });
          await parseJsonResponse(response);
        } catch (error) {
          if (Number(error && error.statusCode) === 401) {
            throw error;
          }
          failureItems.push({
            fingerprint: fingerprint,
            message: error && error.message ? String(error.message) : "Gagal update"
          });
        }
      }

      if (!failureItems.length) {
        setStatus(
          "Status berhasil diperbarui untuk " + formatNumber(targetFingerprints.length) + " group.",
          "ok"
        );
      } else {
        var successCount = targetFingerprints.length - failureItems.length;
        var failedShort = failureItems
          .slice(0, 3)
          .map(function (item) {
            return shortFingerprint(item.fingerprint);
          })
          .join(", ");
        setStatus(
          "Update sebagian berhasil. Sukses " +
            formatNumber(successCount) +
            ", gagal " +
            formatNumber(failureItems.length) +
            (failedShort ? (" (" + failedShort + ")") : "") +
            ".",
          "warn"
        );
      }

      clearSelectedFingerprints();
      state.selectedFingerprint = "";
      await refreshData();
    } catch (error) {
      if (Number(error && error.statusCode) === 401) {
        clearSessionToken();
        setStatus("Session tidak valid. Mengarahkan ke login...", "error");
        redirectToLogin();
      } else {
        setStatus(error && error.message ? error.message : "Gagal update status group.", "error");
      }
    } finally {
      setLoading(false);
    }
  }

  function bindEvents() {
    elements.logoutBtn.addEventListener("click", function () {
      logoutSuperAdmin();
    });

    elements.opsTabBtn.addEventListener("click", function () {
      applyActiveTab("ops");
    });

    elements.errorTabBtn.addEventListener("click", function () {
      applyActiveTab("error");
    });

    elements.opsFilterForm.addEventListener("submit", function (event) {
      event.preventDefault();
      refreshData();
    });

    elements.filterForm.addEventListener("submit", function (event) {
      event.preventDefault();
      state.selectedFingerprint = "";
      clearSelectedFingerprints();
      refreshData();
    });

    elements.exportJsonBtn.addEventListener("click", function () {
      exportErrorReportJson();
    });

    elements.exportCsvBtn.addEventListener("click", function () {
      exportErrorReportCsv();
    });

    elements.groupsTableBody.addEventListener("click", function (event) {
      var selectBox = event.target.closest('input[data-role="group-select"]');
      if (selectBox) {
        var selectedFingerprint = String(selectBox.getAttribute("data-fingerprint") || "").trim();
        if (!selectedFingerprint) {
          return;
        }
        setFingerprintSelected(selectedFingerprint, Boolean(selectBox.checked));
        renderGroupsTable(state.data || {});
        renderSelectedGroup(state.data || {});
        setLoading(state.isLoading);
        return;
      }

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

    if (elements.groupSelectAllChk) {
      elements.groupSelectAllChk.addEventListener("change", function () {
        var data = state.data || {};
        var groups = data && data.groups && Array.isArray(data.groups.items) ? data.groups.items : [];
        var checked = Boolean(elements.groupSelectAllChk.checked);
        for (var index = 0; index < groups.length; index += 1) {
          var fingerprint = String(groups[index] && groups[index].fingerprint ? groups[index].fingerprint : "").trim();
          if (!fingerprint) {
            continue;
          }
          setFingerprintSelected(fingerprint, checked);
        }
        renderGroupsTable(state.data || {});
        renderSelectedGroup(state.data || {});
        setLoading(state.isLoading);
      });
    }

    elements.statusUpdateForm.addEventListener("submit", submitStatusUpdate);
  }

  function captureElements() {
    elements.opsTabBtn = byId("opsTabBtn");
    elements.errorTabBtn = byId("errorTabBtn");
    elements.opsTabPanel = byId("opsTabPanel");
    elements.errorTabPanel = byId("errorTabPanel");
    elements.dashboardIdentity = byId("dashboardIdentity");
    elements.logoutBtn = byId("logoutBtn");
    elements.statusBanner = byId("statusBanner");
    elements.opsFilterForm = byId("opsFilterForm");
    elements.opsHoursSelect = byId("opsHoursSelect");
    elements.opsStageSelect = byId("opsStageSelect");
    elements.opsPresenceSelect = byId("opsPresenceSelect");
    elements.opsSpinStatusSelect = byId("opsSpinStatusSelect");
    elements.opsSearchInput = byId("opsSearchInput");
    elements.opsApplyFilterBtn = byId("opsApplyFilterBtn");
    elements.filterForm = byId("filterForm");
    elements.hoursSelect = byId("hoursSelect");
    elements.statusSelect = byId("statusSelect");
    elements.severitySelect = byId("severitySelect");
    elements.sourceSelect = byId("sourceSelect");
    elements.searchInput = byId("searchInput");
    elements.applyFilterBtn = byId("applyFilterBtn");
    elements.exportJsonBtn = byId("exportJsonBtn");
    elements.exportCsvBtn = byId("exportCsvBtn");
    elements.kpiTotalReports = byId("kpiTotalReports");
    elements.kpiFingerprints = byId("kpiFingerprints");
    elements.kpiWindowReports = byId("kpiWindowReports");
    elements.kpiWindowText = byId("kpiWindowText");
    elements.kpiOpenGroups = byId("kpiOpenGroups");
    elements.hourlyChart = byId("hourlyChart");
    elements.chartMeta = byId("chartMeta");
    elements.opsGeneratedMeta = byId("opsGeneratedMeta");
    elements.opsKpiAdminActive = byId("opsKpiAdminActive");
    elements.opsKpiAdminMeta = byId("opsKpiAdminMeta");
    elements.opsKpiRoomsTotal = byId("opsKpiRoomsTotal");
    elements.opsKpiRoomsMeta = byId("opsKpiRoomsMeta");
    elements.opsKpiDisplayActive = byId("opsKpiDisplayActive");
    elements.opsKpiDisplayMeta = byId("opsKpiDisplayMeta");
    elements.opsKpiSpinsRecent = byId("opsKpiSpinsRecent");
    elements.opsKpiSpinsMeta = byId("opsKpiSpinsMeta");
    elements.opsRoomMeta = byId("opsRoomMeta");
    elements.opsRoomTableBody = byId("opsRoomTableBody");
    elements.opsSpinMeta = byId("opsSpinMeta");
    elements.opsSpinList = byId("opsSpinList");
    elements.opsFeedbackMeta = byId("opsFeedbackMeta");
    elements.opsFeedbackList = byId("opsFeedbackList");
    elements.groupCountMeta = byId("groupCountMeta");
    elements.groupSelectAllChk = byId("groupSelectAllChk");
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
    if (redirectToCanonicalAdminOriginIfNeeded()) {
      return;
    }
    captureElements();
    applyTooltips();
    bindEvents();
    applyActiveTab(state.activeTab);
    renderAll();
    loadSessionToken();
    initializeFirebaseAuth();

    if (!state.sessionToken) {
      setStatus("Session tidak ditemukan. Mengarahkan ke login...", "warn");
      redirectToLogin();
      return;
    }

    setStatus("Memuat dashboard...", "warn");
    refreshData();
    startAutoRefresh();

    window.addEventListener("beforeunload", function () {
      stopAutoRefresh();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
