'use strict';

const PICK_HOLD_MS = 500;
const PICK_MOVE_TOL = 10;
const PIN_SIZE_CSS = 7;
const LOUPE_CSS = 140;
const LOUPE_OPTICAL_ZOOM = 4.5;
const HOVER_SNAP_THROTTLE_MS = 30;
const STEEL_DENSITY = 7.85e-6;

let scene, camera, renderer, controls;
const modelRoot = new THREE.Group();
const meshList = [];
let edgeLinesList = [], sharedEdgeMaterial = null;
let dirLight1, dirLight2, dirLight3, hemiLight, ambientLight;

const clipPlanes = {
  x: new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0),
  y: new THREE.Plane(new THREE.Vector3(0, -1, 0), 0),
  z: new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)
};
const clipActiveState = { x: false, y: false, z: false };
const clipInverts = { x: -1, y: -1, z: -1 };
const clipCoords = { x: null, y: null, z: null };
let currentCutAxis = 'z';
let vtsPersistTimer = null, vtsPersistBusy = false, vtsPersistQueued = false;
const modelBBox = new THREE.Box3();

const pointMarkersGroup = new THREE.Group();
let _pinTexture = null;
let measurePoints = [], pinMarkers = [], measureLine = null, measurePreviewLine = null;
let girthPoints = [], girthMarkers = [], girthLine = null;
let anglePoints = [], angleMarkers = [], angleLines = [];
let coordMarker = null;

let currentMode = 'view';
let isFrozen = false, isXRay = false, isDarkMode = true;
let xrayStage = 0, isAutoColorEnabled = false;
let navMode = 'orbit';
let pivotIndicatorPin = null, pivotIndicatorTimer = null;

let snapCursorEl = null, activeSnappedPoint = null, selectedColorDotHex = null;
let selectedObject = null, selectedLocalBox = null;
const selectedPartsSet = new Set();
const dimensionLinesGroup = new THREE.Group();

let currentScale = window.innerWidth >= 768 ? 1.25 : 1.0;
let activeProfile = localStorage.getItem('vt_viewer_profile') || 'PRO';
let currentLoadedFileName = 'model.vts';

let isInspectingLoupe = false, loupePendingUpdate = false;
let pickTimer = null, holdRingEl = null, ringTimer = null;
let pointerMovedBeyondTol = false, lastHoverSnapTs = 0;
const lastLoupePointer = { x: 0, y: 0 };
let pointerDownPos = { x: 0, y: 0, time: 0 };
const loupeSavedCamPos = new THREE.Vector3();
const loupeSavedTarget = new THREE.Vector3();
const loupeSavedUp = new THREE.Vector3(0, 0, 1);
let hasLoupeCamSnapshot = false;

let cadImportersPromise = null;

function setElText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function setElVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

function disposeObj3D(obj) {
  if (!obj) return;
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) {
    if (Array.isArray(obj.material)) obj.material.forEach(m => m && m.dispose());
    else obj.material.dispose();
  }
}

function ensureCadImportersLoaded() {
  if (window.CSL_CAD_IMPORTERS) return Promise.resolve(window.CSL_CAD_IMPORTERS);
  if (!cadImportersPromise) {
    cadImportersPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './cad-importers.js';
      s.onload = () => {
        if (window.CSL_CAD_IMPORTERS) resolve(window.CSL_CAD_IMPORTERS);
        else reject(new Error('cad-importers.js failed to initialize.'));
      };
      s.onerror = () => {
        cadImportersPromise = null;
        reject(new Error('Failed to load cad-importers.js'));
      };
      document.head.appendChild(s);
    });
  }
  return cadImportersPromise;
}

function getImporterContext() {
  return {
    modelRoot,
    meshList,
    getSelectedObject: () => selectedObject,
    getIsAutoColorEnabled: () => isAutoColorEnabled,
    getXrayStage: () => xrayStage,
    getCurrentLoadedFileName: () => currentLoadedFileName,
    clearModelScene,
    finalizeLoadedModel,
    applyAutoColorState,
    applyXrayStage,
    persistCurrentModelToVts,
    encodeModelToBinaryVTS,
    saveModelToStorage,
    handleInspectClick,
    getVtsCore,
    showLoader,
    hideLoader
  };
}

// ── Free 360° Screen-Space Quaternion CAD Controller (Zero Pole Lock + Unlimited Zoom) ──
function createFreeCadControls(cam, dom) {
  const target = new THREE.Vector3();
  const state = {
    enabled: true,
    enableDamping: true,
    dampingFactor: 0.14,
    rotateSpeed: 0.85,
    zoomSpeed: 1.0,
    panSpeed: 1.0,
    mode: 'orbit',
    target
  };

  let velRotX = 0, velRotY = 0;
  const activePointers = new Map();
  let lastPinchDist = 0;
  let lastPinchMid = null;
  let isRightPanning = false;

  const _offset = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _qX = new THREE.Quaternion();
  const _qY = new THREE.Quaternion();
  const _q = new THREE.Quaternion();
  const _panVec = new THREE.Vector3();

  function getModelDiag() {
    if (!modelBBox.isEmpty()) {
      const d = modelBBox.getSize(new THREE.Vector3()).length();
      if (d > 0) return d;
    }
    return 5000;
  }

  function applyRotationDelta(dx, dy) {
    const h = Math.max(dom.clientHeight || window.innerHeight || 600, 200);
    const speed = Math.abs(state.rotateSpeed || 0.85);
    const scale = (Math.PI * 1.45 * speed) / h;

    if (state.mode === 'look') {
      _offset.subVectors(target, cam.position);
      const dist = Math.max(_offset.length(), 10);
      _fwd.copy(_offset).divideScalar(dist);
      _up.copy(cam.up).normalize();
      _right.crossVectors(_fwd, _up);
      if (_right.lengthSq() < 1e-8) _right.set(1, 0, 0);
      else _right.normalize();
      _up.crossVectors(_right, _fwd).normalize();

      const ax = dx * scale * 0.55;
      const ay = dy * scale * 0.55;
      _qX.setFromAxisAngle(_up, ax);
      _qY.setFromAxisAngle(_right, ay);
      _q.multiplyQuaternions(_qX, _qY);

      _offset.applyQuaternion(_q);
      cam.up.copy(_up).applyQuaternion(_q).normalize();
      target.copy(cam.position).add(_offset);
      cam.lookAt(target);
      return;
    }

    _offset.subVectors(cam.position, target);
    const dist = _offset.length();
    if (dist < 1e-5) return;

    _fwd.copy(_offset).negate().divideScalar(dist);
    _up.copy(cam.up).normalize();
    _right.crossVectors(_fwd, _up);
    if (_right.lengthSq() < 1e-8) {
      _right.set(1, 0, 0);
      if (Math.abs(_right.dot(_fwd)) > 0.9) _right.set(0, 1, 0);
      _right.crossVectors(_fwd, _right).normalize();
    } else {
      _right.normalize();
    }
    _up.crossVectors(_right, _fwd).normalize();

    // Drag right (dx > 0) -> front of unit turns RIGHT; Drag down (dy > 0) -> turns DOWN
    const ax = -dx * scale;
    const ay = -dy * scale;
    _qX.setFromAxisAngle(_up, ax);
    _qY.setFromAxisAngle(_right, ay);
    _q.multiplyQuaternions(_qX, _qY);

    _offset.applyQuaternion(_q);
    cam.up.copy(_up).applyQuaternion(_q).normalize();
    cam.position.copy(target).add(_offset);
    cam.lookAt(target);
  }

  function applyPanDelta(dx, dy) {
    const diag = getModelDiag();
    _offset.subVectors(cam.position, target);
    const dist = Math.max(_offset.length(), Math.max(diag * 0.015, 50));

    _fwd.subVectors(target, cam.position);
    if (_fwd.lengthSq() < 1e-8) _fwd.set(0, 1, 0);
    else _fwd.normalize();

    _up.copy(cam.up).normalize();
    _right.crossVectors(_fwd, _up);
    if (_right.lengthSq() < 1e-8) _right.set(1, 0, 0);
    else _right.normalize();
    _up.crossVectors(_right, _fwd).normalize();

    const h = Math.max(dom.clientHeight || window.innerHeight || 600, 200);
    const halfFovRad = THREE.MathUtils.degToRad(cam.fov * 0.5);
    const worldPerPx = (2 * dist * Math.tan(halfFovRad) / h) * state.panSpeed;

    _panVec.set(0, 0, 0)
      .addScaledVector(_right, -dx * worldPerPx)
      .addScaledVector(_up, dy * worldPerPx);

    cam.position.add(_panVec);
    target.add(_panVec);
  }

  function updateNearFar() {
    const diag = getModelDiag();
    const dist = cam.position.distanceTo(target);
    const nextNear = Math.max(0.5, Math.min(dist * 0.015, diag * 0.0008, 12));
    const nextFar = Math.max(diag * 25, dist * 12, 200000);
    if (Math.abs(cam.near - nextNear) > nextNear * 0.15 || Math.abs(cam.far - nextFar) > nextFar * 0.2) {
      cam.near = nextNear;
      cam.far = nextFar;
      cam.updateProjectionMatrix();
    }
  }

  function applyZoomFactor(scaleFactor) {
    if (!isFinite(scaleFactor) || scaleFactor <= 0) return;
    const diag = getModelDiag();
    const pushThreshold = Math.max(diag * 0.012, 30);
    const maxDist = Math.max(diag * 14, 250000);

    _offset.subVectors(cam.position, target);
    const dist = _offset.length();
    if (dist < 1e-6) return;

    _fwd.copy(_offset).negate().divideScalar(dist);

    if (scaleFactor < 1) {
      if (state.mode === 'look') {
        const step = (1 - scaleFactor) * Math.max(diag * 0.08, 120);
        cam.position.addScaledVector(_fwd, step);
        target.addScaledVector(_fwd, step);
      } else {
        const nextDist = dist * scaleFactor;
        if (nextDist >= pushThreshold) {
          _offset.multiplyScalar(scaleFactor);
          cam.position.copy(target).add(_offset);
        } else {
          const remainPush = (pushThreshold - nextDist) + (1 - scaleFactor) * Math.max(pushThreshold * 0.65, 25);
          _offset.setLength(pushThreshold);
          target.addScaledVector(_fwd, remainPush);
          cam.position.copy(target).add(_offset);
        }
      }
    } else {
      if (state.mode === 'look') {
        const step = (scaleFactor - 1) * Math.max(diag * 0.08, 120);
        cam.position.addScaledVector(_fwd, -step);
        target.addScaledVector(_fwd, -step);
      } else {
        const nextDist = Math.min(dist * scaleFactor, maxDist);
        _offset.setLength(nextDist);
        cam.position.copy(target).add(_offset);
      }
    }

    updateNearFar();
  }

  function stopMomentum() {
    velRotX = 0;
    velRotY = 0;
  }

  function getTwoPointerMetrics() {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return null;
    const p0 = pts[0], p1 = pts[1];
    return {
      dist: Math.hypot(p1.x - p0.x, p1.y - p0.y),
      midX: (p0.x + p1.x) * 0.5,
      midY: (p0.y + p1.y) * 0.5
    };
  }

  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  dom.addEventListener('pointerdown', (e) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, type: e.pointerType });
    stopMomentum();

    if (activePointers.size === 1) {
      isRightPanning = (e.pointerType === 'mouse' && (e.button === 2 || e.button === 1));
      lastPinchDist = 0;
      lastPinchMid = null;
    } else if (activePointers.size >= 2) {
      cancelPickTimer();
      isRightPanning = false;
      const m = getTwoPointerMetrics();
      if (m) {
        lastPinchDist = m.dist;
        lastPinchMid = { x: m.midX, y: m.midY };
      }
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    const rec = activePointers.get(e.pointerId);
    const prevX = rec.x, prevY = rec.y;
    rec.x = e.clientX;
    rec.y = e.clientY;

    if (!state.enabled) return;

    if (activePointers.size === 1) {
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;

      if (isRightPanning || e.shiftKey) {
        applyPanDelta(dx, dy);
      } else {
        applyRotationDelta(dx, dy);
        velRotX = dx;
        velRotY = dy;
      }
    } else if (activePointers.size >= 2) {
      const m = getTwoPointerMetrics();
      if (!m) return;

      if (lastPinchMid) {
        const panDx = m.midX - lastPinchMid.x;
        const panDy = m.midY - lastPinchMid.y;
        if (Math.abs(panDx) > 0.05 || Math.abs(panDy) > 0.05) {
          applyPanDelta(panDx, panDy);
        }
      }

      if (lastPinchDist > 8 && m.dist > 8) {
        const ratio = Math.pow(lastPinchDist / m.dist, state.zoomSpeed);
        if (Math.abs(ratio - 1) > 0.001) {
          applyZoomFactor(THREE.MathUtils.clamp(ratio, 0.72, 1.38));
        }
      }

      lastPinchDist = m.dist;
      lastPinchMid = { x: m.midX, y: m.midY };
    }
  });

  function onPointerEnd(e) {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1) {
      lastPinchDist = 0;
      lastPinchMid = null;
      stopMomentum();
    } else if (activePointers.size === 0) {
      lastPinchDist = 0;
      lastPinchMid = null;
      isRightPanning = false;
    }
  }

  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);

  dom.addEventListener('wheel', (e) => {
    if (!state.enabled) return;
    e.preventDefault();
    stopMomentum();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 24;
    else if (e.deltaMode === 2) dy *= 300;
    const clamped = THREE.MathUtils.clamp(dy, -220, 220);
    const factor = Math.pow(1.0016, clamped * state.zoomSpeed);
    applyZoomFactor(factor);
  }, { passive: false });

  state.update = () => {
    if (state.enabled && state.enableDamping && activePointers.size === 0) {
      if (Math.abs(velRotX) > 0.08 || Math.abs(velRotY) > 0.08) {
        applyRotationDelta(velRotX, velRotY);
        const decay = 1 - Math.min(Math.max(state.dampingFactor, 0.02), 0.5);
        velRotX *= decay;
        velRotY *= decay;
      } else {
        velRotX = 0;
        velRotY = 0;
      }
    }
    cam.lookAt(target);
    updateNearFar();
  };

  state.stopMomentum = stopMomentum;
  state.saveState = stopMomentum;
  state.reset = stopMomentum;
  return state;
}

// ── IndexedDB (Case-Insensitive Deduplicated Storage) & Embedded .VTS2 ViewState ──
const DB_NAME = 'VTSoft_3DM_Storage';
const DB_VERSION = 3;
const STORE_NAME = 'models';
let db = null, dbAvailable = false;

function getNormalizedVtsName(name) {
  return String(name || 'model.vts').trim().toLowerCase().replace(/\.[^/.]+$/, '') + '.vts';
}

function collectCurrentViewState() {
  const hasCut = clipActiveState.x || clipActiveState.y || clipActiveState.z;
  const st = {};
  if (isAutoColorEnabled) st.autoColor = true;
  if (hasCut) {
    st.sectionCut = {
      currentCutAxis,
      active: { x: clipActiveState.x, y: clipActiveState.y, z: clipActiveState.z },
      inverts: { x: clipInverts.x, y: clipInverts.y, z: clipInverts.z },
      coords: { x: clipCoords.x, y: clipCoords.y, z: clipCoords.z }
    };
  }
  return Object.keys(st).length > 0 ? st : null;
}

function applySectionCutStateObj(sc) {
  if (!sc || !sc.active || modelBBox.isEmpty()) return;
  ['x', 'y', 'z'].forEach((axis) => {
    clipInverts[axis] = (sc.inverts && sc.inverts[axis] === 1) ? 1 : -1;
    if (sc.active[axis] && typeof sc.coords?.[axis] === 'number' && isFinite(sc.coords[axis])) {
      clipActiveState[axis] = true;
      clipCoords[axis] = sc.coords[axis];
      const inv = clipInverts[axis];
      if (axis === 'x') clipPlanes.x.normal.set(inv, 0, 0);
      else if (axis === 'y') clipPlanes.y.normal.set(0, inv, 0);
      else clipPlanes.z.normal.set(0, 0, inv);
      clipPlanes[axis].constant = (inv < 0) ? sc.coords[axis] : -sc.coords[axis];
    }
  });

  if (clipActiveState.x || clipActiveState.y || clipActiveState.z) applyCompoundClippingPlanes();
  if (sc.currentCutAxis && ['x', 'y', 'z'].includes(sc.currentCutAxis)) currentCutAxis = sc.currentCutAxis;
  syncSectionCutUI(currentCutAxis);
}

function persistCurrentModelToVts(delayMs = 120) {
  if (!currentLoadedFileName || meshList.length === 0) return;
  if (vtsPersistTimer) { clearTimeout(vtsPersistTimer); vtsPersistTimer = null; }

  const runPersist = async () => {
    if (vtsPersistBusy) { vtsPersistQueued = true; return; }
    vtsPersistBusy = true;
    try {
      const buf = encodeModelToBinaryVTS();
      if (buf) await saveModelToStorage(currentLoadedFileName, buf);
    } catch (e) {
    } finally {
      vtsPersistBusy = false;
      if (vtsPersistQueued) { vtsPersistQueued = false; runPersist(); }
    }
  };

  if (delayMs <= 0) runPersist();
  else vtsPersistTimer = setTimeout(runPersist, delayMs);
}

function initDB() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const dbInstance = e.target.result;
        if (!dbInstance.objectStoreNames.contains(STORE_NAME)) {
          const store = dbInstance.createObjectStore(STORE_NAME, { keyPath: 'name' });
          store.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };
      req.onsuccess = async (e) => {
        db = e.target.result;
        dbAvailable = true;
        await deduplicateRecentModelsInDB();
        resolve(db);
      };
      req.onerror = (e) => { dbAvailable = false; reject(e.target.error || e); };
    } catch (err) { dbAvailable = false; reject(err); }
  });
}

function deduplicateRecentModelsInDB() {
  if (!dbAvailable) return Promise.resolve();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        const groups = new Map();
        let needsWork = false;

        all.forEach((rec) => {
          if (!rec || !rec.name) return;
          const norm = getNormalizedVtsName(rec.name);
          if (rec.name !== norm) needsWork = true;
          const prev = groups.get(norm);
          if (!prev) {
            groups.set(norm, { best: rec, keys: [rec.name] });
          } else {
            needsWork = true;
            prev.keys.push(rec.name);
            if ((rec.timestamp || 0) >= (prev.best.timestamp || 0)) prev.best = rec;
          }
        });

        if (!needsWork) return;
        groups.forEach((grp, normName) => {
          grp.keys.forEach((oldKey) => { if (oldKey !== normName) store.delete(oldKey); });
          store.put({
            name: normName,
            buffer: grp.best.buffer,
            size: grp.best.size || ((grp.best.buffer ? grp.best.buffer.byteLength : 0) / (1024 * 1024)).toFixed(2) + ' MB',
            timestamp: grp.best.timestamp || Date.now()
          });
        });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (e) { resolve(); }
  });
}

async function saveModelToStorage(name, buffer) {
  if (!dbAvailable || !buffer) return;
  const vtsName = getNormalizedVtsName(name);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        (keysReq.result || []).forEach((k) => {
          if (getNormalizedVtsName(k) === vtsName && k !== vtsName) store.delete(k);
        });
        store.put({
          name: vtsName,
          buffer,
          size: (buffer.byteLength / (1024 * 1024)).toFixed(2) + ' MB',
          timestamp: Date.now()
        });
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

async function getAllRecentModels() {
  if (!dbAvailable) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.timestamp - a.timestamp));
      req.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

async function deleteModelFromStorage(name) {
  const normName = getNormalizedVtsName(name);
  if (!dbAvailable) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        (keysReq.result || []).forEach((k) => {
          if (k === name || getNormalizedVtsName(k) === normName) store.delete(k);
        });
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

function getVtsCore() {
  if (typeof window.VTS_SECURITY_CORE === 'undefined') {
    throw new Error('vts-core.js module not loaded.');
  }
  window.VTS_SECURITY_CORE.authorize('VT@SOFT_CSL_3D_VIEWER');
  return window.VTS_SECURITY_CORE;
}

function encodeModelToBinaryVTS() {
  return getVtsCore().encode(meshList, collectCurrentViewState());
}

function finalizeLoadedModel(embeddedViewState = null) {
  calibrateModelView();
  applyCurrentProfileToMeshes();

  if (embeddedViewState) {
    if (embeddedViewState.autoColor) {
      isAutoColorEnabled = true;
      updateAutoColorButtonUI();
    }
    if (embeddedViewState.sectionCut) {
      applySectionCutStateObj(embeddedViewState.sectionCut);
    }
  }

  populateColorPalette();
}

function loadBinaryVTSBuffer(buffer) {
  const parts = getVtsCore().decode(buffer);
  clearModelScene();

  parts.forEach((p) => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(p.floatData, 3));

    let obj3d;
    if (p.isLineSegments) {
      obj3d = new THREE.LineSegments(geom, new THREE.LineBasicMaterial({ color: p.color, linewidth: 1 }));
    } else {
      geom.computeVertexNormals();
      obj3d = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
        color: p.color, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
      }));
    }

    const hiddenFlag = Boolean(p.isHidden);
    obj3d.visible = !hiddenFlag;
    obj3d.userData = {
      name: p.name,
      layerName: p.layer,
      cogWeight: p.cogWeight,
      cogThickness: p.cogThickness || '',
      cogDesc: p.cogDesc,
      originalColor: p.color,
      trueOriginalColor: (typeof p.trueOriginalColor === 'number') ? p.trueOriginalColor : p.color,
      _userHidden: hiddenFlag
    };

    modelRoot.add(obj3d);
    meshList.push(obj3d);
  });

  finalizeLoadedModel(parts.viewState || null);
}

function initThree() {
  const container = document.getElementById('viewport');
  snapCursorEl = document.getElementById('snap-cursor');

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 2, 500000);
  camera.up.set(0, 0, 1);
  camera.position.set(4000, -4000, 3000);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (THREE.sRGBEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.localClippingEnabled = true;
  container.appendChild(renderer.domElement);

  controls = createFreeCadControls(camera, renderer.domElement);

  ambientLight = new THREE.AmbientLight(0xffffff, 0.28);
  scene.add(ambientLight);

  hemiLight = new THREE.HemisphereLight(0xffffff, 0x1e293b, 0.34);
  hemiLight.position.set(0, 0, 5000);
  scene.add(hemiLight);

  dirLight1 = new THREE.DirectionalLight(0xffffff, 1.15);
  dirLight1.position.set(6000, -5000, 7500);
  scene.add(dirLight1);

  dirLight2 = new THREE.DirectionalLight(0xcbd5e1, 0.45);
  dirLight2.position.set(-6500, 5500, 2000);
  scene.add(dirLight2);

  dirLight3 = new THREE.DirectionalLight(0x64748b, 0.22);
  dirLight3.position.set(0, 0, -8000);
  scene.add(dirLight3);

  scene.add(modelRoot);
  scene.add(dimensionLinesGroup);
  scene.add(pointMarkersGroup);

  window.addEventListener('resize', onWindowResize);
  window.addEventListener('orientationchange', () => setTimeout(onWindowResize, 100));
  animate();
}

function updateZoomAdaptiveEdges() {
  if (!sharedEdgeMaterial || edgeLinesList.length === 0) return;

  if (activeProfile !== 'PRO' || modelBBox.isEmpty()) {
    if (sharedEdgeMaterial.visible) sharedEdgeMaterial.visible = false;
    return;
  }

  const modelDiag = modelBBox.getSize(new THREE.Vector3()).length();
  if (modelDiag <= 0) return;

  const camDist = camera.position.distanceTo(controls.target);
  const ratio = camDist / modelDiag;

  if (ratio > 0.55) {
    if (sharedEdgeMaterial.visible) sharedEdgeMaterial.visible = false;
  } else {
    if (!sharedEdgeMaterial.visible) sharedEdgeMaterial.visible = true;
    const t = Math.min(1, (0.55 - ratio) / 0.30);
    sharedEdgeMaterial.opacity = +(0.08 + t * 0.22).toFixed(3);
  }
}

function animate() {
  requestAnimationFrame(animate);
  if (controls && controls.enabled && !isInspectingLoupe) controls.update();
  updateZoomAdaptiveEdges();
  updatePinSizes();
  if (renderer && scene && camera) renderer.render(scene, camera);
}

function onWindowResize() {
  if (!camera || !renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function clearModelScene() {
  if (vtsPersistTimer) { clearTimeout(vtsPersistTimer); vtsPersistTimer = null; }
  edgeLinesList.forEach(line => { if (line.geometry) line.geometry.dispose(); });
  edgeLinesList = [];

  while (modelRoot.children.length > 0) {
    const child = modelRoot.children[0];
    if (child.userData) child.userData._sharpSnapCache = null;
    disposeObj3D(child);
    modelRoot.remove(child);
  }
  meshList.length = 0;
  selectedPartsSet.clear();
  isAutoColorEnabled = false;
  xrayStage = 0;
  isXRay = false;
  const btnXrayReset = document.getElementById('btn-toggle-xray');
  if (btnXrayReset) {
    btnXrayReset.innerText = 'MODE';
    btnXrayReset.classList.remove('active-xray');
  }
  updateAutoColorButtonUI();
  clearMeasurements();
  clearGirthMeasurement();
  clearCoordinatePoint();
  clearAngleMeasurement();
  clearDimensionHelper();
  resetAllClippingPlanes(false);
  selectedObject = null;
  selectedLocalBox = null;
  const banner = document.getElementById('cog-prompt-banner');
  if (banner) banner.style.display = 'none';
}

function extractTrueFeatureEdges(geometry, thresholdDeg = 28) {
  const pos = geometry && geometry.attributes && geometry.attributes.position;
  if (!pos || pos.count < 3) return { edges: new Float32Array(0), corners: new Float32Array(0) };

  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const diag = geometry.boundingBox ? geometry.boundingBox.getSize(new THREE.Vector3()).length() : 1000;
  const tol = Math.max(diag * 2e-5, 1e-4);
  const invTol = 1 / tol;
  const cosThresh = Math.cos(THREE.MathUtils.degToRad(thresholdDeg));

  const idx = geometry.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

  const vertMap = new Map();
  const ux = [], uy = [], uz = [];
  const getVid = (i) => {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${Math.round(x * invTol)}_${Math.round(y * invTol)}_${Math.round(z * invTol)}`;
    let id = vertMap.get(key);
    if (id === undefined) {
      id = ux.length;
      vertMap.set(key, id);
      ux.push(x); uy.push(y); uz.push(z);
    }
    return id;
  };

  const STRIDE = 16777216;
  const edgeMap = new Map();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

    const a = getVid(i0), b = getVid(i1), c = getVid(i2);
    if (a === b || b === c || c === a) continue;

    const e1x = ux[b] - ux[a], e1y = uy[b] - uy[a], e1z = uz[b] - uz[a];
    const e2x = ux[c] - ux[a], e2y = uy[c] - uy[a], e2z = uz[c] - uz[a];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const lenSq = nx * nx + ny * ny + nz * nz;
    if (lenSq < 1e-12) continue;
    const invLen = 1 / Math.sqrt(lenSq);
    nx *= invLen; ny *= invLen; nz *= invLen;

    const triEdges = [[a, b], [b, c], [c, a]];
    for (let k = 0; k < 3; k++) {
      const p = triEdges[k][0], q = triEdges[k][1];
      const u = p < q ? p : q;
      const v = p < q ? q : p;
      const eKey = u * STRIDE + v;
      const rec = edgeMap.get(eKey);
      if (!rec) {
        edgeMap.set(eKey, { u, v, nx, ny, nz, count: 1, isSharp: false });
      } else {
        rec.count++;
        if (!rec.isSharp) {
          const absDot = Math.abs(rec.nx * nx + rec.ny * ny + rec.nz * nz);
          if (absDot <= cosThresh) rec.isSharp = true;
        }
      }
    }
  }

  const edgeCoords = [];
  const adjDirs = new Map();
  const pushAdj = (vid, dx, dy, dz) => {
    let arr = adjDirs.get(vid);
    if (!arr) { arr = []; adjDirs.set(vid, arr); }
    arr.push(dx, dy, dz);
  };

  edgeMap.forEach((rec) => {
    if (rec.count === 1 || rec.isSharp) {
      const ax = ux[rec.u], ay = uy[rec.u], az = uz[rec.u];
      const bx = ux[rec.v], by = uy[rec.v], bz = uz[rec.v];
      edgeCoords.push(ax, ay, az, bx, by, bz);

      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const l = Math.hypot(dx, dy, dz);
      if (l > 1e-8) {
        const inv = 1 / l;
        pushAdj(rec.u, dx * inv, dy * inv, dz * inv);
        pushAdj(rec.v, -dx * inv, -dy * inv, -dz * inv);
      }
    }
  });

  const cornerCoords = [];
  adjDirs.forEach((dirs, vid) => {
    const deg = dirs.length / 3;
    let isCorner = (deg !== 2);
    if (deg === 2) {
      const dot = Math.abs(dirs[0] * dirs[3] + dirs[1] * dirs[4] + dirs[2] * dirs[5]);
      if (dot < 0.996) isCorner = true;
    }
    if (isCorner) cornerCoords.push(ux[vid], uy[vid], uz[vid]);
  });

  return { edges: new Float32Array(edgeCoords), corners: new Float32Array(cornerCoords) };
}

function buildPartEdgeLines() {
  edgeLinesList.forEach(line => {
    if (line.parent) line.parent.remove(line);
    if (line.geometry) line.geometry.dispose();
  });
  edgeLinesList = [];

  if (!sharedEdgeMaterial) {
    sharedEdgeMaterial = new THREE.LineBasicMaterial({
      color: isDarkMode ? 0x94a3b8 : 0x0f172a,
      transparent: true,
      opacity: 0.24
    });
  } else {
    sharedEdgeMaterial.color.setHex(isDarkMode ? 0x94a3b8 : 0x0f172a);
  }
  sharedEdgeMaterial.clippingPlanes = [];
  sharedEdgeMaterial.visible = false;
  sharedEdgeMaterial.needsUpdate = true;

  meshList.forEach(m => {
    if (!m.isMesh || !m.geometry) return;
    const pos = m.geometry.attributes.position;
    if (!pos || pos.count > 120000) return;

    const feat = extractTrueFeatureEdges(m.geometry, 30);
    m.userData._sharpSnapCache = feat;
    if (feat.edges.length < 6) return;

    const edgesGeom = new THREE.BufferGeometry();
    edgesGeom.setAttribute('position', new THREE.BufferAttribute(feat.edges, 3));
    const line = new THREE.LineSegments(edgesGeom, sharedEdgeMaterial);
    m.add(line);
    edgeLinesList.push(line);
  });
}

function calibrateModelView() {
  modelBBox.setFromObject(modelRoot);
  controls.target.copy(modelBBox.getCenter(new THREE.Vector3()));
  buildPartEdgeLines();
  setCameraView('iso');
  hideLoader();
}

function applyAutoColorState(enable, persist = true) {
  isAutoColorEnabled = getVtsCore().applyAutoColor(meshList, enable);
  updateAutoColorButtonUI();
  populateColorPalette();
  if (persist) persistCurrentModelToVts(80);
}

function updateAutoColorButtonUI() {
  const btn = document.getElementById('btn-auto-color-toggle');
  if (!btn) return;
  if (isAutoColorEnabled) {
    btn.classList.add('is-on');
    btn.innerHTML = `<span class="ac-dot"></span><span>Auto Color: ON</span>`;
  } else {
    btn.classList.remove('is-on');
    btn.innerHTML = `<span class="ac-dot"></span><span>Auto Color: OFF</span>`;
  }
}

function showTemporaryPivotPin(worldPos) {
  if (pivotIndicatorPin) { pointMarkersGroup.remove(pivotIndicatorPin); disposeObj3D(pivotIndicatorPin); pivotIndicatorPin = null; }
  if (pivotIndicatorTimer) clearTimeout(pivotIndicatorTimer);

  pivotIndicatorPin = createScreenSpacePin(worldPos, 0x10b981);
  pivotIndicatorTimer = setTimeout(() => {
    if (pivotIndicatorPin) { pointMarkersGroup.remove(pivotIndicatorPin); disposeObj3D(pivotIndicatorPin); pivotIndicatorPin = null; }
  }, 1200);
}

function findCenterScreenHitPoint() {
  const visibleMeshes = meshList.filter(m => m.visible);
  if (visibleMeshes.length === 0) return null;

  const raycaster = new THREE.Raycaster();
  const sampleCoords = [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]];
  for (let i = 0; i < sampleCoords.length; i++) {
    raycaster.setFromCamera(new THREE.Vector2(sampleCoords[i][0], sampleCoords[i][1]), camera);
    const hits = raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0) return hits[0].point.clone();
  }
  return null;
}

function setNavigationMode(mode) {
  navMode = mode;
  controls.mode = mode;
  controls.stopMomentum();
  const btnNav = document.getElementById('btn-freeze-orbit');

  if (mode === 'orbit') {
    controls.rotateSpeed = 0.85;
    if (!modelBBox.isEmpty()) controls.target.copy(modelBBox.getCenter(new THREE.Vector3()));
    if (btnNav) { btnNav.innerText = 'ORBIT'; btnNav.classList.remove('active-freeze', 'active-xray'); }
  } else if (mode === 'pivot') {
    controls.rotateSpeed = 0.85;
    const hitPt = findCenterScreenHitPoint();
    if (hitPt) { controls.target.copy(hitPt); showTemporaryPivotPin(hitPt); }
    else {
      const fwd = new THREE.Vector3();
      camera.getWorldDirection(fwd);
      controls.target.copy(camera.position).addScaledVector(fwd, 1500);
    }
    if (btnNav) { btnNav.innerText = 'PIVOT'; btnNav.classList.remove('active-freeze'); btnNav.classList.add('active-xray'); }
  } else if (mode === 'look') {
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    controls.target.copy(camera.position).addScaledVector(fwd, 200);
    controls.rotateSpeed = 0.85;
    if (btnNav) { btnNav.innerText = 'LOOK'; btnNav.classList.remove('active-xray'); btnNav.classList.add('active-freeze'); }
  }

  controls.update();
  updateControlsLockState();
}

function setCameraView(preset) {
  const bbox = new THREE.Box3().setFromObject(modelRoot);
  if (bbox.isEmpty()) return;

  controls.stopMomentum();

  if (navMode !== 'orbit') {
    navMode = 'orbit';
    controls.mode = 'orbit';
    controls.rotateSpeed = 0.85;
    const btnNav = document.getElementById('btn-freeze-orbit');
    if (btnNav) { btnNav.innerText = 'ORBIT'; btnNav.classList.remove('active-freeze', 'active-xray'); }
  }

  const center = bbox.getCenter(new THREE.Vector3());
  const size = bbox.getSize(new THREE.Vector3());
  const d = (Math.max(size.x, size.y, size.z) || 1000) * 1.8;

  controls.target.copy(center);

  if (preset === 'top') { camera.position.set(center.x, center.y, center.z + d); camera.up.set(0, 1, 0); }
  else if (preset === 'side') { camera.position.set(center.x, center.y - d, center.z); camera.up.set(0, 0, 1); }
  else if (preset === 'front') { camera.position.set(center.x + d, center.y, center.z); camera.up.set(0, 0, 1); }
  else if (preset === 'iso') { camera.up.set(0, 0, 1); camera.position.set(center.x + d * 0.85, center.y - d * 0.85, center.z + d * 0.75); }

  camera.lookAt(center);
  controls.update();
}

function getPinTexture() {
  if (_pinTexture) return _pinTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  g.beginPath(); g.arc(64, 64, 42, 0, Math.PI * 2); g.fillStyle = '#0f172a'; g.fill();
  g.beginPath(); g.arc(64, 64, 30, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
  _pinTexture = tex;
  return tex;
}

function updatePinSizes() {
  if (!renderer) return;
  const size = PIN_SIZE_CSS * renderer.getPixelRatio();
  const kids = pointMarkersGroup.children;
  for (let i = 0; i < kids.length; i++) {
    const m = kids[i].material;
    if (m && m.size !== size) m.size = size;
  }
}

function createScreenSpacePin(worldPos, colorHex = 0x0284c7) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute([worldPos.x, worldPos.y, worldPos.z], 3));
  const dpr = renderer ? renderer.getPixelRatio() : 1;
  const point = new THREE.Points(geom, new THREE.PointsMaterial({
    color: colorHex, map: getPinTexture(), size: PIN_SIZE_CSS * dpr,
    sizeAttenuation: false, transparent: true, alphaTest: 0.15, depthTest: false
  }));
  pointMarkersGroup.add(point);
  return point;
}

function getSharpSnapData(m) {
  if (!m || !m.geometry) return null;
  if (m.userData._sharpSnapCache) return m.userData._sharpSnapCache;

  if (m.isLineSegments) {
    const posAttr = m.geometry.attributes && m.geometry.attributes.position;
    if (!posAttr || posAttr.count < 2) return null;
    const edgeArray = new Float32Array(posAttr.array);
    const cornerMap = new Set(), cornerList = [];
    for (let i = 0; i < edgeArray.length; i += 3) {
      const x = edgeArray[i], y = edgeArray[i + 1], z = edgeArray[i + 2];
      const key = `${Math.round(x * 20)}_${Math.round(y * 20)}_${Math.round(z * 20)}`;
      if (!cornerMap.has(key)) { cornerMap.add(key); cornerList.push(x, y, z); }
    }
    m.userData._sharpSnapCache = { edges: edgeArray, corners: new Float32Array(cornerList) };
    return m.userData._sharpSnapCache;
  }

  if (m.isMesh) {
    m.userData._sharpSnapCache = extractTrueFeatureEdges(m.geometry, 28);
    return m.userData._sharpSnapCache;
  }
  return null;
}

function getMeasureAlignment(p1, p2, isPerpSnap = false) {
  if (!p1 || !p2) return { axis: null, color: 0xf59e0b, css: '#f59e0b', label: '' };
  const dx = Math.abs(p2.x - p1.x);
  const dy = Math.abs(p2.y - p1.y);
  const dz = Math.abs(p2.z - p1.z);
  const dist = p1.distanceTo(p2);
  if (dist < 1e-4) return { axis: null, color: 0xf59e0b, css: '#f59e0b', label: '' };

  const tol = Math.max(dist * 0.009, 0.8);
  if (dy <= tol && dz <= tol) return { axis: 'X', color: 0x0284c7, css: '#38bdf8', label: '⊥ X' };
  if (dx <= tol && dz <= tol) return { axis: 'Y', color: 0x10b981, css: '#10b981', label: '⊥ Y' };
  if (dx <= tol && dy <= tol) return { axis: 'Z', color: 0xf43f5e, css: '#f43f5e', label: '⊥ Z' };
  if (isPerpSnap) return { axis: 'PERP', color: 0xa855f7, css: '#a855f7', label: '⊥ 90°' };
  return { axis: null, color: 0xf59e0b, css: '#f59e0b', label: '' };
}

function findMagneticSnapPoint(screenX, screenY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const relX = screenX - rect.left;
  const relY = screenY - rect.top;

  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2((relX / rect.width) * 2 - 1, -(relY / rect.height) * 2 + 1), camera);

  const visibleAll = meshList.filter(m => m.visible);
  if (visibleAll.length === 0) return null;

  const solidMeshes = visibleAll.filter(m => m.isMesh);
  const snapTargets = solidMeshes.length > 0 ? solidMeshes : visibleAll;

  const hits = raycaster.intersectObjects(snapTargets, false);
  const primaryHit = hits.length > 0 ? hits[0] : null;
  const frontHitDist = primaryHit ? primaryHit.distance : Infinity;

  const candidateMeshes = [];
  const addedSet = new Set();

  for (let i = 0; i < hits.length && i < 6; i++) {
    const obj = hits[i].object;
    if (obj && !addedSet.has(obj) && hits[i].distance <= frontHitDist + 120) {
      addedSet.add(obj);
      candidateMeshes.push(obj);
    }
  }

  const worldSphere = new THREE.Sphere();
  const modelSize = !modelBBox.isEmpty() ? modelBBox.getSize(new THREE.Vector3()).length() : 5000;
  const rayMargin = Math.max(modelSize * 0.015, 25);

  for (let i = 0; i < snapTargets.length; i++) {
    const m = snapTargets[i];
    if (addedSet.has(m) || !m.geometry) continue;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    if (!m.geometry.boundingSphere) continue;
    worldSphere.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
    worldSphere.radius += rayMargin;
    if (raycaster.ray.intersectsSphere(worldSphere)) {
      addedSet.add(m);
      candidateMeshes.push(m);
    }
  }

  const CORNER_MAX_PX = 18, EDGE_MAX_PX = 15, PERP_MAX_PX = 14;
  let bestCornerScore = CORNER_MAX_PX, bestCornerPt = null, bestCornerObj = null;
  let bestPerpScore = PERP_MAX_PX, bestPerpPt = null, bestPerpObj = null;
  let bestEdgeScore = EDGE_MAX_PX, bestEdgePt = null, bestEdgeObj = null;

  const measureRefPt = (currentMode === 'measure' && measurePoints.length === 1) ? measurePoints[0] : null;
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vProj = new THREE.Vector3();
  const ptOnRay = new THREE.Vector3(), ptOnSeg = new THREE.Vector3();
  const segDir = new THREE.Vector3(), p1ToA = new THREE.Vector3(), ptPerp = new THREE.Vector3();

  for (let mIdx = 0; mIdx < candidateMeshes.length; mIdx++) {
    const m = candidateMeshes[mIdx];
    const snapData = getSharpSnapData(m);
    if (!snapData) continue;

    m.updateMatrixWorld(true);
    const matW = m.matrixWorld;
    const isPrimaryObj = primaryHit && (m === primaryHit.object);

    const corners = snapData.corners;
    for (let i = 0; i < corners.length; i += 3) {
      vA.set(corners[i], corners[i + 1], corners[i + 2]).applyMatrix4(matW);
      if (isFinite(frontHitDist) && camera.position.distanceTo(vA) > frontHitDist + 35) continue;

      vProj.copy(vA).project(camera);
      if (vProj.z < -1 || vProj.z > 1) continue;

      const pxDist = Math.hypot(((vProj.x + 1) * rect.width) * 0.5 - relX, ((-vProj.y + 1) * rect.height) * 0.5 - relY);
      if (pxDist < CORNER_MAX_PX) {
        const score = pxDist - (isPrimaryObj ? 1.5 : 0);
        if (score < bestCornerScore) { bestCornerScore = score; bestCornerPt = vA.clone(); bestCornerObj = m; }
      }
    }

    const edges = snapData.edges;
    for (let i = 0; i < edges.length; i += 6) {
      vA.set(edges[i], edges[i + 1], edges[i + 2]).applyMatrix4(matW);
      vB.set(edges[i + 3], edges[i + 4], edges[i + 5]).applyMatrix4(matW);

      raycaster.ray.distanceSqToSegment(vA, vB, ptOnRay, ptOnSeg);
      if (isFinite(frontHitDist) && camera.position.distanceTo(ptOnSeg) > frontHitDist + 35) continue;

      vProj.copy(ptOnSeg).project(camera);
      if (vProj.z >= -1 && vProj.z <= 1) {
        const pxDist = Math.hypot(((vProj.x + 1) * rect.width) * 0.5 - relX, ((-vProj.y + 1) * rect.height) * 0.5 - relY);
        if (pxDist < EDGE_MAX_PX) {
          const score = pxDist - (isPrimaryObj ? 1.2 : 0);
          if (score < bestEdgeScore) { bestEdgeScore = score; bestEdgePt = ptOnSeg.clone(); bestEdgeObj = m; }
        }
      }

      if (measureRefPt) {
        segDir.subVectors(vB, vA);
        const segLenSq = segDir.lengthSq();
        if (segLenSq > 1e-6) {
          p1ToA.subVectors(measureRefPt, vA);
          const tPerp = p1ToA.dot(segDir) / segLenSq;
          if (tPerp >= 0.005 && tPerp <= 0.995) {
            ptPerp.copy(vA).addScaledVector(segDir, tPerp);
            if (ptPerp.distanceToSquared(measureRefPt) > 1e-4) {
              if (!isFinite(frontHitDist) || camera.position.distanceTo(ptPerp) <= frontHitDist + 35) {
                vProj.copy(ptPerp).project(camera);
                if (vProj.z >= -1 && vProj.z <= 1) {
                  const pPx = Math.hypot(((vProj.x + 1) * rect.width) * 0.5 - relX, ((-vProj.y + 1) * rect.height) * 0.5 - relY);
                  if (pPx < PERP_MAX_PX) {
                    const pScore = pPx - (isPrimaryObj ? 1.5 : 0);
                    if (pScore < bestPerpScore) { bestPerpScore = pScore; bestPerpPt = ptPerp.clone(); bestPerpObj = m; }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  const getHitNormal = (targetObj) => {
    if (primaryHit && primaryHit.object === targetObj && primaryHit.face) {
      return primaryHit.face.normal.clone().transformDirection(targetObj.matrixWorld).normalize();
    }
    for (let i = 0; i < hits.length; i++) {
      if (hits[i].object === targetObj && hits[i].face) {
        return hits[i].face.normal.clone().transformDirection(targetObj.matrixWorld).normalize();
      }
    }
    return null;
  };

  if (bestCornerPt) return { point: bestCornerPt, object: bestCornerObj, faceNormal: getHitNormal(bestCornerObj), snapType: 'corner', isCorner: true, isPerp: false };
  if (bestPerpPt) return { point: bestPerpPt, object: bestPerpObj, faceNormal: getHitNormal(bestPerpObj), snapType: 'edge', isCorner: false, isPerp: true };
  if (bestEdgePt) return { point: bestEdgePt, object: bestEdgeObj, faceNormal: getHitNormal(bestEdgeObj), snapType: 'edge', isCorner: false, isPerp: false };
  if (primaryHit) return { point: primaryHit.point.clone(), object: primaryHit.object, faceNormal: getHitNormal(primaryHit.object), snapType: 'surface', isCorner: false, isPerp: false };
  return null;
}

function captureLoupeCameraSnapshot() {
  if (!camera || !controls) return;
  loupeSavedCamPos.copy(camera.position);
  loupeSavedTarget.copy(controls.target);
  loupeSavedUp.copy(camera.up);
  hasLoupeCamSnapshot = true;
}

function lockCameraToLoupeSnapshot() {
  if (!camera || !controls) return;
  controls.enabled = false;
  controls.stopMomentum();
  if (hasLoupeCamSnapshot) {
    camera.position.copy(loupeSavedCamPos);
    controls.target.copy(loupeSavedTarget);
    camera.up.copy(loupeSavedUp);
    camera.lookAt(controls.target);
  }
}

function hideHoldRing() {
  if (ringTimer) { clearTimeout(ringTimer); ringTimer = null; }
  if (holdRingEl) holdRingEl.style.display = 'none';
}

function showHoldRing(x, y) {
  hideHoldRing();
  ringTimer = setTimeout(() => {
    ringTimer = null;
    if (!holdRingEl) {
      holdRingEl = document.createElement('div');
      Object.assign(holdRingEl.style, {
        position: 'fixed', width: '56px', height: '56px',
        marginLeft: '-28px', marginTop: '-28px', boxSizing: 'border-box',
        borderRadius: '50%', border: '3px solid #0284c7',
        background: 'rgba(2,132,199,0.14)', pointerEvents: 'none', zIndex: '9998'
      });
      document.body.appendChild(holdRingEl);
    }
    holdRingEl.style.left = x + 'px';
    holdRingEl.style.top = Math.max(y - 70, 40) + 'px';
    holdRingEl.style.transition = 'none';
    holdRingEl.style.transform = 'scale(0.15)';
    holdRingEl.style.display = 'block';
    void holdRingEl.offsetWidth;
    holdRingEl.style.transition = `transform ${Math.max(PICK_HOLD_MS - 250, 100)}ms linear`;
    holdRingEl.style.transform = 'scale(1)';
  }, 250);
}

function cancelPickTimer() {
  if (pickTimer) { clearTimeout(pickTimer); pickTimer = null; }
  hideHoldRing();
}

function requestLoupeUpdate() {
  if (loupePendingUpdate) return;
  loupePendingUpdate = true;
  requestAnimationFrame(() => {
    renderLoupe(lastLoupePointer.x, lastLoupePointer.y);
    loupePendingUpdate = false;
  });
}

function renderLoupe(screenX, screenY) {
  if (!isInspectingLoupe || !renderer || !scene || !camera) return;
  const loupeEl = document.getElementById('magnifier-loupe');
  const loupeCanvas = document.getElementById('loupe-canvas');
  if (!loupeEl || !loupeCanvas) return;

  const rect = renderer.domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const dpr = renderer.getPixelRatio();
  const back = Math.round(LOUPE_CSS * dpr);
  if (loupeCanvas.width !== back) {
    loupeCanvas.width = back;
    loupeCanvas.height = back;
    loupeCanvas.style.width = LOUPE_CSS + 'px';
    loupeCanvas.style.height = LOUPE_CSS + 'px';
  }
  const ctx = loupeCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  loupeEl.style.left = `${screenX}px`;
  loupeEl.style.top = `${Math.max(screenY - 120, 80)}px`;
  loupeEl.style.display = 'block';

  const snap = findMagneticSnapPoint(screenX, screenY);
  activeSnappedPoint = snap || null;

  let alignInfo = null;
  if (currentMode === 'measure' && measurePoints.length === 1) {
    alignInfo = updateMeasurePreview(snap);
  }

  let cxCss = screenX - rect.left;
  let cyCss = screenY - rect.top;
  if (snap) {
    const p = snap.point.clone().project(camera);
    cxCss = (p.x * 0.5 + 0.5) * rect.width;
    cyCss = (-p.y * 0.5 + 0.5) * rect.height;
  }

  const vpCss = Math.min(LOUPE_CSS, rect.width, rect.height);
  const vpPhys = Math.round(vpCss * dpr);
  const subCss = vpCss / LOUPE_OPTICAL_ZOOM;
  const rh = renderer.domElement.height;

  let prevEdgeVis = false, prevEdgeOp = 0.24, prevEdgeCol = 0x94a3b8;
  if (sharedEdgeMaterial && edgeLinesList.length > 0) {
    prevEdgeVis = sharedEdgeMaterial.visible;
    prevEdgeOp = sharedEdgeMaterial.opacity;
    prevEdgeCol = sharedEdgeMaterial.color.getHex();
    sharedEdgeMaterial.visible = true;
    sharedEdgeMaterial.opacity = 0.85;
    sharedEdgeMaterial.color.setHex(isDarkMode ? 0xf8fafc : 0x0f172a);
  }

  try {
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, vpCss, vpCss);
    renderer.setViewport(0, 0, vpCss, vpCss);
    camera.setViewOffset(rect.width, rect.height, cxCss - subCss * 0.5, cyCss - subCss * 0.5, subCss, subCss);
    renderer.render(scene, camera);
    ctx.clearRect(0, 0, back, back);
    ctx.drawImage(renderer.domElement, 0, rh - vpPhys, vpPhys, vpPhys, 0, 0, back, back);
  } catch (e) {
  } finally {
    camera.clearViewOffset();
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, rect.width, rect.height);
    if (sharedEdgeMaterial && edgeLinesList.length > 0) {
      sharedEdgeMaterial.visible = prevEdgeVis;
      sharedEdgeMaterial.opacity = prevEdgeOp;
      sharedEdgeMaterial.color.setHex(prevEdgeCol);
    }
    renderer.render(scene, camera);
  }

  const c = back / 2, u = dpr;
  const arm = 18 * u, gap = 9 * u;
  const segs = [
    [c - arm, c, c - gap, c], [c + gap, c, c + arm, c],
    [c, c - arm, c, c - gap], [c, c + gap, c, c + arm]
  ];
  const crossCol = (alignInfo && alignInfo.axis) ? alignInfo.css : '#38bdf8';

  ctx.save();
  ctx.lineCap = 'round';
  [[isDarkMode ? '#000000' : '#ffffff', 3.4 * u], [crossCol, 1.6 * u]].forEach(([col, w]) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath();
    segs.forEach(([x1, y1, x2, y2]) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); });
    ctx.stroke();
  });

  if (snap) {
    const symCol = (alignInfo && alignInfo.axis)
      ? alignInfo.css
      : (snap.snapType === 'corner' ? '#10b981' : snap.snapType === 'edge' ? '#0284c7' : '#f59e0b');
    [[isDarkMode ? '#000000' : '#ffffff', 4.5 * u], [symCol, 2.3 * u]].forEach(([col, w]) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (snap.snapType === 'corner') {
        ctx.rect(c - 6 * u, c - 6 * u, 12 * u, 12 * u);
      } else if (snap.snapType === 'edge') {
        ctx.moveTo(c, c - 7 * u);
        ctx.lineTo(c + 7 * u, c + 6 * u);
        ctx.lineTo(c - 7 * u, c + 6 * u);
        ctx.closePath();
      } else {
        ctx.arc(c, c, 4.5 * u, 0, Math.PI * 2);
      }
      ctx.stroke();
    });
  }

  if (alignInfo && alignInfo.label) {
    ctx.font = `800 ${Math.round(11 * u)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bw = 46 * u, bh = 18 * u, bx = c - bw / 2, by = 12 * u;
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = alignInfo.css;
    ctx.lineWidth = 1.4 * u;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = alignInfo.css;
    ctx.fillText(alignInfo.label, c, by + bh / 2);
  }
  ctx.restore();
}

function hideLoupe() {
  cancelPickTimer();
  isInspectingLoupe = false;
  clearMeasurePreview();
  const loupeEl = document.getElementById('magnifier-loupe');
  if (loupeEl) loupeEl.style.display = 'none';
}

function populateColorPalette() {
  const dotsContainer = document.getElementById('model-color-dots');
  if (!dotsContainer) return;
  dotsContainer.innerHTML = '';
  const uniqueColors = new Set();

  meshList.forEach(m => {
    if (m.material && m.material.color) uniqueColors.add(m.material.color.getHex());
  });

  uniqueColors.forEach(hex => {
    const dot = document.createElement('div');
    dot.className = 'color-dot';
    dot.style.background = '#' + hex.toString(16).padStart(6, '0');
    dot.addEventListener('click', () => {
      selectedColorDotHex = hex;
      const sp = document.getElementById('swatch-picker');
      if (sp) sp.style.display = 'block';
    });
    dotsContainer.appendChild(dot);
  });
}

function setupColorPaletteEvents() {
  const drawer = document.getElementById('color-palette-drawer');
  const toggleBtn = document.getElementById('btn-toggle-palette');
  if (toggleBtn && drawer) {
    toggleBtn.addEventListener('click', () => drawer.classList.toggle('expanded'));
  }

  if (drawer && !document.getElementById('btn-auto-color-toggle')) {
    const styleEl = document.createElement('style');
    styleEl.textContent = `
      #color-palette-drawer:not(.expanded) #btn-auto-color-toggle { display: none !important; }
      #color-palette-drawer.expanded #btn-auto-color-toggle {
        display: flex; align-items: center; justify-content: center; gap: 6px;
        width: 100%; margin-top: 6px; padding: 6px 10px; border-radius: 8px;
        border: 1px solid rgba(148, 163, 184, 0.35); background: rgba(15, 23, 42, 0.88);
        color: #cbd5e1; font-size: 11px; font-weight: 700; letter-spacing: 0.3px;
        cursor: pointer; white-space: nowrap; transition: all 0.2s ease;
      }
      #color-palette-drawer.expanded #btn-auto-color-toggle .ac-dot {
        width: 8px; height: 8px; border-radius: 50%; background: #64748b; display: inline-block;
      }
      #color-palette-drawer.expanded #btn-auto-color-toggle.is-on {
        background: linear-gradient(135deg, #0284c7, #0ea5e9); color: #ffffff;
        border-color: #38bdf8; box-shadow: 0 2px 8px rgba(2, 132, 199, 0.45);
      }
      #color-palette-drawer.expanded #btn-auto-color-toggle.is-on .ac-dot {
        background: #4ade80; box-shadow: 0 0 6px #4ade80;
      }
    `;
    document.head.appendChild(styleEl);

    const autoBtn = document.createElement('button');
    autoBtn.id = 'btn-auto-color-toggle';
    autoBtn.type = 'button';
    autoBtn.title = 'Toggle Section Auto-Color / Original Color';
    autoBtn.innerHTML = `<span class="ac-dot"></span><span>Auto Color: OFF</span>`;

    autoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const swatchPicker = document.getElementById('swatch-picker');
      if (swatchPicker) swatchPicker.style.display = 'none';
      applyAutoColorState(!isAutoColorEnabled, true);
    });

    const dotsContainer = document.getElementById('model-color-dots');
    if (dotsContainer && dotsContainer.parentNode === drawer) dotsContainer.insertAdjacentElement('afterend', autoBtn);
    else drawer.appendChild(autoBtn);
  }

  document.querySelectorAll('.swatch-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (selectedColorDotHex === null) return;
      const targetHex = parseInt(btn.getAttribute('data-color'), 16);

      meshList.forEach(m => {
        if (m.material && m.material.color && m.material.color.getHex() === selectedColorDotHex) {
          m.material.color.setHex(targetHex);
          m.material.needsUpdate = true;
          if (!isAutoColorEnabled) m.userData.trueOriginalColor = targetHex;
        }
      });

      populateColorPalette();
      const sp = document.getElementById('swatch-picker');
      if (sp) sp.style.display = 'none';
      persistCurrentModelToVts(60);
    });
  });
}

function setMeshTransparency(m, isTransparent, opacityVal) {
  if (!m || !m.material) return;
  m.material.transparent = isTransparent;
  m.material.opacity = opacityVal;
  m.material.depthWrite = !isTransparent;
  m.material.needsUpdate = true;
}

function applyXrayStage(stage) {
  xrayStage = stage;
  isXRay = (stage === 1);

  const btnXray = document.getElementById('btn-toggle-xray');
  const vts = getVtsCore();
  const { shellMeshes, structureMeshes } = (typeof vts.classifyHullParts === 'function')
    ? vts.classifyHullParts(meshList, modelBBox)
    : { shellMeshes: meshList, structureMeshes: [] };

  const hasBothGroups = shellMeshes.length > 0 && structureMeshes.length > 0;
  const isAllowed = (m) => !(m.userData && m.userData._userHidden);

  if (stage === 0) {
    meshList.forEach(m => { m.visible = isAllowed(m); setMeshTransparency(m, false, 1.0); });
    if (btnXray) { btnXray.innerText = 'MODE'; btnXray.classList.remove('active-xray'); }
  } else if (stage === 1) {
    if (hasBothGroups) {
      shellMeshes.forEach(m => { m.visible = isAllowed(m); setMeshTransparency(m, true, 0.22); });
      structureMeshes.forEach(m => { m.visible = isAllowed(m); setMeshTransparency(m, false, 1.0); });
    } else {
      meshList.forEach(m => { m.visible = isAllowed(m); setMeshTransparency(m, true, 0.35); });
    }
    if (btnXray) { btnXray.innerText = 'X-RAY'; btnXray.classList.add('active-xray'); }
  } else if (stage === 2) {
    if (!hasBothGroups) { applyXrayStage(0); return; }
    shellMeshes.forEach(m => { m.visible = isAllowed(m); setMeshTransparency(m, false, 1.0); });
    structureMeshes.forEach(m => { m.visible = false; });
    if (btnXray) { btnXray.innerText = 'SHELL'; btnXray.classList.add('active-xray'); }
  } else if (stage === 3) {
    if (!hasBothGroups) { applyXrayStage(0); return; }
    shellMeshes.forEach(m => { m.visible = false; });
    structureMeshes.forEach(m => { m.visible = isAllowed(m); setMeshTransparency(m, false, 1.0); });
    if (btnXray) { btnXray.innerText = 'STRUCT'; btnXray.classList.add('active-xray'); }
  }
}

function cycleXrayMode() {
  if (meshList.length === 0) return;
  applyXrayStage((xrayStage + 1) % 4);
}

function applyQualityProfile(profile) {
  activeProfile = profile;
  localStorage.setItem('vt_viewer_profile', profile);

  const btnQuality = document.getElementById('btn-quality-toggle');
  const proBadge = document.getElementById('app-pro-tag');

  if (profile === 'PRO') {
    if (btnQuality) { btnQuality.innerText = 'PRO'; btnQuality.className = 'btn-quality mode-pro'; }
    if (proBadge) { proBadge.innerText = 'PRO'; proBadge.style.background = 'linear-gradient(135deg, #0284c7, #0369a1)'; }
    document.body.classList.remove('lite-mode');
    if (renderer) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  } else {
    if (btnQuality) { btnQuality.innerText = 'LITE'; btnQuality.className = 'btn-quality mode-lite'; }
    if (proBadge) { proBadge.innerText = 'LITE'; proBadge.style.background = '#64748b'; }
    document.body.classList.add('lite-mode');
    if (renderer) renderer.setPixelRatio(1.0);
    if (sharedEdgeMaterial) sharedEdgeMaterial.visible = false;
    if (!['view', 'coords', 'measure'].includes(currentMode)) switchMode('view');
  }
}

function applyCurrentProfileToMeshes() {
  meshList.forEach(m => {
    if (!m.material) return;
    m.material.roughness = activeProfile === 'LITE' ? 0.5 : 0.35;
    m.material.metalness = activeProfile === 'LITE' ? 0.1 : 0.25;
    m.material.needsUpdate = true;
  });
  if (xrayStage > 0) applyXrayStage(xrayStage);
}

function setupMeasurementLockButtons() {
  ['measure-panel', 'coords-panel', 'girth-panel', 'angle-panel'].forEach(panelId => {
    const panel = document.getElementById(panelId);
    if (!panel || panel.querySelector('.btn-tool-orbit-lock')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-tool-orbit-lock';
    btn.style.cssText = 'margin-left:6px; padding:4px 9px; border-radius:6px; border:1px solid rgba(148,163,184,0.4); background:rgba(15,23,42,0.85); color:#e2e8f0; font-size:11px; font-weight:700; cursor:pointer;';
    btn.innerText = '🔓 Move';

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      isFrozen = !isFrozen;
      updateControlsLockState();
      syncAllLockButtonsUI();
    });

    const clearBtn = panel.querySelector('button');
    if (clearBtn && clearBtn.parentNode) clearBtn.insertAdjacentElement('afterend', btn);
    else panel.appendChild(btn);
  });
}

function syncAllLockButtonsUI() {
  document.querySelectorAll('.btn-tool-orbit-lock').forEach(btn => {
    if (isFrozen) {
      btn.innerText = '🔒 Locked';
      btn.style.background = '#dc2626';
      btn.style.borderColor = '#f87171';
      btn.style.color = '#ffffff';
    } else {
      btn.innerText = '🔓 Move';
      btn.style.background = 'rgba(15,23,42,0.85)';
      btn.style.borderColor = 'rgba(148,163,184,0.4)';
      btn.style.color = '#e2e8f0';
    }
  });
}

function updateMeasureAxisHighlight(align) {
  const distEl = document.getElementById('val-dist');
  const dxEl = document.getElementById('val-dx');
  const dyEl = document.getElementById('val-dy');
  const dzEl = document.getElementById('val-dz');
  if (dxEl) dxEl.style.color = '';
  if (dyEl) dyEl.style.color = '';
  if (dzEl) dzEl.style.color = '';
  if (distEl) distEl.style.color = (align && align.axis) ? align.css : '#0284c7';
  if (!align || !align.axis) return;
  if (align.axis === 'X' && dxEl) dxEl.style.color = align.css;
  else if (align.axis === 'Y' && dyEl) dyEl.style.color = align.css;
  else if (align.axis === 'Z' && dzEl) dzEl.style.color = align.css;
}

function clearMeasurePreview() {
  if (measurePreviewLine) {
    scene.remove(measurePreviewLine);
    disposeObj3D(measurePreviewLine);
    measurePreviewLine = null;
  }
}

function updateMeasurePreview(snap) {
  if (currentMode !== 'measure' || measurePoints.length !== 1 || !snap || !snap.point) {
    clearMeasurePreview();
    return null;
  }
  const p1 = measurePoints[0], p2 = snap.point;
  const align = getMeasureAlignment(p1, p2, Boolean(snap.isPerp));

  if (!measurePreviewLine) {
    measurePreviewLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([p1, p2]),
      new THREE.LineBasicMaterial({ color: align.color, linewidth: 1, depthTest: false })
    );
    measurePreviewLine.renderOrder = 999;
    scene.add(measurePreviewLine);
  } else {
    const pos = measurePreviewLine.geometry.attributes.position;
    pos.setXYZ(0, p1.x, p1.y, p1.z);
    pos.setXYZ(1, p2.x, p2.y, p2.z);
    pos.needsUpdate = true;
    measurePreviewLine.material.color.setHex(align.color);
  }

  setElText('val-dist', p1.distanceTo(p2).toFixed(1));
  setElText('val-dx', Math.abs(p2.x - p1.x).toFixed(1));
  setElText('val-dy', Math.abs(p2.y - p1.y).toFixed(1));
  setElText('val-dz', Math.abs(p2.z - p1.z).toFixed(1));
  updateMeasureAxisHighlight(align);
  return align;
}

function registerMeasurementPoint(worldPt, isPerpSnap = false) {
  if (measurePoints.length >= 2) clearMeasurements();
  clearMeasurePreview();
  measurePoints.push(worldPt.clone());

  if (measurePoints.length === 1) {
    pinMarkers.push(createScreenSpacePin(worldPt, 0x0284c7));
    setElText('p1-coords-display', `P1: [${worldPt.x.toFixed(1)}, ${worldPt.y.toFixed(1)}, ${worldPt.z.toFixed(1)}]`);
  } else if (measurePoints.length === 2) {
    const [p1, p2] = measurePoints;
    const align = getMeasureAlignment(p1, p2, isPerpSnap);
    pinMarkers.push(createScreenSpacePin(worldPt, align.color));
    setElText('p2-coords-display', `P2: [${worldPt.x.toFixed(1)}, ${worldPt.y.toFixed(1)}, ${worldPt.z.toFixed(1)}]`);

    measureLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(measurePoints),
      new THREE.LineBasicMaterial({ color: align.color, linewidth: 1, depthTest: false })
    );
    measureLine.renderOrder = 999;
    scene.add(measureLine);

    setElText('val-dist', p1.distanceTo(p2).toFixed(1));
    setElText('val-dx', Math.abs(p2.x - p1.x).toFixed(1));
    setElText('val-dy', Math.abs(p2.y - p1.y).toFixed(1));
    setElText('val-dz', Math.abs(p2.z - p1.z).toFixed(1));
    updateMeasureAxisHighlight(align);
  }
}

function clearMeasurements() {
  clearMeasurePreview();
  pinMarkers.forEach(p => { pointMarkersGroup.remove(p); disposeObj3D(p); });
  pinMarkers = [];
  if (measureLine) { scene.remove(measureLine); disposeObj3D(measureLine); measureLine = null; }
  measurePoints = [];
  setElText('val-dist', '0.0');
  setElText('val-dx', '0.0');
  setElText('val-dy', '0.0');
  setElText('val-dz', '0.0');
  setElText('p1-coords-display', 'P1: [---, ---, ---]');
  setElText('p2-coords-display', 'P2: [---, ---, ---]');
  updateMeasureAxisHighlight(null);
}

function registerCoordinatePoint(worldPt) {
  clearCoordinatePoint();
  coordMarker = createScreenSpacePin(worldPt, 0x059669);
  setElVal('inp-coord-x', worldPt.x.toFixed(1));
  setElVal('inp-coord-y', worldPt.y.toFixed(1));
  setElVal('inp-coord-z', worldPt.z.toFixed(1));
}

function clearCoordinatePoint() {
  if (coordMarker) { pointMarkersGroup.remove(coordMarker); disposeObj3D(coordMarker); coordMarker = null; }
}

function jumpToInputCoordinates() {
  const xEl = document.getElementById('inp-coord-x');
  const yEl = document.getElementById('inp-coord-y');
  const zEl = document.getElementById('inp-coord-z');
  const x = parseFloat(xEl && xEl.value);
  const y = parseFloat(yEl && yEl.value);
  const z = parseFloat(zEl && zEl.value);
  if (isNaN(x) || isNaN(y) || isNaN(z)) {
    alert('Please enter valid X, Y, and Z numeric coordinates.');
    return;
  }
  const targetPt = new THREE.Vector3(x, y, z);
  registerCoordinatePoint(targetPt);
  controls.stopMomentum();
  controls.target.copy(targetPt);
  controls.update();
}

function registerGirthPoint(worldPt, meshObj, faceNormal = null) {
  if (girthPoints.length >= 2) clearGirthMeasurement();
  girthPoints.push({ pt: worldPt.clone(), mesh: meshObj, faceNormal: faceNormal ? faceNormal.clone() : null });
  girthMarkers.push(createScreenSpacePin(worldPt, 0xd97706));

  if (girthPoints.length === 2) {
    const res = getVtsCore().computeSectionGirth({
      p1: girthPoints[0].pt, p2: girthPoints[1].pt,
      mesh1: girthPoints[0].mesh, mesh2: girthPoints[1].mesh,
      n1: girthPoints[0].faceNormal, n2: girthPoints[1].faceNormal,
      camera, modelBBox, meshList
    });

    setElText('val-girth-chord', res.chordDist.toFixed(1) + ' mm');
    girthLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(res.pathPoints),
      new THREE.LineBasicMaterial({ color: 0xd97706, linewidth: 1.5, depthTest: false })
    );
    girthLine.renderOrder = 999;
    scene.add(girthLine);
    setElText('val-girth-arc', res.finalArc.toFixed(1) + (res.isFallback ? ' mm (Approx)' : ' mm'));
  }
}

function clearGirthMeasurement() {
  girthMarkers.forEach(p => { pointMarkersGroup.remove(p); disposeObj3D(p); });
  girthMarkers = [];
  if (girthLine) { scene.remove(girthLine); disposeObj3D(girthLine); girthLine = null; }
  girthPoints = [];
  setElText('val-girth-arc', '0.0 mm');
  setElText('val-girth-chord', '0.0 mm');
}

function registerAnglePoint(worldPt) {
  if (anglePoints.length >= 3) clearAngleMeasurement();
  anglePoints.push(worldPt.clone());
  const pinColors = [0x38bdf8, 0x7c3aed, 0xf43f5e];
  angleMarkers.push(createScreenSpacePin(worldPt, pinColors[anglePoints.length - 1]));

  if (anglePoints.length === 3) {
    const [p1, pV, p3] = anglePoints;
    const l1 = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([pV, p1]),
      new THREE.LineBasicMaterial({ color: 0x7c3aed, linewidth: 1, depthTest: false })
    );
    const l2 = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([pV, p3]),
      new THREE.LineBasicMaterial({ color: 0x7c3aed, linewidth: 1, depthTest: false })
    );
    l1.renderOrder = 999; l2.renderOrder = 999;
    scene.add(l1); scene.add(l2);
    angleLines.push(l1, l2);

    const vA = new THREE.Vector3().subVectors(p1, pV).normalize();
    const vB = new THREE.Vector3().subVectors(p3, pV).normalize();
    const deg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(vA.dot(vB), -1, 1)));
    setElText('val-angle-deg', deg.toFixed(2) + '°');
  }
}

function clearAngleMeasurement() {
  angleMarkers.forEach(p => { pointMarkersGroup.remove(p); disposeObj3D(p); });
  angleMarkers = [];
  angleLines.forEach(l => { scene.remove(l); disposeObj3D(l); });
  angleLines = [];
  anglePoints = [];
  setElText('val-angle-deg', '0.00°');
}

function fmtDimVal(v) {
  return Number(v.toFixed(1)).toString();
}

function handleInspectClick(hit) {
  selectedObject = hit.object;
  meshList.forEach(m => {
    if (m.material && m.material.emissive) m.material.emissive.setHex(selectedPartsSet.has(m) ? 0x1d4ed8 : 0x000000);
  });
  if (selectedObject.material && selectedObject.material.emissive) selectedObject.material.emissive.setHex(0x38bdf8);

  selectedObject.geometry.computeBoundingBox();
  selectedLocalBox = selectedObject.geometry.boundingBox;
  const size = new THREE.Vector3();
  selectedLocalBox.getSize(size);

  const sortedDims = [size.x, size.y, size.z].sort((a, b) => b - a);
  const L = sortedDims[0], B = sortedDims[1];
  const cogThkNum = parseFloat(selectedObject.userData.cogThickness);
  const T = (!isNaN(cogThkNum) && cogThkNum > 0) ? cogThkNum : sortedDims[2];

  setElText('part-lbt-val', `${fmtDimVal(L)} × ${fmtDimVal(B)} × ${fmtDimVal(T)} mm`);

  const weightKg = (L * B * Math.max(T, 0.5) * 0.7) * STEEL_DENSITY;
  const fallbackWeight = (weightKg < 1) ? (weightKg * 1000).toFixed(0) + ' g' : (weightKg < 1000) ? weightKg.toFixed(2) + ' KG' : (weightKg / 1000).toFixed(3) + ' T';

  setElText('meta-part-name', selectedObject.userData.name || 'Ship Part');
  setElText('meta-part-layer', selectedObject.userData.layerName || 'Default');
  setElText('meta-part-weight', selectedObject.userData.cogWeight || fallbackWeight);
  setElText('meta-part-perim', selectedObject.userData.cogDesc || (2 * (L + B)).toFixed(1) + ' mm');
}

function clearInspectSelection() {
  selectedObject = null;
  selectedLocalBox = null;
  clearDimensionHelper();

  meshList.forEach(m => {
    if (m.material && m.material.emissive) m.material.emissive.setHex(selectedPartsSet.has(m) ? 0x1d4ed8 : 0x000000);
  });

  setElText('meta-part-name', '---');
  setElText('meta-part-layer', '---');
  setElText('meta-part-weight', '---');
  setElText('meta-part-perim', '---');
  setElText('part-lbt-val', '---');
}

function applyMultiSelectionVisibility(latestMesh = null) {
  if (selectedPartsSet.size === 0) {
    meshList.forEach(m => {
      m.visible = !(m.userData && m.userData._userHidden);
      if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
    });
    clearInspectSelection();
    return;
  }

  const combinedBox = new THREE.Box3();
  meshList.forEach(m => {
    const isPicked = selectedPartsSet.has(m);
    m.visible = isPicked;
    m.userData._userHidden = !isPicked;
    if (m.material && m.material.emissive) m.material.emissive.setHex(isPicked ? 0x1d4ed8 : 0x000000);
    if (isPicked) combinedBox.expandByObject(m);
  });

  persistCurrentModelToVts(120);
  if (latestMesh && selectedPartsSet.has(latestMesh)) handleInspectClick({ object: latestMesh });

  if (!combinedBox.isEmpty()) {
    const center = combinedBox.getCenter(new THREE.Vector3());
    const size = combinedBox.getSize(new THREE.Vector3());
    const dist = Math.max(size.x, size.y, size.z, 250) * 2.2;

    controls.stopMomentum();
    controls.target.copy(center);
    camera.up.set(0, 0, 1);
    camera.position.set(center.x + dist * 0.85, center.y - dist * 0.85, center.z + dist * 0.75);
    camera.lookAt(center);
    controls.update();
  }
}

function isolateAndZoomToPart(targetMesh) {
  if (!targetMesh) return;
  meshList.forEach(m => {
    const keep = (m === targetMesh);
    m.visible = keep;
    m.userData._userHidden = !keep;
  });
  persistCurrentModelToVts(100);
  handleInspectClick({ object: targetMesh });

  const box = new THREE.Box3().setFromObject(targetMesh);
  if (!box.isEmpty()) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const dist = Math.max(size.x, size.y, size.z, 250) * 2.2;

    controls.stopMomentum();
    controls.target.copy(center);
    camera.up.set(0, 0, 1);
    camera.position.set(center.x + dist * 0.85, center.y - dist * 0.85, center.z + dist * 0.75);
    camera.lookAt(center);
    controls.enabled = true;
    controls.update();
  }
}

function setupInspectSearch() {
  const searchInp = document.getElementById('inspect-search-input');
  const resultsBox = document.getElementById('inspect-search-results');
  const clearBtn = document.getElementById('btn-clear-search');
  if (!searchInp || !resultsBox) return;

  function renderSearchList() {
    const q = searchInp.value.trim().toLowerCase();
    if (!q && selectedPartsSet.size === 0) {
      resultsBox.style.display = 'none';
      resultsBox.textContent = '';
      return;
    }

    let matches;
    if (!q) {
      matches = Array.from(selectedPartsSet);
    } else {
      const tickedArr = Array.from(selectedPartsSet);
      const queryMatches = meshList.filter(m => {
        const n = (m.userData.name || '').toLowerCase();
        const d = (m.userData.cogDesc || '').toLowerCase();
        const l = (m.userData.layerName || '').toLowerCase();
        return n.includes(q) || d.includes(q) || l.includes(q);
      });
      const seen = new Set();
      matches = [];
      [...tickedArr, ...queryMatches].forEach(m => {
        if (!seen.has(m)) { seen.add(m); matches.push(m); }
      });
      matches = matches.slice(0, 40);
    }

    resultsBox.textContent = '';
    if (matches.length === 0) {
      const emptyWrap = document.createElement('div');
      emptyWrap.className = 'search-res-item';
      const emptySub = document.createElement('div');
      emptySub.className = 'search-res-sub';
      emptySub.textContent = 'No matching part or description found';
      emptyWrap.appendChild(emptySub);
      resultsBox.appendChild(emptyWrap);
      resultsBox.style.display = 'block';
      return;
    }

    if (selectedPartsSet.size > 0) {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:6px 10px; background:rgba(2,132,199,0.16); border-bottom:1px solid rgba(148,163,184,0.25); font-size:11px; font-weight:700; position:sticky; top:0; z-index:2;';
      const lbl = document.createElement('span');
      lbl.style.color = '#0284c7';
      lbl.textContent = `✓ ${selectedPartsSet.size} Part(s) Selected`;
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.style.cssText = 'padding:2px 8px; border-radius:4px; border:1px solid #ef4444; background:#ef4444; color:#fff; font-size:10px; font-weight:700; cursor:pointer;';
      clr.textContent = 'Clear Ticks';
      clr.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedPartsSet.clear();
        meshList.forEach(m => { m.userData._userHidden = false; });
        applyMultiSelectionVisibility();
        persistCurrentModelToVts(100);
        renderSearchList();
      });
      bar.append(lbl, clr);
      resultsBox.appendChild(bar);
    }

    matches.forEach(m => {
      const div = document.createElement('div');
      div.className = 'search-res-item';
      div.style.cssText = 'display:flex; align-items:center; gap:9px; padding:7px 10px;';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = selectedPartsSet.has(m);
      chk.style.cssText = 'width:16px; height:16px; accent-color:#0284c7; cursor:pointer; flex-shrink:0;';

      chk.addEventListener('click', (e) => e.stopPropagation());
      chk.addEventListener('change', (e) => {
        e.stopPropagation();
        if (chk.checked) {
          selectedPartsSet.add(m);
          applyMultiSelectionVisibility(m);
        } else {
          selectedPartsSet.delete(m);
          if (selectedPartsSet.size === 0) {
            meshList.forEach(item => { item.userData._userHidden = false; });
            applyMultiSelectionVisibility(null);
            persistCurrentModelToVts(100);
          } else {
            applyMultiSelectionVisibility(Array.from(selectedPartsSet).pop());
          }
        }
        renderSearchList();
      });

      const infoWrap = document.createElement('div');
      infoWrap.style.cssText = 'flex:1; min-width:0; cursor:pointer;';

      const titleText = m.userData.cogDesc ? `${m.userData.name} — ${m.userData.cogDesc}` : (m.userData.name || 'Part');
      const subText = `Panel: ${m.userData.layerName || 'Default'}${m.userData.cogWeight ? ' • Weight: ' + m.userData.cogWeight : ''}`;

      const mainEl = document.createElement('div');
      mainEl.className = 'search-res-main';
      mainEl.textContent = titleText;
      const subEl = document.createElement('div');
      subEl.className = 'search-res-sub';
      subEl.textContent = subText;
      infoWrap.append(mainEl, subEl);

      infoWrap.addEventListener('click', () => {
        if (selectedPartsSet.size > 0) {
          chk.checked = !chk.checked;
          chk.dispatchEvent(new Event('change'));
        } else {
          searchInp.value = titleText;
          resultsBox.style.display = 'none';
          isolateAndZoomToPart(m);
        }
      });

      div.append(chk, infoWrap);
      resultsBox.appendChild(div);
    });

    resultsBox.style.display = 'block';
  }

  searchInp.addEventListener('input', renderSearchList);
  searchInp.addEventListener('focus', renderSearchList);

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      searchInp.value = '';
      selectedPartsSet.clear();
      resultsBox.style.display = 'none';
      meshList.forEach(m => {
        m.userData._userHidden = false;
        m.visible = true;
        if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
      });
      persistCurrentModelToVts(100);
      clearInspectSelection();
      updateControlsLockState();
    });
  }
}

function highlightAxisDimension(axis) {
  if (!selectedObject || !selectedLocalBox) return;
  clearDimensionHelper();

  const min = selectedLocalBox.min, max = selectedLocalBox.max;
  const p0 = new THREE.Vector3(min.x, min.y, min.z);
  const pX = new THREE.Vector3(max.x, min.y, min.z);
  const pY = new THREE.Vector3(min.x, max.y, min.z);
  const pZ = new THREE.Vector3(min.x, min.y, max.z);
  selectedObject.localToWorld(p0);
  selectedObject.localToWorld(pX);
  selectedObject.localToWorld(pY);
  selectedObject.localToWorld(pZ);

  const makeLine = (a, b, color) => new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([a, b]),
    new THREE.LineBasicMaterial({ color, linewidth: 1, depthTest: false })
  );
  if (axis === 'x') dimensionLinesGroup.add(makeLine(p0, pX, 0x0284c7));
  else if (axis === 'y') dimensionLinesGroup.add(makeLine(p0, pY, 0x059669));
  else if (axis === 'z') dimensionLinesGroup.add(makeLine(p0, pZ, 0xe11d48));
}

function clearDimensionHelper() {
  while (dimensionLinesGroup.children.length > 0) {
    const child = dimensionLinesGroup.children[0];
    dimensionLinesGroup.remove(child);
    disposeObj3D(child);
  }
}

function syncSectionCutUI(axis) {
  const cutX = document.getElementById('cut-axis-x');
  const cutY = document.getElementById('cut-axis-y');
  const cutZ = document.getElementById('cut-axis-z');
  const slider = document.getElementById('cut-slider');
  const inputVal = document.getElementById('cut-manual-input');

  if (cutX) cutX.classList.toggle('active-axis', axis === 'x');
  if (cutY) cutY.classList.toggle('active-axis', axis === 'y');
  if (cutZ) cutZ.classList.toggle('active-axis', axis === 'z');

  if (clipActiveState[axis] && clipCoords[axis] !== null && !modelBBox.isEmpty()) {
    const val = clipCoords[axis];
    if (inputVal) inputVal.value = val.toFixed(1);
    if (slider) {
      const minVal = modelBBox.min[axis], maxVal = modelBBox.max[axis];
      const pct = ((val - minVal) / Math.max(maxVal - minVal, 0.0001)) * 100;
      slider.value = Math.max(0, Math.min(100, pct));
    }
  } else {
    if (inputVal) inputVal.value = '';
    if (slider) slider.value = 100;
  }
}

function setupSectionCutControls() {
  const cutX = document.getElementById('cut-axis-x');
  const cutY = document.getElementById('cut-axis-y');
  const cutZ = document.getElementById('cut-axis-z');
  const slider = document.getElementById('cut-slider');
  const inputVal = document.getElementById('cut-manual-input');
  const btnGo = document.getElementById('btn-cut-go');
  const flipBtn = document.getElementById('btn-cut-flip');
  const resetCutBtn = document.getElementById('btn-reset-cut');

  function setAxis(axis) {
    currentCutAxis = axis;
    syncSectionCutUI(axis);
  }

  if (cutX) cutX.addEventListener('click', () => setAxis('x'));
  if (cutY) cutY.addEventListener('click', () => setAxis('y'));
  if (cutZ) cutZ.addEventListener('click', () => setAxis('z'));
  if (flipBtn) flipBtn.addEventListener('click', () => { clipInverts[currentCutAxis] *= -1; updateClipPlane(true); });
  if (slider) {
    slider.addEventListener('input', () => updateClipPlane(false));
    slider.addEventListener('change', () => persistCurrentModelToVts(120));
  }
  if (btnGo) btnGo.addEventListener('click', () => {
    const val = parseFloat(inputVal && inputVal.value);
    if (!isNaN(val)) setCutToExactCoordinate(val);
  });
  if (resetCutBtn) resetCutBtn.addEventListener('click', () => resetAllClippingPlanes(true));
}

function updateClipPlane(saveImmediate = false) {
  const slider = document.getElementById('cut-slider');
  const inputVal = document.getElementById('cut-manual-input');
  if (!slider || !inputVal || modelBBox.isEmpty()) return;

  clipActiveState[currentCutAxis] = true;
  const sliderVal = parseFloat(slider.value);
  const min = modelBBox.min, max = modelBBox.max;
  const normal = new THREE.Vector3();
  let minVal = 0, maxVal = 0;

  const inv = clipInverts[currentCutAxis];
  if (currentCutAxis === 'x') { normal.set(inv, 0, 0); minVal = min.x; maxVal = max.x; }
  else if (currentCutAxis === 'y') { normal.set(0, inv, 0); minVal = min.y; maxVal = max.y; }
  else { normal.set(0, 0, inv); minVal = min.z; maxVal = max.z; }

  const targetCoord = minVal + (maxVal - minVal) * (sliderVal / 100);
  clipCoords[currentCutAxis] = targetCoord;
  clipPlanes[currentCutAxis].normal.copy(normal);
  clipPlanes[currentCutAxis].constant = (inv < 0) ? targetCoord : -targetCoord;
  inputVal.value = targetCoord.toFixed(1);

  applyCompoundClippingPlanes();
  persistCurrentModelToVts(saveImmediate ? 100 : 600);
}

function setCutToExactCoordinate(exactCoord) {
  if (modelBBox.isEmpty()) return;
  clipActiveState[currentCutAxis] = true;
  const min = modelBBox.min, max = modelBBox.max;
  let minVal = 0, maxVal = 0;

  if (currentCutAxis === 'x') { minVal = min.x; maxVal = max.x; }
  else if (currentCutAxis === 'y') { minVal = min.y; maxVal = max.y; }
  else { minVal = min.z; maxVal = max.z; }

  const clamped = Math.max(minVal, Math.min(maxVal, exactCoord));
  const slider = document.getElementById('cut-slider');
  if (slider) slider.value = ((clamped - minVal) / Math.max(maxVal - minVal, 0.0001)) * 100;
  updateClipPlane(true);
}

function applyCompoundClippingPlanes() {
  const activeList = [];
  if (clipActiveState.x) activeList.push(clipPlanes.x);
  if (clipActiveState.y) activeList.push(clipPlanes.y);
  if (clipActiveState.z) activeList.push(clipPlanes.z);

  meshList.forEach(m => {
    if (m.material) {
      m.material.clippingPlanes = activeList;
      m.material.clipShadows = true;
      m.material.needsUpdate = true;
    }
  });

  if (sharedEdgeMaterial) {
    sharedEdgeMaterial.clippingPlanes = activeList;
    sharedEdgeMaterial.needsUpdate = true;
  }
}

function resetAllClippingPlanes(persist = true) {
  clipActiveState.x = false; clipActiveState.y = false; clipActiveState.z = false;
  clipInverts.x = -1; clipInverts.y = -1; clipInverts.z = -1;
  clipCoords.x = null; clipCoords.y = null; clipCoords.z = null;

  setElVal('cut-slider', 100);
  setElVal('cut-manual-input', '');

  meshList.forEach(m => { if (m.material) { m.material.clippingPlanes = []; m.material.needsUpdate = true; } });
  if (sharedEdgeMaterial) { sharedEdgeMaterial.clippingPlanes = []; sharedEdgeMaterial.needsUpdate = true; }
  if (persist) persistCurrentModelToVts(100);
}

async function showRecentModal() {
  const container = document.getElementById('recent-list-container');
  const modal = document.getElementById('recent-modal');
  if (!container || !modal) return;
  container.innerHTML = '<div style="text-align:center; padding:20px; font-size:12px; color:#64748b;">Loading recent files...</div>';
  modal.style.display = 'flex';

  const items = await getAllRecentModels();

  if (!items || items.length === 0) {
    container.innerHTML = '<div style="text-align:center; padding:30px 10px; color:#64748b; font-size:12px;">No recently opened 3D models found.<br>Click <b>Open</b> to load a file.</div>';
    return;
  }

  container.textContent = '';
  items.forEach(item => {
    const dateStr = new Date(item.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
    const div = document.createElement('div');
    div.className = 'recent-item';

    const info = document.createElement('div');
    info.className = 'recent-item-info';

    const title = document.createElement('div');
    title.className = 'recent-item-title';
    title.textContent = item.name;

    const meta = document.createElement('div');
    meta.className = 'recent-item-meta';
    meta.textContent = `${item.size} • ${dateStr}`;
    info.append(title, meta);

    const delBtn = document.createElement('button');
    delBtn.className = 'recent-del-btn';
    delBtn.title = 'Remove';
    delBtn.textContent = '×';

    info.addEventListener('click', () => {
      modal.style.display = 'none';
      currentLoadedFileName = getNormalizedVtsName(item.name);
      setElText('active-file-display', currentLoadedFileName);
      showLoader(`Loading ${item.name}...`);

      setTimeout(() => {
        try {
          const u8 = new Uint8Array(item.buffer);
          if (getVtsCore().isVTSBuffer(u8)) {
            loadBinaryVTSBuffer(item.buffer);
          } else {
            throw new Error('Unsupported cached file format (VTS2 required).');
          }
        } catch (err) {
          alert('Failed to open cached model:\n' + err.message);
        } finally {
          hideLoader();
        }
      }, 30);
    });

    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await deleteModelFromStorage(item.name);
      showRecentModal();
    });

    div.append(info, delBtn);
    container.appendChild(div);
  });
}

function isToolActive() {
  return ['measure', 'coords', 'angle', 'girth'].includes(currentMode);
}

function updateControlsLockState() {
  if (controls) controls.enabled = !isFrozen && !isInspectingLoupe;
}

function switchMode(newMode) {
  currentMode = newMode;
  clearDimensionHelper();
  clearMeasurePreview();
  hideLoupe();

  document.querySelectorAll('.mode-btn').forEach(b => { b.className = 'mode-btn'; });
  const activeBtn = document.getElementById(`mode-${newMode}`);
  if (activeBtn) activeBtn.className = `mode-btn active-${newMode}`;

  document.querySelectorAll('.panel-bottom').forEach(p => { p.style.display = 'none'; });
  const activePanel = document.getElementById(`${newMode}-panel`);
  if (activePanel) activePanel.style.display = 'block';

  updateControlsLockState();
  if (snapCursorEl) snapCursorEl.style.display = 'none';
}

function applyThemeState(dark) {
  isDarkMode = Boolean(dark);
  document.body.classList.toggle('dark-mode', isDarkMode);
  const iconEl = document.getElementById('theme-icon');
  if (iconEl) iconEl.innerText = isDarkMode ? '🌙' : '☀️';
  if (scene) scene.background = new THREE.Color(isDarkMode ? 0x000000 : 0xf1f5f9);
  if (sharedEdgeMaterial) {
    sharedEdgeMaterial.color.setHex(isDarkMode ? 0x94a3b8 : 0x0f172a);
    sharedEdgeMaterial.needsUpdate = true;
  }
}

async function onCogExcelChange(evt) {
  if (!evt.target.files || !evt.target.files[0]) return;
  try {
    showLoader('Loading Importer Module...');
    const importers = await ensureCadImportersLoaded();
    await importers.handleCogExcelUpload(getImporterContext(), evt);
  } catch (err) {
    evt.target.value = '';
    hideLoader();
    alert('COG Excel Error:\n' + err.message);
  }
}

function setupEvents() {
  const dom = renderer.domElement;
  const formBtn = document.getElementById('btn-forming-iso');

  ['view', 'coords', 'measure', 'girth', 'angle', 'section', 'inspect'].forEach(m => {
    const btn = document.getElementById(`mode-${m}`);
    if (btn) btn.addEventListener('click', (e) => { e.preventDefault(); switchMode(m); });
  });

  const btnNavSwitch = document.getElementById('btn-freeze-orbit');
  if (btnNavSwitch) {
    btnNavSwitch.innerText = 'ORBIT';
    btnNavSwitch.addEventListener('click', () => {
      setNavigationMode(navMode === 'orbit' ? 'pivot' : (navMode === 'pivot' ? 'look' : 'orbit'));
    });
  }

  const btnXray = document.getElementById('btn-toggle-xray');
  if (btnXray) {
    btnXray.innerText = 'MODE';
    btnXray.addEventListener('click', cycleXrayMode);
  }

  const btnQuality = document.getElementById('btn-quality-toggle');
  if (btnQuality) btnQuality.addEventListener('click', () => applyQualityProfile(activeProfile === 'PRO' ? 'LITE' : 'PRO'));

  const vZ = document.getElementById('btn-view-z'), vY = document.getElementById('btn-view-y');
  const vX = document.getElementById('btn-view-x'), vIso = document.getElementById('btn-view-iso');
  if (vZ) vZ.addEventListener('click', () => setCameraView('top'));
  if (vY) vY.addEventListener('click', () => setCameraView('side'));
  if (vX) vX.addEventListener('click', () => setCameraView('front'));
  if (vIso) vIso.addEventListener('click', () => setCameraView('iso'));

  const btnTheme = document.getElementById('btn-theme-toggle');
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      applyThemeState(!isDarkMode);
      localStorage.setItem('vt_viewer_theme', isDarkMode ? 'dark' : 'light');
    });
  }

  const pill = document.getElementById('info-pill');
  if (pill) {
    let infoTaps = 0, infoTapTimer = null;
    pill.addEventListener('click', function(e) {
      e.stopPropagation();
      infoTaps++;
      clearTimeout(infoTapTimer);
      if (infoTaps >= 5) {
        infoTaps = 0;
        window.location.href = './about.html';
        return;
      }
      infoTapTimer = setTimeout(() => { infoTaps = 0; }, 1800);
      this.classList.toggle('expanded');
    });
    window.addEventListener('click', (e) => { if (!pill.contains(e.target)) pill.classList.remove('expanded'); });
  }

  dom.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
    pointerMovedBeyondTol = false;
    lastLoupePointer.x = e.clientX;
    lastLoupePointer.y = e.clientY;

    const isPrimary = (e.button === 0 || e.pointerType === 'touch' || e.button === undefined);

    if (isToolActive() && isPrimary) {
      captureLoupeCameraSnapshot();
      if (isFrozen) {
        cancelPickTimer();
        isInspectingLoupe = true;
        lockCameraToLoupeSnapshot();
        requestLoupeUpdate();
      } else if (e.pointerType !== 'mouse') {
        controls.enabled = true;
        cancelPickTimer();
        showHoldRing(e.clientX, e.clientY);
        pickTimer = setTimeout(() => {
          pickTimer = null;
          hideHoldRing();
          isInspectingLoupe = true;
          lockCameraToLoupeSnapshot();
          requestLoupeUpdate();
        }, PICK_HOLD_MS);
      } else {
        controls.enabled = true;
        cancelPickTimer();
        pickTimer = setTimeout(() => {
          pickTimer = null;
          isInspectingLoupe = true;
          lockCameraToLoupeSnapshot();
          requestLoupeUpdate();
        }, PICK_HOLD_MS);
      }
    } else {
      hasLoupeCamSnapshot = false;
      cancelPickTimer();
      updateControlsLockState();
    }
  });

  dom.addEventListener('pointermove', (e) => {
    const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);

    if (!isInspectingLoupe && moveDist > PICK_MOVE_TOL) {
      pointerMovedBeyondTol = true;
      hasLoupeCamSnapshot = false;
      cancelPickTimer();
    }

    if (isInspectingLoupe) {
      lastLoupePointer.x = e.clientX;
      lastLoupePointer.y = e.clientY;
      requestLoupeUpdate();
      return;
    }

    if (isToolActive() && !pointerMovedBeyondTol) {
      const now = performance.now();
      if (now - lastHoverSnapTs < HOVER_SNAP_THROTTLE_MS) return;
      lastHoverSnapTs = now;

      const snap = findMagneticSnapPoint(e.clientX, e.clientY);
      if (snap) {
        activeSnappedPoint = snap;
        const align = (currentMode === 'measure' && measurePoints.length === 1) ? updateMeasurePreview(snap) : null;
        if (snapCursorEl) {
          snapCursorEl.style.left = `${e.clientX}px`;
          snapCursorEl.style.top = `${e.clientY}px`;
          snapCursorEl.style.display = 'block';
          snapCursorEl.style.borderColor = (align && align.axis)
            ? align.css
            : ((snap.snapType === 'corner') ? '#10b981' : (snap.snapType === 'edge' ? '#0284c7' : '#f59e0b'));
        }
      } else {
        activeSnappedPoint = null;
        clearMeasurePreview();
        if (snapCursorEl) snapCursorEl.style.display = 'none';
      }
    } else if (snapCursorEl) {
      snapCursorEl.style.display = 'none';
    }
  });

  dom.addEventListener('pointerup', (e) => {
    const wasLoupeActive = isInspectingLoupe;
    const dx = Math.abs(e.clientX - pointerDownPos.x);
    const dy = Math.abs(e.clientY - pointerDownPos.y);
    const isStationaryTap = (!pointerMovedBeyondTol && dx <= PICK_MOVE_TOL && dy <= PICK_MOVE_TOL);

    if (isToolActive()) {
      if (wasLoupeActive || isStationaryTap) {
        if (wasLoupeActive || hasLoupeCamSnapshot) lockCameraToLoupeSnapshot();

        let resolvedPoint = null, resolvedMesh = null, resolvedNormal = null, resolvedIsPerp = false;

        if (wasLoupeActive && activeSnappedPoint) {
          resolvedPoint = activeSnappedPoint.point;
          resolvedMesh = activeSnappedPoint.object;
          resolvedNormal = activeSnappedPoint.faceNormal || null;
          resolvedIsPerp = Boolean(activeSnappedPoint.isPerp);
        } else {
          const snap = findMagneticSnapPoint(e.clientX, e.clientY);
          if (snap) {
            resolvedPoint = snap.point;
            resolvedMesh = snap.object;
            resolvedNormal = snap.faceNormal || null;
            resolvedIsPerp = Boolean(snap.isPerp);
          }
        }

        if (resolvedPoint) {
          if (currentMode === 'measure') registerMeasurementPoint(resolvedPoint, resolvedIsPerp);
          else if (currentMode === 'coords') registerCoordinatePoint(resolvedPoint);
          else if (currentMode === 'girth') registerGirthPoint(resolvedPoint, resolvedMesh, resolvedNormal);
          else if (currentMode === 'angle') registerAnglePoint(resolvedPoint);
        }
      }
    } else if (currentMode === 'inspect' && isStationaryTap) {
      const snap = findMagneticSnapPoint(e.clientX, e.clientY);
      if (snap) handleInspectClick(snap);
      else clearInspectSelection();
    } else if (currentMode === 'view' && navMode === 'pivot' && isStationaryTap) {
      const snap = findMagneticSnapPoint(e.clientX, e.clientY);
      if (snap && snap.point) {
        controls.stopMomentum();
        controls.target.copy(snap.point);
        controls.update();
        showTemporaryPivotPin(snap.point);
      }
    }

    pointerMovedBeyondTol = false;
    hideLoupe();
    if (wasLoupeActive && hasLoupeCamSnapshot) lockCameraToLoupeSnapshot();
    hasLoupeCamSnapshot = false;
    updateControlsLockState();
  });

  dom.addEventListener('pointercancel', () => {
    const wasLoupeActive = isInspectingLoupe;
    pointerMovedBeyondTol = false;
    hideLoupe();
    if (wasLoupeActive && hasLoupeCamSnapshot) lockCameraToLoupeSnapshot();
    hasLoupeCamSnapshot = false;
    updateControlsLockState();
  });

  const fileInp = document.getElementById('file-input');
  if (fileInp) fileInp.addEventListener('change', handleFileSelect);

  const cogInp = document.getElementById('cog-file-input');
  if (cogInp) cogInp.addEventListener('change', onCogExcelChange);

  const cogInpInspect = document.getElementById('cog-file-input-inspect');
  if (cogInpInspect) cogInpInspect.addEventListener('change', onCogExcelChange);

  const btnCogSkip = document.getElementById('btn-cog-skip');
  if (btnCogSkip) btnCogSkip.addEventListener('click', () => {
    const banner = document.getElementById('cog-prompt-banner');
    if (banner) banner.style.display = 'none';
  });

  const btnClrM = document.getElementById('btn-clear-measure');
  if (btnClrM) btnClrM.addEventListener('click', clearMeasurements);

  const btnClrG = document.getElementById('btn-clear-girth');
  if (btnClrG) btnClrG.addEventListener('click', clearGirthMeasurement);

  const btnClrC = document.getElementById('btn-clear-coords');
  if (btnClrC) btnClrC.addEventListener('click', clearCoordinatePoint);

  const btnClrA = document.getElementById('btn-clear-angle');
  if (btnClrA) btnClrA.addEventListener('click', clearAngleMeasurement);

  const btnClrL = document.getElementById('btn-clear-lines');
  if (btnClrL) btnClrL.addEventListener('click', clearDimensionHelper);

  const btnRecent = document.getElementById('btn-show-recent');
  if (btnRecent) btnRecent.addEventListener('click', showRecentModal);

  const btnCloseRecent = document.getElementById('btn-close-recent');
  if (btnCloseRecent) btnCloseRecent.addEventListener('click', () => {
    const rm = document.getElementById('recent-modal');
    if (rm) rm.style.display = 'none';
  });

  const btnJump = document.getElementById('btn-jump-coord');
  if (btnJump) btnJump.addEventListener('click', jumpToInputCoordinates);

  const btnHidePart = document.getElementById('btn-hide-part');
  if (btnHidePart) btnHidePart.addEventListener('click', () => {
    if (selectedObject) {
      selectedObject.userData._userHidden = true;
      selectedObject.visible = false;
      clearDimensionHelper();
      persistCurrentModelToVts(100);
    }
  });

  const btnIsoPart = document.getElementById('btn-isolate-part');
  if (btnIsoPart) btnIsoPart.addEventListener('click', () => {
    if (selectedObject) isolateAndZoomToPart(selectedObject);
  });

  const btnUnhideAll = document.getElementById('btn-unhide-all');
  if (btnUnhideAll) btnUnhideAll.addEventListener('click', () => {
    selectedPartsSet.clear();
    meshList.forEach(m => {
      m.userData._userHidden = false;
      m.visible = true;
      if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
    });
    applyXrayStage(0);
    persistCurrentModelToVts(100);
    updateControlsLockState();
  });

  if (formBtn) {
    formBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (selectedObject && selectedObject.geometry && window.openDirectFormingStudio) {
        window.openDirectFormingStudio(selectedObject);
      } else {
        window.location.href = 'forming.html';
      }
    });
  }

  const fInc = document.getElementById('btn-font-inc'), fDec = document.getElementById('btn-font-dec');
  if (fInc) fInc.addEventListener('click', () => {
    if (currentScale < 1.7) {
      currentScale = +(currentScale + 0.1).toFixed(2);
      document.documentElement.style.setProperty('--ui-scale', currentScale);
    }
  });
  if (fDec) fDec.addEventListener('click', () => {
    if (currentScale > 0.8) {
      currentScale = +(currentScale - 0.1).toFixed(2);
      document.documentElement.style.setProperty('--ui-scale', currentScale);
    }
  });
}

async function handleFileSelect(evt) {
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;

  const fileName = file.name.toLowerCase();
  const validExts = ['.3dm', '.vts', '.step', '.stp', '.iges', '.igs', '.dxf', '.3dxf', '.3dd'];
  if (!validExts.some(ext => fileName.endsWith(ext))) {
    alert('Unsupported file format.');
    evt.target.value = '';
    return;
  }

  currentLoadedFileName = getNormalizedVtsName(file.name);
  setElText('active-file-display', currentLoadedFileName);
  showLoader('Reading file...');

  try {
    if (fileName.endsWith('.vts')) {
      const buffer = await file.arrayBuffer();
      loadBinaryVTSBuffer(buffer);
      await saveModelToStorage(currentLoadedFileName, buffer);
    } else {
      const importers = await ensureCadImportersLoaded();
      const ctx = getImporterContext();
      if (fileName.endsWith('.3dd')) {
        await importers.load3ddBuffer(ctx, await file.text(), file.name);
      } else if (fileName.endsWith('.dxf') || fileName.endsWith('.3dxf')) {
        await importers.loadDxfBuffer(ctx, await file.text(), file.name);
      } else if (fileName.endsWith('.step') || fileName.endsWith('.stp') || fileName.endsWith('.iges') || fileName.endsWith('.igs')) {
        await importers.loadStepOrIgesBuffer(ctx, await file.arrayBuffer(), file.name);
      } else {
        await importers.loadRhinoBuffer(ctx, await file.arrayBuffer(), file.name);
      }
    }
  } catch (err) {
    alert('Error opening file:\n' + err.message);
  } finally {
    evt.target.value = '';
    hideLoader();
  }
}

function showLoader(txt) {
  setElText('loader-msg', txt || 'Loading...');
  const el = document.getElementById('loader');
  if (el) el.style.display = 'flex';
}
function hideLoader() {
  const el = document.getElementById('loader');
  if (el) el.style.display = 'none';
}

window.addEventListener('DOMContentLoaded', async () => {
  initThree();
  setupMeasurementLockButtons();
  setupEvents();
  setupColorPaletteEvents();
  setupSectionCutControls();
  setupInspectSearch();
  applyQualityProfile(activeProfile);

  window.setCameraView = setCameraView;
  window.highlightAxisDimension = highlightAxisDimension;

  applyThemeState(localStorage.getItem('vt_viewer_theme') !== 'light');

  try {
    await initDB();
    const recents = await getAllRecentModels();

    const params = new URLSearchParams(window.location.search);
    const autoOpenName = sessionStorage.getItem('vts_auto_open') || params.get('open');
    if (autoOpenName) {
      sessionStorage.removeItem('vts_auto_open');
      if (params.has('open')) window.history.replaceState({}, '', window.location.pathname);
      const normAuto = getNormalizedVtsName(autoOpenName);
      const match = recents && recents.find(r => getNormalizedVtsName(r.name) === normAuto);
      if (match && match.buffer) {
        currentLoadedFileName = getNormalizedVtsName(match.name);
        setElText('active-file-display', currentLoadedFileName);
        showLoader(`Loading ${match.name}...`);
        setTimeout(() => {
          try { loadBinaryVTSBuffer(match.buffer); }
          catch (err) { alert('Failed to open model:\n' + err.message); }
          finally { hideLoader(); }
        }, 30);
        return;
      }
    }

    if (recents && recents.length > 0) showRecentModal();
  } catch (e) {}
});

if ('launchQueue' in window && typeof LaunchParams !== 'undefined' && 'files' in LaunchParams.prototype) {
  window.launchQueue.setConsumer(async (launchParams) => {
    if (!launchParams.files || launchParams.files.length === 0) return;
    try {
      const file = await launchParams.files[0].getFile();
      if (!file) return;

      let uiTries = 0;
      while ((!scene || !renderer) && uiTries < 50) {
        await new Promise(r => setTimeout(r, 100));
        uiTries++;
      }

      const recentModal = document.getElementById('recent-modal');
      if (recentModal) recentModal.style.display = 'none';

      await handleFileSelect({ target: { files: [file], value: '' } });

      setTimeout(() => {
        const rm = document.getElementById('recent-modal');
        if (rm) rm.style.display = 'none';
      }, 400);
    } catch (err) {
      hideLoader();
      alert('File Open Error:\n' + err.message);
    }
  });
}
