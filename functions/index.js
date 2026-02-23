const admin = require("firebase-admin");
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
