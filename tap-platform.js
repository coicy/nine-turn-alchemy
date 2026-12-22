(() => {
  'use strict';

  const CLOUD_THROTTLE_MS = 60000;
  const VALID_SLOTS = [1, 2, 3];

  function getTap() {
    return (typeof tap !== 'undefined' && tap) ? tap : null;
  }

  function hasTapAd() {
    const t = getTap();
    return Boolean(t && typeof t.createRewardedVideoAd === 'function');
  }

  function hasTapFs() {
    const t = getTap();
    return Boolean(t && typeof t.getFileSystemManager === 'function' && t.env && t.env.USER_DATA_PATH);
  }

  function hasTapCloud() {
    const t = getTap();
    return Boolean(hasTapFs() && t && typeof t.getCloudSaveManager === 'function');
  }

  function normalizeSlot(slot) {
    const n = Number(slot);
    return (Number.isInteger(n) && n >= 1 && n <= 3) ? n : 1;
  }

  function slotFilePath(slot, suffix = '') {
    const t = getTap();
    const s = normalizeSlot(slot);
    return `${t.env.USER_DATA_PATH}/slot_${s}${suffix}.json`;
  }

  function archiveNameForSlot(slot) {
    return `slot_${normalizeSlot(slot)}`;
  }

  function isValidSaveObject(data) {
    return Boolean(
      data &&
      typeof data === 'object' &&
      data.version >= 1 &&
      data.version <= 4 &&
      Number.isInteger(data.day) &&
      Array.isArray(data.customers)
    );
  }

  function buildArchiveSummary(stateObj) {
    const day = Number.isInteger(stateObj && stateObj.day) ? stateObj.day : 1;
    const coins = Number.isFinite(stateObj && stateObj.coins) ? Math.floor(stateObj.coins) : 0;
    const rep = Number.isFinite(stateObj && stateObj.rep) ? Math.floor(stateObj.rep) : 5;
    return `Day ${day} - ${coins}c - Rep ${rep}`;
  }

  function estimatePlaytimeSeconds(stateObj) {
    const startedAt = Number(stateObj && stateObj.runMetrics && stateObj.runMetrics.startedAt);
    if (!Number.isFinite(startedAt) || startedAt <= 0) return 0;
    const finishedAt = Number(stateObj && stateObj.runMetrics && stateObj.runMetrics.finishedAt);
    const endMs = (Number.isFinite(finishedAt) && finishedAt >= startedAt) ? finishedAt : Date.now();
    return Math.max(0, Math.floor((endMs - startedAt) / 1000));
  }

  function extractArchiveList(res) {
    if (Array.isArray(res)) return res;
    if (!res || typeof res !== 'object') return [];
    if (Array.isArray(res.archiveList)) return res.archiveList;
    if (Array.isArray(res.archives)) return res.archives;
    if (Array.isArray(res.data)) return res.data;
    if (res.data && Array.isArray(res.data.archiveList)) return res.data.archiveList;
    return [];
  }

  function getArchiveUUID(entry) {
    if (!entry || typeof entry !== 'object') return '';
    return entry.uuid || entry.archiveUUID || '';
  }

  function getArchiveName(entry) {
    if (!entry || typeof entry !== 'object') return '';
    if (typeof entry.name === 'string') return entry.name;
    if (entry.archiveMetaData && typeof entry.archiveMetaData.name === 'string') {
      return entry.archiveMetaData.name;
    }
    return '';
  }

  // 把 TapTap 常见的 success/fail 回调或 Promise 风格接口统一包成 Promise
  function callTapAsync(fn, options = {}) {
    return new Promise((resolve, reject) => {
      if (typeof fn !== 'function') {
        reject(new Error('tap api unavailable'));
        return;
      }
      let settled = false;
      const done = (ok, val) => {
        if (settled) return;
        settled = true;
        if (ok) resolve(val);
        else reject(val);
      };
      try {
        const ret = fn({
          ...options,
          success: res => done(true, res),
          fail: err => done(false, err)
        });
        if (ret && typeof ret.then === 'function') {
          ret.then(res => done(true, res), err => done(false, err));
        }
      } catch (err) {
        done(false, err);
      }
    });
  }

  // =========================================================================
  // 1. 激励视频桥接（window.AlchemyAdBridge）
  // =========================================================================
  let rewardedVideoAd = null;
  let adListenersBound = false;
  let activeRequest = null;

  function settleActiveAd(result) {
    const req = activeRequest;
    if (!req || req.settled) return;
    req.settled = true;
    activeRequest = null;
    if (typeof req.callback === 'function') {
      try { req.callback(result); } catch (_) {}
    }
    req.resolve(result);
  }

  function ensureRewardedVideoAd() {
    const t = getTap();
    if (!t || typeof t.createRewardedVideoAd !== 'function') return null;
    if (!rewardedVideoAd) {
      const adUnitId = (typeof window !== 'undefined' && window.ALCHEMY_TAP_AD_UNIT_ID)
        ? String(window.ALCHEMY_TAP_AD_UNIT_ID).trim()
        : '';
      const opts = adUnitId ? { adUnitId } : {};
      rewardedVideoAd = t.createRewardedVideoAd(opts);
    }
    if (rewardedVideoAd && !adListenersBound) {
      adListenersBound = true;
      if (typeof rewardedVideoAd.onLoad === 'function') {
        rewardedVideoAd.onLoad(() => {});
      }
      if (typeof rewardedVideoAd.onError === 'function') {
        rewardedVideoAd.onError(err => {
          const code = Number(err && (err.errCode !== undefined ? err.errCode : err.errno));
          if (activeRequest && !activeRequest.retrying) {
            settleActiveAd({
              rewarded: false,
              reason: 'unavailable',
              mock: false,
              placement: activeRequest.placement,
              errCode: Number.isFinite(code) ? code : undefined
            });
          } else if (activeRequest && activeRequest.retrying) {
            activeRequest.lastErrCode = Number.isFinite(code) ? code : undefined;
          }
        });
      }
      if (typeof rewardedVideoAd.onClose === 'function') {
        rewardedVideoAd.onClose(res => {
          if (!activeRequest) return;
          const isEnded = Boolean(res && res.isEnded === true);
          if (isEnded) {
            settleActiveAd({
              rewarded: true,
              mock: false,
              placement: activeRequest.placement
            });
          } else {
            settleActiveAd({
              rewarded: false,
              reason: 'closed_early',
              mock: false,
              placement: activeRequest.placement
            });
          }
        });
      }
    }
    return rewardedVideoAd;
  }

  const adBridge = {
    get isMock() {
      return !hasTapAd();
    },
    showRewardedAd(placement, callback) {
      const place = String(placement || '');
      if (!hasTapAd()) {
        const result = { rewarded: true, mock: true, placement: place };
        if (typeof callback === 'function') {
          try { callback(result); } catch (_) {}
        }
        return Promise.resolve(result);
      }

      if (activeRequest) {
        const busyResult = { rewarded: false, reason: 'busy', mock: false, placement: place };
        if (typeof callback === 'function') {
          try { callback(busyResult); } catch (_) {}
        }
        return Promise.resolve(busyResult);
      }

      let ad = null;
      try {
        ad = ensureRewardedVideoAd();
      } catch (_) {
        ad = null;
      }
      if (!ad || typeof ad.show !== 'function') {
        const unavail = { rewarded: false, reason: 'unavailable', mock: false, placement: place };
        if (typeof callback === 'function') {
          try { callback(unavail); } catch (_) {}
        }
        return Promise.resolve(unavail);
      }

      return new Promise(resolve => {
        const req = { placement: place, callback, resolve, settled: false, retrying: false, lastErrCode: undefined };
        activeRequest = req;

        const failUnavailable = err => {
          const code = Number(err && (err.errCode !== undefined ? err.errCode : err.errno));
          const finalCode = Number.isFinite(code) ? code : req.lastErrCode;
          settleActiveAd({
            rewarded: false,
            reason: 'unavailable',
            mock: false,
            placement: place,
            errCode: finalCode
          });
        };

        try {
          const showRet = ad.show();
          if (showRet && typeof showRet.then === 'function') {
            showRet.catch(err => {
              if (req.settled) return;
              if (typeof ad.load !== 'function') {
                failUnavailable(err);
                return;
              }
              req.retrying = true;
              Promise.resolve()
                .then(() => ad.load())
                .then(() => {
                  if (req.settled) return null;
                  return ad.show();
                })
                .catch(retryErr => {
                  if (!req.settled) failUnavailable(retryErr);
                });
            });
          }
        } catch (err) {
          failUnavailable(err);
        }
      });
    }
  };

  // =========================================================================
  // 2. TapTap 双层存档（window.AlchemySavePlatform）
  // =========================================================================
  let lastCloudUploadAt = 0;
  let cloudDirty = false;
  let cloudSyncTimer = null;
  let pendingSyncSlot = 1;
  let pendingSyncState = null;

  function writeLocalMirror(slot, jsonText) {
    if (!hasTapFs()) return Promise.resolve(false);
    try {
      const fs = getTap().getFileSystemManager();
      return callTapAsync(opts => fs.writeFile(opts), {
        filePath: slotFilePath(slot),
        data: String(jsonText || ''),
        encoding: 'utf8'
      }).then(() => true, () => false);
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function readLocalMirror(slot) {
    if (!hasTapFs()) return Promise.resolve(null);
    try {
      const fs = getTap().getFileSystemManager();
      return callTapAsync(opts => fs.readFile(opts), {
        filePath: slotFilePath(slot),
        encoding: 'utf8'
      }).then(res => {
        if (typeof res === 'string') return res;
        if (res && typeof res.data === 'string') return res.data;
        return null;
      }, () => null);
    } catch (_) {
      return Promise.resolve(null);
    }
  }

  function removeLocalMirror(slot) {
    const s = normalizeSlot(slot);
    const tasks = [];
    if (hasTapFs()) {
      try {
        const fs = getTap().getFileSystemManager();
        if (typeof fs.unlink === 'function') {
          tasks.push(callTapAsync(opts => fs.unlink(opts), {
            filePath: slotFilePath(s)
          }).catch(() => null));
        }
      } catch (_) {}
    }
    if (hasTapCloud()) {
      try {
        const cloud = getTap().getCloudSaveManager();
        if (typeof cloud.getArchiveList === 'function' && typeof cloud.deleteArchive === 'function') {
          const targetName = archiveNameForSlot(s);
          tasks.push(
            callTapAsync(opts => cloud.getArchiveList(opts))
              .then(listRes => {
                const list = extractArchiveList(listRes);
                const existing = list.find(item => getArchiveName(item) === targetName);
                const uuid = getArchiveUUID(existing);
                if (!uuid) return null;
                return callTapAsync(opts => cloud.deleteArchive(opts), { archiveUUID: uuid }).catch(() => null);
              })
              .catch(() => null)
          );
        }
      } catch (_) {}
    }
    return Promise.all(tasks).then(() => true, () => false);
  }

  function performCloudUpload(slot, stateObj) {
    const s = normalizeSlot(slot);
    const t = getTap();
    const fs = t.getFileSystemManager();
    const cloud = t.getCloudSaveManager();
    const filePath = slotFilePath(s);
    const archiveName = archiveNameForSlot(s);
    const payload = JSON.stringify(stateObj);
    const meta = {
      name: archiveName,
      summary: buildArchiveSummary(stateObj),
      playtime: estimatePlaytimeSeconds(stateObj)
    };

    lastCloudUploadAt = Date.now();
    cloudDirty = false;
    if (cloudSyncTimer) {
      clearTimeout(cloudSyncTimer);
      cloudSyncTimer = null;
    }

    return callTapAsync(opts => fs.writeFile(opts), {
      filePath,
      data: payload,
      encoding: 'utf8'
    })
      .then(() => callTapAsync(opts => cloud.getArchiveList(opts)))
      .then(listRes => {
        const list = extractArchiveList(listRes);
        const existing = list.find(item => getArchiveName(item) === archiveName);
        const uuid = getArchiveUUID(existing);
        if (uuid) {
          return callTapAsync(opts => cloud.updateArchive(opts), {
            archiveUUID: uuid,
            archiveMetaData: meta,
            archiveFilePath: filePath
          }).then(() => ({ ok: true, mode: 'update', slot: s }));
        }
        return callTapAsync(opts => cloud.createArchive(opts), {
          archiveMetaData: meta,
          archiveFilePath: filePath
        }).then(() => ({ ok: true, mode: 'create', slot: s }));
      })
      .catch(err => {
        cloudDirty = true;
        return { ok: false, reason: 'upload_failed', error: String((err && err.errMsg) || err || '') };
      });
  }

  function requestCloudSync(slot, stateObj, options = {}) {
    const force = Boolean(options && options.force);
    const s = normalizeSlot(slot);
    if (!hasTapCloud()) {
      return Promise.resolve({ ok: false, reason: 'unavailable' });
    }
    if (!isValidSaveObject(stateObj)) {
      return Promise.resolve({ ok: false, reason: 'invalid_state' });
    }

    const now = Date.now();
    const elapsed = lastCloudUploadAt > 0 ? (now - lastCloudUploadAt) : CLOUD_THROTTLE_MS;
    if (elapsed < CLOUD_THROTTLE_MS) {
      const waitMs = Math.max(0, CLOUD_THROTTLE_MS - elapsed);
      const waitSec = Math.max(1, Math.ceil(waitMs / 1000));
      cloudDirty = true;
      pendingSyncSlot = s;
      pendingSyncState = stateObj;
      if (!cloudSyncTimer) {
        cloudSyncTimer = setTimeout(() => {
          cloudSyncTimer = null;
          if (cloudDirty && pendingSyncState && hasTapCloud()) {
            performCloudUpload(pendingSyncSlot, pendingSyncState);
          }
        }, waitMs);
        if (cloudSyncTimer && typeof cloudSyncTimer.unref === 'function') {
          cloudSyncTimer.unref();
        }
      }
      if (force) {
        return Promise.resolve({ ok: false, reason: 'throttled', waitSec });
      }
      return Promise.resolve({ ok: false, reason: 'deferred', waitSec });
    }

    return performCloudUpload(s, stateObj);
  }

  function downloadAndParseCloudSlot(cloud, fs, slot, entry) {
    const uuid = getArchiveUUID(entry);
    if (!uuid) return Promise.resolve(null);
    const tmpPath = slotFilePath(slot, '_cloud_tmp');
    return callTapAsync(opts => cloud.getArchiveData(opts), {
      archiveUUID: uuid,
      targetFilePath: tmpPath
    })
      .then(res => {
        if (res && typeof res.data === 'string') {
          return res.data;
        }
        return callTapAsync(opts => fs.readFile(opts), {
          filePath: tmpPath,
          encoding: 'utf8'
        }).then(readRes => (typeof readRes === 'string' ? readRes : (readRes && readRes.data) || null));
      })
      .then(text => {
        if (!text) return null;
        try {
          const parsed = JSON.parse(text);
          return isValidSaveObject(parsed) ? parsed : null;
        } catch (_) {
          return null;
        }
      })
      .catch(() => null);
  }

  function reconcileCloudSlots(getLocalSlotData) {
    if (!hasTapCloud()) return Promise.resolve([]);
    const t = getTap();
    const fs = t.getFileSystemManager();
    const cloud = t.getCloudSaveManager();

    return callTapAsync(opts => cloud.getArchiveList(opts))
      .then(listRes => {
        const list = extractArchiveList(listRes);
        const actions = [];
        return VALID_SLOTS.reduce((chain, slot) => {
          return chain.then(() => {
            const targetName = archiveNameForSlot(slot);
            const entry = list.find(item => getArchiveName(item) === targetName);
            if (!entry) return;
            return downloadAndParseCloudSlot(cloud, fs, slot, entry).then(cloudData => {
              if (!cloudData) return;
              const rawLocal = typeof getLocalSlotData === 'function' ? getLocalSlotData(slot) : null;
              const localData = isValidSaveObject(rawLocal) ? rawLocal : null;
              if (!localData) {
                actions.push({ slot, action: 'auto_restore', cloudData, localData: null });
                return;
              }
              const cloudDay = Number.isInteger(cloudData.day) ? cloudData.day : 1;
              const localDay = Number.isInteger(localData.day) ? localData.day : 1;
              if (Math.abs(cloudDay - localDay) > 1) {
                actions.push({ slot, action: 'conflict', cloudData, localData });
                return;
              }
              const cloudSavedAt = Number(cloudData.savedAt) || 0;
              const localSavedAt = Number(localData.savedAt) || 0;
              if (cloudSavedAt > localSavedAt) {
                actions.push({ slot, action: 'auto_restore', cloudData, localData });
              }
            });
          });
        }, Promise.resolve()).then(() => actions);
      })
      .catch(() => []);
  }

  window.AlchemyAdBridge = adBridge;
  window.AlchemySavePlatform = {
    CLOUD_THROTTLE_MS,
    hasTapFs,
    hasTapCloud,
    writeLocalMirror,
    readLocalMirror,
    removeLocalMirror,
    requestCloudSync,
    reconcileCloudSlots,
    getSyncState() {
      return {
        cloudDirty,
        lastCloudUploadAt,
        hasPendingTimer: Boolean(cloudSyncTimer)
      };
    }
  };
})();
