'use strict';

// ═══════════════════════════════════════════════════════════
// GLOBAL ENGINE & SCENE STATE
// ═══════════════════════════════════════════════════════════
const PICK_HOLD_MS = 500;
const PICK_MOVE_TOL = 10;
const PIN_SIZE_CSS = 7;
const LOUPE_CSS = 140;
const LOUPE_SRC_PX = 36;

let rhinoReady = false;
let rhinoModule = null;

let occtReady = false;
let occtEngine = null;

let scene, camera, renderer, controls;
const modelRoot = new THREE.Group();
let meshList = [];
let edgeLinesList = [];
let sharedEdgeMaterial = null;
let dirLight1, dirLight2, dirLight3, hemiLight, ambientLight;

// MULTI-AXIS COMPOUND CLIPPING PLANES
const clipPlanes = {
  x: new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0),
  y: new THREE.Plane(new THREE.Vector3(0, -1, 0), 0),
  z: new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)
};
const clipActiveState = { x: false, y: false, z: false };
const clipInverts = { x: -1, y: -1, z: -1 };
let currentCutAxis = 'z';
const modelBBox = new THREE.Box3();

// Constant Screen-Space Pins & Measurement States
const pointMarkersGroup = new THREE.Group();
let _pinTexture = null;
let measurePoints = [], pinMarkers = [], measureLine = null;
let girthPoints = [], girthMarkers = [], girthLine = null;
let anglePoints = [], angleMarkers = [], angleLines = [];
let coordMarker = null;

let currentMode = 'view';
let isFrozen = false, isXRay = false, isDarkMode = true;
let xrayStage = 0; // 0: MODE (Normal), 1: X-RAY, 2: SHELL, 3: STRUCT
let isAutoColorEnabled = false;
let navMode = 'orbit'; // 'orbit' | 'pivot' | 'look'
let pivotIndicatorPin = null;
let pivotIndicatorTimer = null;

let snapCursorEl = null, activeSnappedPoint = null, selectedColorDotHex = null;
let selectedObject = null, selectedLocalBox = null;
const selectedPartsSet = new Set();
const dimensionLinesGroup = new THREE.Group();

let currentScale = window.innerWidth >= 768 ? 1.25 : 1.0;
let activeProfile = localStorage.getItem('vt_viewer_profile') || 'PRO';

// Active File Name Tracking
let currentLoadedFileName = 'model.vts';

// Magnifier Loupe & Touch Hold-Ring State
let isInspectingLoupe = false;
let loupePendingUpdate = false;
let pickTimer = null;
let holdRingEl = null;
let ringTimer = null;
let pointerMovedBeyondTol = false;
const lastLoupePointer = { x: 0, y: 0 };
let pointerDownPos = { x: 0, y: 0, time: 0 };

// ═══════════════════════════════════════════════════════════
// FULL AUTOCAD ACI STANDARD COLOR MAPPER
// ═══════════════════════════════════════════════════════════
const ACI_COLORS = [
  0x000000, 0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff, 0xffffff,
  0x808080, 0xc0c0c0, 0xff0000, 0xff7f7f, 0xcc0000, 0xcc6666, 0x990000, 0x994c4c,
  0x660000, 0x663333, 0x330000, 0x331919, 0xff3f00, 0xff9f7f, 0xcc3300, 0xcc7f66,
  0x992600, 0x995f4c, 0x661900, 0x663f33, 0x330c00, 0x331f19, 0xff7f00, 0xffbf7f,
  0xcc6600, 0xcc9966, 0x994c00, 0x99734c, 0x663300, 0x664c33, 0x331900, 0x332619,
  0xffbf00, 0xffdf7f, 0xcc9900, 0xccb366, 0x997300, 0x99864c, 0x664c00, 0x665933,
  0x332600, 0x332c19, 0xffff00, 0xffff7f, 0xcccc00, 0xcccc66, 0x999900, 0x99994c,
  0x666600, 0x666633, 0x333300, 0x333319, 0xbfff00, 0xdfff7f, 0x99cc00, 0xb3cc66,
  0x739900, 0x86994c, 0x4c6600, 0x596633, 0x263300, 0x2c3319, 0x7fff00, 0xbfff7f,
  0x66cc00, 0x99cc66, 0x4c9900, 0x73994c, 0x336600, 0x4c6633, 0x193300, 0x263319,
  0x3fff00, 0x9fff7f, 0x33cc00, 0x7fcc66, 0x269900, 0x5f994c, 0x196600, 0x3f6633,
  0x00ff00, 0x7fff7f, 0x00cc00, 0x66cc66, 0x009900, 0x4c994c, 0x006600, 0x336633,
  0x00ff3f, 0x7fff9f, 0x00cc33, 0x66cc7f, 0x009926, 0x4c995f, 0x006619, 0x33663f,
  0x00ff7f, 0x7fffbf, 0x00cc66, 0x66cc99, 0x00994c, 0x4c9973, 0x006633, 0x33664c,
  0x00ffbf, 0x7fffdf, 0x00cc99, 0x66ccb3, 0x009973, 0x4c9986, 0x00664c, 0x336659,
  0x00ffff, 0x7fffff, 0x00cccc, 0x66cccc, 0x009999, 0x4c9999, 0x006666, 0x336666,
  0x00bfff, 0x7fdfff, 0x0099cc, 0x66b3cc, 0x007399, 0x4c8699, 0x004c66, 0x335966,
  0x007fff, 0x7fbfff, 0x0066cc, 0x6699cc, 0x004c99, 0x4c7399, 0x003366, 0x334c66,
  0x003fff, 0x7f9fff, 0x0033cc, 0x667fcc, 0x002699, 0x4c5f99, 0x001966, 0x333f66,
  0x0000ff, 0x7f7fff, 0x0000cc, 0x6666cc, 0x000099, 0x4c4c99, 0x000066, 0x333366
];

function resolveAciColor(colorVal, defaultHex = 0x38bdf8) {
  if (colorVal === undefined || colorVal === null || colorVal === 256 || colorVal === 0) {
    return defaultHex;
  }
  if (typeof colorVal === 'number') {
    const absCol = Math.abs(colorVal);
    if (absCol > 0 && absCol < ACI_COLORS.length) return ACI_COLORS[absCol];
    if (absCol >= 250 && absCol <= 255) {
      const g = Math.round(((absCol - 250) / 5) * 200 + 55);
      return (g << 16) | (g << 8) | g;
    }
    if (absCol >= ACI_COLORS.length && absCol <= 255) {
      const hue = ((absCol * 137.508) % 360) / 360;
      return new THREE.Color().setHSL(hue, 0.72, 0.55).getHex();
    }
    if (absCol > 255) return absCol & 0xffffff;
  }
  return defaultHex;
}

// ═══════════════════════════════════════════════════════════
// 1. INDEXEDDB STORAGE
// ═══════════════════════════════════════════════════════════
const DB_NAME = 'VTSoft_3DM_Storage';
const DB_VERSION = 3;
const STORE_NAME = 'models';
let db = null, dbAvailable = false;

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
      req.onsuccess = (e) => { db = e.target.result; dbAvailable = true; resolve(db); };
      req.onerror = (e) => { dbAvailable = false; reject(e.target.error || e); };
    } catch (err) { dbAvailable = false; reject(err); }
  });
}

async function saveModelToStorage(name, buffer) {
  if (!dbAvailable || !buffer) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const vtsName = name.replace(/\.[^/.]+$/, '') + '.vts';
      store.put({
        name: vtsName,
        buffer: buffer,
        size: (buffer.byteLength / (1024 * 1024)).toFixed(2) + ' MB',
        timestamp: Date.now()
      });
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
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.timestamp - a.timestamp));
      req.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

async function deleteModelFromStorage(name) {
  if (!dbAvailable) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readwrite');
      tx.objectStore(STORE_NAME).delete(name);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

// ═══════════════════════════════════════════════════════════
// 2. VTS CORE BRIDGE (DELEGATES TO vts-core.js)
// ═══════════════════════════════════════════════════════════
function getVtsCore() {
  if (typeof window.VTS_SECURITY_CORE === 'undefined') {
    throw new Error('vts-core.js module not loaded. Ensure <script src="vts-core.js"></script> is above app.js in index.html.');
  }
  window.VTS_SECURITY_CORE.authorize('VT@SOFT_CSL_3D_VIEWER');
  return window.VTS_SECURITY_CORE;
}

function encodeModelToBinaryVTS() {
  return getVtsCore().encode(meshList);
}

function loadBinaryVTSBuffer(buffer) {
  const parts = getVtsCore().decode(buffer);
  clearModelScene();

  parts.forEach((p) => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(p.floatData, 3));

    let obj3d;
    if (p.isLineSegments) {
      const lineMat = new THREE.LineBasicMaterial({ color: p.color, linewidth: 1.5 });
      obj3d = new THREE.LineSegments(geom, lineMat);
    } else {
      geom.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: p.color,
        roughness: 0.35,
        metalness: 0.25,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1
      });
      obj3d = new THREE.Mesh(geom, mat);
    }

    obj3d.userData = {
      name: p.name,
      layerName: p.layer,
      cogWeight: p.cogWeight,
      cogThickness: p.cogThickness || '',
      cogDesc: p.cogDesc,
      originalColor: p.color,
      trueOriginalColor: p.color
    };

    modelRoot.add(obj3d);
    meshList.push(obj3d);
  });

  calibrateModelView();
  applyCurrentProfileToMeshes();
  populateColorPalette();
}

// ═══════════════════════════════════════════════════════════
// 2B. CADMATIC COG EXCEL SYNC (PARSING DELEGATED TO vts-core.js)
// ═══════════════════════════════════════════════════════════
function computeMeshCentroid(mesh) {
  const pos = mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position;
  if (!pos || pos.count === 0) return null;

  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const cb = new THREE.Vector3(), ab = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  let totalArea = 0;

  const idx = mesh.geometry.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;

  for (let i = 0; i < triCount; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3;
    const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;

    vA.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
    vB.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
    vC.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);

    cb.subVectors(vC, vB);
    ab.subVectors(vA, vB);
    const area = cb.cross(ab).length() * 0.5;

    if (area > 0) {
      centroid.x += ((vA.x + vB.x + vC.x) / 3) * area;
      centroid.y += ((vA.y + vB.y + vC.y) / 3) * area;
      centroid.z += ((vA.z + vB.z + vC.z) / 3) * area;
      totalArea += area;
    }
  }

  if (totalArea > 0) return centroid.divideScalar(totalArea);
  const box = new THREE.Box3().setFromObject(mesh);
  return box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
}

function handleCogExcelUpload(evt) {
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;

  if (typeof XLSX === 'undefined') {
    alert('Excel library (xlsx.full.min.js) not loaded. Please ensure xlsx.full.min.js is in the app folder.');
    evt.target.value = '';
    return;
  }

  showLoader('Matching all 3D parts with CADMATIC COG Report...');
  const reader = new FileReader();

  reader.onload = async function(e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });

      const cogRecords = getVtsCore().parseCogExcelRows(rows);

      const meshCentroids = meshList.map((mesh) => {
        mesh.updateMatrixWorld(true);
        return computeMeshCentroid(mesh);
      });

      let avgMeshY = 0, validMeshCount = 0;
      meshCentroids.forEach(c => {
        if (c) { avgMeshY += c.y; validMeshCount++; }
      });
      avgMeshY = validMeshCount ? avgMeshY / validMeshCount : 0;

      let avgExcelB = 0;
      cogRecords.forEach(r => { avgExcelB += r.cogB; });
      avgExcelB = avgExcelB / cogRecords.length;

      const ySign = (avgMeshY * avgExcelB < 0) ? -1 : 1;

      const pairs = [];
      meshCentroids.forEach((c, mIdx) => {
        if (!c) return;
        const cy = c.y * ySign;

        cogRecords.forEach((rec, rIdx) => {
          const dist = Math.hypot(c.x - rec.cogL, cy - rec.cogB, c.z - rec.cogH);
          if (dist <= 2000.0) {
            pairs.push({ mIdx, rIdx, dist });
          }
        });
      });

      pairs.sort((a, b) => a.dist - b.dist);

      const assignedMeshes = new Set();
      let matchedCount = 0;

      pairs.forEach(({ mIdx, rIdx }) => {
        if (assignedMeshes.has(mIdx) || cogRecords[rIdx].used) return;
        assignedMeshes.add(mIdx);
        cogRecords[rIdx].used = true;

        const mesh = meshList[mIdx];
        const rec = cogRecords[rIdx];

        mesh.userData.name = rec.partRaw;
        mesh.userData.layerName = rec.panel || 'Default';
        mesh.userData.cogWeight = rec.weight;
        if (rec.thickness) mesh.userData.cogThickness = rec.thickness;
        mesh.userData.cogDesc = rec.desc;
        matchedCount++;
      });

      if (isAutoColorEnabled) applyAutoColorState(true);
      if (xrayStage > 0) applyXrayStage(xrayStage);

      if (currentLoadedFileName) {
        const buf = encodeModelToBinaryVTS();
        if (buf) await saveModelToStorage(currentLoadedFileName, buf);
      }

      if (selectedObject) handleInspectClick({ object: selectedObject });

      const banner = document.getElementById('cog-prompt-banner');
      if (banner) banner.style.display = 'none';

      alert(`✅ COG Sync Complete!\nExcel Rows: ${cogRecords.length}\nMatched: ${matchedCount} of ${meshList.length} parts\nSaved permanently to .VTS.`);
    } catch (err) {
      alert('COG Excel Sync Error:\n' + err.message);
    } finally {
      evt.target.value = '';
      hideLoader();
    }
  };

  reader.onerror = () => {
    hideLoader();
    evt.target.value = '';
    alert('Failed to read Excel file.');
  };

  reader.readAsArrayBuffer(file);
}

// ═══════════════════════════════════════════════════════════
// 3. THREE.JS INITIALIZATION (DEFAULT BLACK BACKGROUND)
// ═══════════════════════════════════════════════════════════
function initThree() {
  const container = document.getElementById('viewport');
  snapCursorEl = document.getElementById('snap-cursor');

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 5, 500000);
  camera.up.set(0, 0, 1);
  camera.position.set(4000, -4000, 3000);

  renderer = new THREE.WebGLRenderer({
    antialias: true, alpha: false, powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (THREE.sRGBEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.localClippingEnabled = true;
  container.appendChild(renderer.domElement);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 1.1;
  controls.panSpeed = 0.8;
  controls.screenSpacePanning = true;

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

function initRhino() {
  if (typeof rhino3dm === 'undefined') return;
  const config = { locateFile: (path) => path.endsWith('.wasm') ? './rhino3dm.wasm' : path };
  rhino3dm(config).then(m => {
    rhinoModule = m;
    rhinoReady = true;
  }).catch(() => {
    rhino3dm().then(m => {
      rhinoModule = m;
      rhinoReady = true;
    }).catch(console.error);
  });
}

async function initOCCT() {
  if (typeof occtimportjs === 'undefined') return;
  try {
    occtEngine = await occtimportjs({ locateFile: (name) => './' + name });
    occtReady = true;
  } catch (err) {
    console.warn('OCCT Engine load error:', err);
  }
}

function updateZoomAdaptiveEdges() {
  if (!sharedEdgeMaterial || edgeLinesList.length === 0) return;

  if (activeProfile !== 'PRO' || modelBBox.isEmpty()) {
    if (sharedEdgeMaterial.visible) sharedEdgeMaterial.visible = false;
    return;
  }

  const size = modelBBox.getSize(new THREE.Vector3());
  const modelDiag = size.length();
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
  if (controls) controls.update();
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

// ═══════════════════════════════════════════════════════════
// 4. MODEL LIFECYCLE & ZOOM-ADAPTIVE EDGE OUTLINES
// ═══════════════════════════════════════════════════════════
function clearModelScene() {
  edgeLinesList.forEach(line => {
    if (line.geometry) line.geometry.dispose();
  });
  edgeLinesList = [];

  while (modelRoot.children.length > 0) {
    const child = modelRoot.children[0];
    if (child.userData) child.userData._sharpSnapCache = null;
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
    modelRoot.remove(child);
  }
  meshList = [];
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
  resetAllClippingPlanes();
  selectedObject = null;
  selectedLocalBox = null;
  const banner = document.getElementById('cog-prompt-banner');
  if (banner) banner.style.display = 'none';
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

    const edgesGeom = new THREE.EdgesGeometry(m.geometry, 48);
    const line = new THREE.LineSegments(edgesGeom, sharedEdgeMaterial);
    m.add(line);
    edgeLinesList.push(line);
  });
}

function calibrateModelView() {
  modelBBox.setFromObject(modelRoot);
  const center = modelBBox.getCenter(new THREE.Vector3());
  controls.target.copy(center);

  buildPartEdgeLines();
  setCameraView('iso');
  hideLoader();
}

function applyAutoColorState(enable) {
  isAutoColorEnabled = getVtsCore().applyAutoColor(meshList, enable);
  updateAutoColorButtonUI();
  populateColorPalette();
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

// ═══════════════════════════════════════════════════════════
// CADMATIC .3DD LOADER (PARSING DELEGATED TO vts-core.js)
// ═══════════════════════════════════════════════════════════
function load3ddBuffer(textData, fileName) {
  showLoader(`Parsing CADMATIC .3DD: ${fileName}...`);
  clearModelScene();

  setTimeout(() => {
    try {
      const { rawObjects, useOriginalColors } = getVtsCore().parse3ddText(textData, ACI_COLORS);

      rawObjects.forEach((obj) => {
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.Float32BufferAttribute(obj.positions, 3));
        geom.computeVertexNormals();

        const mat = new THREE.MeshStandardMaterial({
          color: obj.originalHex,
          roughness: 0.35,
          metalness: 0.25,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1
        });

        const mesh = new THREE.Mesh(geom, mat);
        mesh.userData = {
          name: obj.partName,
          layerName: obj.panelName,
          cogWeight: obj.cogWeight,
          cogThickness: obj.cogThickness || '',
          cogDesc: obj.cogDesc,
          partType: obj.partType,
          originalColor: obj.originalHex,
          trueOriginalColor: obj.originalHex
        };

        modelRoot.add(mesh);
        meshList.push(mesh);
      });

      calibrateModelView();
      applyCurrentProfileToMeshes();
      applyAutoColorState(!useOriginalColors);

      setTimeout(async () => {
        try {
          const buf = encodeModelToBinaryVTS();
          if (buf) await saveModelToStorage(fileName, buf);
        } catch (e) {}
      }, 250);

    } catch (err) {
      alert('CADMATIC .3DD Read Error:\n' + err.message);
    } finally {
      hideLoader();
    }
  }, 40);
}

// ═══════════════════════════════════════════════════════════
// 3D DXF LOADER (PRESERVES ORIGINAL DXF COLORS + AUTO-COLOR READY)
// ═══════════════════════════════════════════════════════════
function loadDxfBuffer(textData, fileName) {
  showLoader(`Reconstructing CAD Members with Original Colors...`);
  clearModelScene();

  setTimeout(() => {
    try {
      if (typeof DxfParser === 'undefined') {
        throw new Error('dxf-parser.js library missing. Please link it in index.html.');
      }

      const parser = new DxfParser();
      const dxf = parser.parseSync(textData);
      if (!dxf) throw new Error('Corrupted or unreadable DXF structure.');

      const layerColorMap = {};
      const layerTable = (dxf.tables && dxf.tables.layer && dxf.tables.layer.layers)
        ? dxf.tables.layer.layers
        : (dxf.tables && dxf.tables.layers) ? dxf.tables.layers : {};
      
      Object.keys(layerTable).forEach(k => {
        const lyr = layerTable[k];
        if (lyr) {
          if (lyr.color !== undefined) {
            layerColorMap[k] = resolveAciColor(lyr.color, 0x38bdf8);
          } else if (lyr.colorIndex !== undefined) {
            layerColorMap[k] = resolveAciColor(lyr.colorIndex, 0x38bdf8);
          }
        }
      });

      const expandedEntities = [];

      function getEntityExplicitColor(ent) {
        if (!ent) return null;
        if (ent.trueColor !== undefined && ent.trueColor > 0) {
          return ent.trueColor & 0xffffff;
        }
        if (ent.color !== undefined && ent.color !== 0 && ent.color !== 256) {
          return resolveAciColor(ent.color);
        }
        if (ent.colorIndex !== undefined && ent.colorIndex !== 0 && ent.colorIndex !== 256) {
          return resolveAciColor(ent.colorIndex);
        }
        return null;
      }

      function processEntity(ent, transformMatrix, parentColor, parentBlock) {
        if (ent.type === 'INSERT') {
          const blkName = ent.name;
          if (dxf.blocks && dxf.blocks[blkName] && dxf.blocks[blkName].entities) {
            const blk = dxf.blocks[blkName];
            const m = new THREE.Matrix4();
            const posX = ent.position ? ent.position.x : 0;
            const posY = ent.position ? ent.position.y : 0;
            const posZ = ent.position ? (ent.position.z || 0) : 0;
            const scaleX = ent.xScale || 1;
            const scaleY = ent.yScale || 1;
            const scaleZ = ent.zScale || 1;
            const rotDeg = ent.rotation || 0;

            m.compose(
              new THREE.Vector3(posX, posY, posZ),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(rotDeg)),
              new THREE.Vector3(scaleX, scaleY, scaleZ)
            );

            const combinedMatrix = transformMatrix ? new THREE.Matrix4().multiplyMatrices(transformMatrix, m) : m;
            const explicitInsertCol = getEntityExplicitColor(ent);
            const currentInsertColor = (explicitInsertCol !== null)
              ? explicitInsertCol
              : (ent.layer && layerColorMap[ent.layer] !== undefined ? layerColorMap[ent.layer] : parentColor);

            blk.entities.forEach(bEnt => {
              const cloneEnt = JSON.parse(JSON.stringify(bEnt));
              if (!cloneEnt.layer || cloneEnt.layer === '0') cloneEnt.layer = ent.layer || 'Default';
              processEntity(cloneEnt, combinedMatrix, currentInsertColor, blkName);
            });
          }
        } else {
          if (transformMatrix) {
            const vTemp = new THREE.Vector3();
            if (ent.vertices) {
              ent.vertices.forEach(v => {
                vTemp.set(v.x, v.y, v.z || 0).applyMatrix4(transformMatrix);
                v.x = vTemp.x; v.y = vTemp.y; v.z = vTemp.z;
              });
            }
            if (ent.controlPoints) {
              ent.controlPoints.forEach(v => {
                vTemp.set(v.x, v.y, v.z || 0).applyMatrix4(transformMatrix);
                v.x = vTemp.x; v.y = vTemp.y; v.z = vTemp.z;
              });
            }
          }
          ent._inheritedColor = parentColor;
          ent._blockRefName = parentBlock;
          expandedEntities.push(ent);
        }
      }

      (dxf.entities || []).forEach(ent => processEntity(ent, null, null, null));

      if (expandedEntities.length === 0) {
        throw new Error('No renderable 3D entities or frames found in this DXF.');
      }

      const partBuckets = {};

      expandedEntities.forEach((ent) => {
        const lName = ent.layer || 'Default';
        const explicitCol = getEntityExplicitColor(ent);
        let resolvedColor = 0x38bdf8;

        if (explicitCol !== null) {
          resolvedColor = explicitCol;
        } else if (ent._inheritedColor !== null && ent._inheritedColor !== undefined) {
          resolvedColor = ent._inheritedColor;
        } else if (layerColorMap[lName] !== undefined) {
          resolvedColor = layerColorMap[lName];
        }

        const partKey = ent._blockRefName 
          ? `BLK_${ent._blockRefName}_${resolvedColor.toString(16)}` 
          : `LYR_${lName}_${resolvedColor.toString(16)}`;
        const partDisplayName = ent._blockRefName || `${lName}_Member`;

        if (!partBuckets[partKey]) {
          partBuckets[partKey] = {
            name: partDisplayName,
            layer: lName,
            color: resolvedColor,
            faceCoords: [],
            lineCoords: []
          };
        }

        if (ent.type === '3DFACE' || ent.type === 'SOLID') {
          const v = ent.vertices;
          if (!v || v.length < 3) return;
          partBuckets[partKey].faceCoords.push(v[0].x, v[0].y, v[0].z || 0, v[1].x, v[1].y, v[1].z || 0, v[2].x, v[2].y, v[2].z || 0);
          if (v.length >= 4 && (v[2].x !== v[3].x || v[2].y !== v[3].y || (v[2].z || 0) !== (v[3].z || 0))) {
            partBuckets[partKey].faceCoords.push(v[0].x, v[0].y, v[0].z || 0, v[2].x, v[2].y, v[2].z || 0, v[3].x, v[3].y, v[3].z || 0);
          }
        } else if (['LINE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE'].includes(ent.type)) {
          if (ent.type === 'LINE' && ent.vertices && ent.vertices.length >= 2) {
            partBuckets[partKey].lineCoords.push(ent.vertices[0].x, ent.vertices[0].y, ent.vertices[0].z || 0, ent.vertices[1].x, ent.vertices[1].y, ent.vertices[1].z || 0);
          } else if (ent.vertices && ent.vertices.length >= 2) {
            for (let i = 0; i < ent.vertices.length - 1; i++) {
              partBuckets[partKey].lineCoords.push(ent.vertices[i].x, ent.vertices[i].y, ent.vertices[i].z || 0, ent.vertices[i + 1].x, ent.vertices[i + 1].y, ent.vertices[i + 1].z || 0);
            }
          }
        }
      });

      let loadedCount = 0;

      Object.keys(partBuckets).forEach(k => {
        const item = partBuckets[k];

        if (item.faceCoords.length > 0) {
          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.Float32BufferAttribute(item.faceCoords, 3));
          geom.computeVertexNormals();

          const mat = new THREE.MeshStandardMaterial({
            color: item.color,
            roughness: 0.35,
            metalness: 0.25,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1
          });

          const mesh = new THREE.Mesh(geom, mat);
          mesh.userData = {
            name: item.name,
            layerName: item.layer,
            originalColor: item.color,
            trueOriginalColor: item.color
          };

          modelRoot.add(mesh);
          meshList.push(mesh);
          loadedCount++;
        }

        if (item.lineCoords.length > 0) {
          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.Float32BufferAttribute(item.lineCoords, 3));

          const lineMat = new THREE.LineBasicMaterial({ color: item.color, linewidth: 1.5 });
          const lineSegments = new THREE.LineSegments(geom, lineMat);

          lineSegments.userData = {
            name: `${item.name}_Frame`,
            layerName: item.layer,
            originalColor: item.color,
            trueOriginalColor: item.color
          };

          modelRoot.add(lineSegments);
          meshList.push(lineSegments);
          loadedCount++;
        }
      });

      if (loadedCount === 0) throw new Error('DXF did not contain 3D Face or Frame geometry.');

      calibrateModelView();
      applyCurrentProfileToMeshes();
      populateColorPalette();

      setTimeout(async () => {
        try {
          const buf = encodeModelToBinaryVTS();
          if (buf) await saveModelToStorage(fileName, buf);
        } catch (e) {}
      }, 250);

    } catch (err) {
      alert('Shipbuilding DXF Read Error:\n' + err.message);
    } finally {
      hideLoader();
    }
  }, 60);
}

// ═══════════════════════════════════════════════════════════
// STEP & IGES LOADER
// ═══════════════════════════════════════════════════════════
async function loadStepOrIgesBuffer(buffer, fileName) {
  if (!occtReady || !occtEngine) throw new Error('CAD Module initializing. Please wait...');

  showLoader(`Converting CAD: ${fileName}...`);
  clearModelScene();

  try {
    const fileBytes = new Uint8Array(buffer);
    const lowerName = fileName.toLowerCase();
    const isStep = lowerName.endsWith('.step') || lowerName.endsWith('.stp');

    const result = isStep
      ? occtEngine.ReadStepFile(fileBytes, null)
      : occtEngine.ReadIgesFile(fileBytes, null);

    if (!result || !result.success || !result.meshes || result.meshes.length === 0) {
      throw new Error('Failed to parse CAD file structure or no geometry found.');
    }

    result.meshes.forEach((m, idx) => {
      if (!m.attributes || !m.attributes.position || !m.attributes.position.array) return;

      let geom = new THREE.BufferGeometry();
      const posTyped = new Float32Array(m.attributes.position.array);
      geom.setAttribute('position', new THREE.BufferAttribute(posTyped, 3));

      if (m.attributes.normal && m.attributes.normal.array) {
        const normTyped = new Float32Array(m.attributes.normal.array);
        geom.setAttribute('normal', new THREE.BufferAttribute(normTyped, 3));
      }

      if (m.index && m.index.array && m.index.array.length > 0) {
        const idxTyped = new Uint32Array(m.index.array);
        geom.setIndex(new THREE.BufferAttribute(idxTyped, 1));
        geom = geom.toNonIndexed();
      }

      if (!geom.attributes.normal) geom.computeVertexNormals();

      let col = new THREE.Color(0x38bdf8);
      if (m.color && m.color.length >= 3) {
        col = new THREE.Color(m.color[0], m.color[1], m.color[2]);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.35,
        metalness: 0.25,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1
      });

      const hexVal = col.getHex();
      const mesh = new THREE.Mesh(geom, mat);
      mesh.userData = {
        name: m.name || `CAD_Part_${idx + 1}`,
        layerName: isStep ? 'STEP_Body' : 'IGES_Surface',
        originalColor: hexVal,
        trueOriginalColor: hexVal
      };

      modelRoot.add(mesh);
      meshList.push(mesh);
    });

    if (meshList.length === 0) throw new Error('No renderable solid bodies found in this CAD file.');

    calibrateModelView();
    applyCurrentProfileToMeshes();
    populateColorPalette();

    setTimeout(async () => {
      try {
        const buf = encodeModelToBinaryVTS();
        if (buf) await saveModelToStorage(fileName, buf);
      } catch (e) {}
    }, 200);

  } catch (err) {
    alert('CAD Read Error:\n' + err.message);
  } finally {
    hideLoader();
  }
}

// ═══════════════════════════════════════════════════════════
// RHINO 3DM LOADER
// ═══════════════════════════════════════════════════════════
function loadRhinoDoc(doc, originalFileName) {
  try {
    clearModelScene();

    const materialColorMap = {};
    try {
      const materials = doc.materials();
      if (materials && materials.count) {
        for (let m = 0; m < materials.count; m++) {
          const mat = materials.get(m);
          if (mat && mat.diffuseColor) {
            const dc = mat.diffuseColor;
            materialColorMap[mat.index] = new THREE.Color(dc.r / 255, dc.g / 255, dc.b / 255);
          }
        }
      }
    } catch (e) {}

    const layerColorMap = {}, layerNameMap = {}, layerMaterialMap = {};
    try {
      const layers = doc.layers();
      if (layers && layers.count) {
        for (let l = 0; l < layers.count; l++) {
          const layer = layers.get(l);
          if (layer) {
            if (layer.name) layerNameMap[layer.index] = layer.name;
            if (layer.color && typeof layer.color.r === 'number') {
              layerColorMap[layer.index] = new THREE.Color(layer.color.r / 255, layer.color.g / 255, layer.color.b / 255);
            }
            if (layer.renderMaterialIndex !== undefined && layer.renderMaterialIndex >= 0) {
              layerMaterialMap[layer.index] = layer.renderMaterialIndex;
            }
          }
        }
      }
    } catch (e) {}

    const objects = doc.objects();
    const count = objects ? objects.count : 0;

    for (let i = 0; i < count; i++) {
      try {
        const obj = objects.get(i);
        if (!obj) continue;
        const geom = obj.geometry();
        const attr = obj.attributes();
        let mesh = null;

        if (geom instanceof rhinoModule.Mesh) mesh = geom;
        else if (geom instanceof rhinoModule.Brep) {
          mesh = new rhinoModule.Mesh();
          const faces = geom.faces();
          if (faces && faces.count) {
            for (let f = 0; f < faces.count; f++) {
              const faceMesh = faces.get(f).getMesh(rhinoModule.MeshType.Render);
              if (faceMesh) mesh.append(faceMesh);
            }
          }
        }

        if (mesh && mesh.vertices && mesh.vertices().count > 0) {
          const threeGeom = convertRhinoMeshToThree(mesh);
          threeGeom.computeVertexNormals();

          let resolvedColor = null;
          if (attr && attr.materialIndex !== undefined && attr.materialIndex >= 0 && materialColorMap[attr.materialIndex]) {
            resolvedColor = materialColorMap[attr.materialIndex].clone();
          }
          if (!resolvedColor && attr) {
            let oc = null;
            try { if (typeof attr.drawColor === 'function') oc = attr.drawColor(doc); } catch (e) {}
            if (!oc && attr.objectColor) oc = attr.objectColor;
            if (oc && typeof oc.r === 'number') {
              if (!(oc.r === 255 && oc.g === 255 && oc.b === 255) && !(oc.r === 0 && oc.g === 0 && oc.b === 0)) {
                resolvedColor = new THREE.Color(oc.r / 255, oc.g / 255, oc.b / 255);
              }
            }
          }
          if (!resolvedColor && attr && attr.layerIndex !== undefined) {
            const lMatIdx = layerMaterialMap[attr.layerIndex];
            if (lMatIdx !== undefined && materialColorMap[lMatIdx]) resolvedColor = materialColorMap[lMatIdx].clone();
          }
          if (!resolvedColor && attr && attr.layerIndex !== undefined && layerColorMap[attr.layerIndex]) {
            resolvedColor = layerColorMap[attr.layerIndex].clone();
          }
          if (!resolvedColor) resolvedColor = new THREE.Color(0x3b82f6);

          const material = new THREE.MeshStandardMaterial({
            color: resolvedColor, 
            roughness: 0.35, 
            metalness: 0.25, 
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1
          });
          const threeMesh = new THREE.Mesh(threeGeom, material);

          const hexVal = resolvedColor.getHex();
          const rawPartName = attr ? (attr.name || `Unit_Part_${i + 1}`) : `Unit_Part_${i + 1}`;
          threeMesh.userData = {
            name: rawPartName,
            layerName: (attr && attr.layerIndex !== undefined)
              ? (layerNameMap[attr.layerIndex] || `Layer ${attr.layerIndex}`)
              : 'Default',
            originalColor: hexVal,
            trueOriginalColor: hexVal
          };

          modelRoot.add(threeMesh);
          meshList.push(threeMesh);
        }
      } catch (objErr) {
        console.warn('Skipped object', i, objErr);
      }
    }

    if (meshList.length === 0) {
      hideLoader();
      alert('No renderable meshes found in this file.');
      return;
    }

    calibrateModelView();
    applyCurrentProfileToMeshes();
    populateColorPalette();

    const cogBanner = document.getElementById('cog-prompt-banner');
    if (cogBanner) cogBanner.style.display = 'block';

    if (originalFileName) {
      setTimeout(async () => {
        try {
          const buf = encodeModelToBinaryVTS();
          if (buf) await saveModelToStorage(originalFileName, buf);
        } catch (e) {}
      }, 200);
    }
  } catch (err) {
    hideLoader();
    alert('Render error:\n' + err.message);
  }
}

function convertRhinoMeshToThree(rMesh) {
  const geom = new THREE.BufferGeometry();
  const vertices = rMesh.vertices();
  const faces = rMesh.faces();
  const positions = [];
  for (let i = 0; i < faces.count; i++) {
    const face = faces.get(i);
    const pA = vertices.get(face[0]);
    const pB = vertices.get(face[1]);
    const pC = vertices.get(face[2]);
    positions.push(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], pC[0], pC[1], pC[2]);
    if (face[2] !== face[3]) {
      const pD = vertices.get(face[3]);
      positions.push(pA[0], pA[1], pA[2], pC[0], pC[1], pC[2], pD[0], pD[1], pD[2]);
    }
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geom;
}

// ═══════════════════════════════════════════════════════════
// 5. CAMERA PRESETS & NAVIGATION MODES (ORBIT / PIVOT / LOOK)
// ═══════════════════════════════════════════════════════════
function showTemporaryPivotPin(worldPos) {
  if (pivotIndicatorPin) {
    pointMarkersGroup.remove(pivotIndicatorPin);
    pivotIndicatorPin = null;
  }
  if (pivotIndicatorTimer) clearTimeout(pivotIndicatorTimer);

  pivotIndicatorPin = createScreenSpacePin(worldPos, 0x10b981);
  pivotIndicatorTimer = setTimeout(() => {
    if (pivotIndicatorPin) {
      pointMarkersGroup.remove(pivotIndicatorPin);
      pivotIndicatorPin = null;
    }
  }, 1200);
}

function findCenterScreenHitPoint() {
  const visibleMeshes = meshList.filter(m => m.visible);
  if (visibleMeshes.length === 0) return null;

  const raycaster = new THREE.Raycaster();
  const sampleCoords = [
    [0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]
  ];
  for (let i = 0; i < sampleCoords.length; i++) {
    raycaster.setFromCamera(new THREE.Vector2(sampleCoords[i][0], sampleCoords[i][1]), camera);
    const hits = raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0) return hits[0].point.clone();
  }
  return null;
}

function setNavigationMode(mode) {
  navMode = mode;
  const btnNav = document.getElementById('btn-freeze-orbit');

  if (mode === 'orbit') {
    controls.rotateSpeed = 0.65;
    if (!modelBBox.isEmpty()) controls.target.copy(modelBBox.getCenter(new THREE.Vector3()));
    if (btnNav) {
      btnNav.innerText = 'ORBIT';
      btnNav.classList.remove('active-freeze', 'active-xray');
    }
  } else if (mode === 'pivot') {
    controls.rotateSpeed = 0.65;
    const hitPt = findCenterScreenHitPoint();
    if (hitPt) {
      controls.target.copy(hitPt);
      showTemporaryPivotPin(hitPt);
    } else {
      const fwd = new THREE.Vector3();
      camera.getWorldDirection(fwd);
      controls.target.copy(camera.position).addScaledVector(fwd, 1500);
    }
    if (btnNav) {
      btnNav.innerText = 'PIVOT';
      btnNav.classList.remove('active-freeze');
      btnNav.classList.add('active-xray');
    }
  } else if (mode === 'look') {
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    controls.target.copy(camera.position).addScaledVector(fwd, 10);
    controls.rotateSpeed = -0.35;
    if (btnNav) {
      btnNav.innerText = 'LOOK';
      btnNav.classList.remove('active-xray');
      btnNav.classList.add('active-freeze');
    }
  }

  controls.update();
  updateControlsLockState();
}

function setCameraView(preset) {
  const bbox = new THREE.Box3().setFromObject(modelRoot);
  if (bbox.isEmpty()) return;

  if (navMode !== 'orbit') {
    navMode = 'orbit';
    controls.rotateSpeed = 0.65;
    const btnNav = document.getElementById('btn-freeze-orbit');
    if (btnNav) {
      btnNav.innerText = 'ORBIT';
      btnNav.classList.remove('active-freeze', 'active-xray');
    }
  }

  const center = bbox.getCenter(new THREE.Vector3());
  const size = bbox.getSize(new THREE.Vector3());
  const d = (Math.max(size.x, size.y, size.z) || 1000) * 1.8;

  controls.target.copy(center);

  if (preset === 'top') {
    camera.position.set(center.x, center.y, center.z + d);
    camera.up.set(0, 1, 0);
  } else if (preset === 'side') {
    camera.position.set(center.x, center.y - d, center.z);
    camera.up.set(0, 0, 1);
  } else if (preset === 'front') {
    camera.position.set(center.x + d, center.y, center.z);
    camera.up.set(0, 0, 1);
  } else if (preset === 'iso') {
    camera.up.set(0, 0, 1);
    camera.position.set(center.x + d * 0.85, center.y - d * 0.85, center.z + d * 0.75);
  }

  camera.lookAt(center);
  controls.update();
}

// ═══════════════════════════════════════════════════════════
// 6. CRISP CIRCULAR PINS & TRUE SHARP-EDGE CAD OSNAP
// ═══════════════════════════════════════════════════════════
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
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    map: getPinTexture(),
    size: PIN_SIZE_CSS * dpr,
    sizeAttenuation: false,
    transparent: true,
    alphaTest: 0.15,
    depthTest: false
  });
  const point = new THREE.Points(geom, mat);
  pointMarkersGroup.add(point);
  return point;
}

// Extracts and caches ONLY true sharp feature edges (dihedral >= 28°) & sharp corners,
// completely ignoring flat internal triangulation diagonals that cause false snaps.
function getSharpSnapData(m) {
  if (!m || !m.geometry) return null;
  if (m.userData._sharpSnapCache) return m.userData._sharpSnapCache;

  let edgeArray = null;
  if (m.isLineSegments) {
    const posAttr = m.geometry.attributes && m.geometry.attributes.position;
    if (!posAttr || posAttr.count < 2) return null;
    edgeArray = new Float32Array(posAttr.array);
  } else if (m.isMesh) {
    const eg = new THREE.EdgesGeometry(m.geometry, 28);
    const posAttr = eg.attributes && eg.attributes.position;
    if (posAttr && posAttr.count >= 2) {
      edgeArray = new Float32Array(posAttr.array);
    }
    eg.dispose();
  }

  if (!edgeArray || edgeArray.length < 6) {
    m.userData._sharpSnapCache = { edges: new Float32Array(0), corners: new Float32Array(0) };
    return m.userData._sharpSnapCache;
  }

  const cornerMap = new Set();
  const cornerList = [];
  for (let i = 0; i < edgeArray.length; i += 3) {
    const x = edgeArray[i], y = edgeArray[i + 1], z = edgeArray[i + 2];
    const key = `${Math.round(x * 20)}_${Math.round(y * 20)}_${Math.round(z * 20)}`;
    if (!cornerMap.has(key)) {
      cornerMap.add(key);
      cornerList.push(x, y, z);
    }
  }

  m.userData._sharpSnapCache = {
    edges: edgeArray,
    corners: new Float32Array(cornerList)
  };
  return m.userData._sharpSnapCache;
}

function findMagneticSnapPoint(screenX, screenY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const relX = screenX - rect.left;
  const relY = screenY - rect.top;

  const mouse = new THREE.Vector2(
    (relX / rect.width) * 2 - 1,
    -(relY / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(mouse, camera);

  const visibleMeshes = meshList.filter(m => m.visible);
  if (visibleMeshes.length === 0) return null;

  const hits = raycaster.intersectObjects(visibleMeshes, false);
  const primaryHit = hits.length > 0 ? hits[0] : null;
  const frontHitDist = primaryHit ? primaryHit.distance : Infinity;

  // Gather front-facing candidate meshes (hit meshes + outer silhouette meshes near cursor ray)
  const candidateMeshes = [];
  const addedSet = new Set();

  for (let i = 0; i < hits.length && i < 6; i++) {
    const obj = hits[i].object;
    if (obj && !addedSet.has(obj) && hits[i].distance <= frontHitDist + 120) {
      addedSet.add(obj);
      candidateMeshes.push(obj);
    }
  }

  // Also check meshes whose bounding sphere is near the ray (allows snapping to outer silhouette edges)
  const worldSphere = new THREE.Sphere();
  const modelSize = !modelBBox.isEmpty() ? modelBBox.getSize(new THREE.Vector3()).length() : 5000;
  const rayMargin = Math.max(modelSize * 0.015, 25);

  for (let i = 0; i < visibleMeshes.length; i++) {
    const m = visibleMeshes[i];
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

  const CORNER_MAX_PX = 20;
  const EDGE_MAX_PX = 16;

  let bestCornerScore = CORNER_MAX_PX;
  let bestCornerPt = null;
  let bestCornerObj = null;

  let bestEdgeScore = EDGE_MAX_PX;
  let bestEdgePt = null;
  let bestEdgeObj = null;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vProj = new THREE.Vector3();
  const ptOnRay = new THREE.Vector3();
  const ptOnSeg = new THREE.Vector3();

  for (let mIdx = 0; mIdx < candidateMeshes.length; mIdx++) {
    const m = candidateMeshes[mIdx];
    const snapData = getSharpSnapData(m);
    if (!snapData) continue;

    m.updateMatrixWorld(true);
    const matW = m.matrixWorld;
    const isPrimaryObj = primaryHit && (m === primaryHit.object);

    // 1. Evaluate True Sharp Corners
    const corners = snapData.corners;
    for (let i = 0; i < corners.length; i += 3) {
      vA.set(corners[i], corners[i + 1], corners[i + 2]).applyMatrix4(matW);
      const camDist = camera.position.distanceTo(vA);

      // Ignore corners hidden well behind the front-most hit surface
      if (isFinite(frontHitDist) && camDist > frontHitDist + 35) continue;

      vProj.copy(vA).project(camera);
      if (vProj.z < -1 || vProj.z > 1) continue;

      const sx = ((vProj.x + 1) * rect.width) * 0.5;
      const sy = ((-vProj.y + 1) * rect.height) * 0.5;
      const pxDist = Math.hypot(sx - relX, sy - relY);

      if (pxDist < CORNER_MAX_PX) {
        const score = pxDist - (isPrimaryObj ? 1.5 : 0);
        if (score < bestCornerScore) {
          bestCornerScore = score;
          bestCornerPt = vA.clone();
          bestCornerObj = m;
        }
      }
    }

    // 2. Evaluate True Sharp Feature Edges (Perspective-Accurate Ray-to-Segment)
    const edges = snapData.edges;
    for (let i = 0; i < edges.length; i += 6) {
      vA.set(edges[i], edges[i + 1], edges[i + 2]).applyMatrix4(matW);
      vB.set(edges[i + 3], edges[i + 4], edges[i + 5]).applyMatrix4(matW);

      raycaster.ray.distanceSqToSegment(vA, vB, ptOnRay, ptOnSeg);
      const camDist = camera.position.distanceTo(ptOnSeg);

      // Ignore back-side edges occluded behind the front surface
      if (isFinite(frontHitDist) && camDist > frontHitDist + 35) continue;

      vProj.copy(ptOnSeg).project(camera);
      if (vProj.z < -1 || vProj.z > 1) continue;

      const sx = ((vProj.x + 1) * rect.width) * 0.5;
      const sy = ((-vProj.y + 1) * rect.height) * 0.5;
      const pxDist = Math.hypot(sx - relX, sy - relY);

      if (pxDist < EDGE_MAX_PX) {
        const score = pxDist - (isPrimaryObj ? 1.2 : 0);
        if (score < bestEdgeScore) {
          bestEdgeScore = score;
          bestEdgePt = ptOnSeg.clone();
          bestEdgeObj = m;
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

  if (bestCornerPt) {
    return {
      point: bestCornerPt,
      object: bestCornerObj,
      faceNormal: getHitNormal(bestCornerObj),
      snapType: 'corner',
      isCorner: true
    };
  }

  if (bestEdgePt) {
    return {
      point: bestEdgePt,
      object: bestEdgeObj,
      faceNormal: getHitNormal(bestEdgeObj),
      snapType: 'edge',
      isCorner: false
    };
  }

  if (primaryHit) {
    return {
      point: primaryHit.point.clone(),
      object: primaryHit.object,
      faceNormal: getHitNormal(primaryHit.object),
      snapType: 'surface',
      isCorner: false
    };
  }

  return null;
}

// ═══════════════════════════════════════════════════════════
// HOLD RING & HIGH-DPI MAGNIFIER LOUPE ENGINE
// ═══════════════════════════════════════════════════════════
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
  if (!isInspectingLoupe) return;
  const loupeEl = document.getElementById('magnifier-loupe');
  const loupeCanvas = document.getElementById('loupe-canvas');
  if (!loupeEl || !loupeCanvas) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

  ctx.fillStyle = isDarkMode ? '#000000' : '#f1f5f9';
  ctx.fillRect(0, 0, back, back);

  const snap = findMagneticSnapPoint(screenX, screenY);
  if (!snap) return;
  activeSnappedPoint = snap;

  const p = snap.point.clone().project(camera);
  const rw = renderer.domElement.width;
  const rh = renderer.domElement.height;
  const cx = (p.x * 0.5 + 0.5) * rw;
  const cy = (-p.y * 0.5 + 0.5) * rh;
  const scale = back / LOUPE_SRC_PX;

  let sx = cx - LOUPE_SRC_PX / 2, sy = cy - LOUPE_SRC_PX / 2;
  let sw = LOUPE_SRC_PX, sh = LOUPE_SRC_PX;
  let dx = 0, dy = 0;
  if (sx < 0) { dx = -sx * scale; sw += sx; sx = 0; }
  if (sy < 0) { dy = -sy * scale; sh += sy; sy = 0; }
  if (sx + sw > rw) sw = rw - sx;
  if (sy + sh > rh) sh = rh - sy;

  try {
    renderer.render(scene, camera);
    if (sw > 0 && sh > 0) {
      ctx.drawImage(renderer.domElement, sx, sy, sw, sh, dx, dy, sw * scale, sh * scale);
    }
  } catch (e) {}

  const c = back / 2, u = dpr;
  const arm = 18 * u, gap = 9 * u;
  const segs = [
    [c - arm, c, c - gap, c], [c + gap, c, c + arm, c],
    [c, c - arm, c, c - gap], [c, c + gap, c, c + arm]
  ];
  ctx.save();
  ctx.lineCap = 'round';
  [[isDarkMode ? '#000000' : '#ffffff', 3.4 * u], ['#38bdf8', 1.6 * u]].forEach(([col, w]) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath();
    segs.forEach(([x1, y1, x2, y2]) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); });
    ctx.stroke();
  });

  const symCol = snap.snapType === 'corner' ? '#10b981' : snap.snapType === 'edge' ? '#0284c7' : '#f59e0b';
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
  ctx.restore();
}

function hideLoupe() {
  cancelPickTimer();
  isInspectingLoupe = false;
  const loupeEl = document.getElementById('magnifier-loupe');
  if (loupeEl) loupeEl.style.display = 'none';
}

// ═══════════════════════════════════════════════════════════
// 7. COLOR PALETTE CONTROLLER + AUTO-COLOR TOGGLE BUTTON
// ═══════════════════════════════════════════════════════════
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
      document.getElementById('swatch-picker').style.display = 'block';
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
      applyAutoColorState(!isAutoColorEnabled);
    });

    const dotsContainer = document.getElementById('model-color-dots');
    if (dotsContainer && dotsContainer.parentNode === drawer) {
      dotsContainer.insertAdjacentElement('afterend', autoBtn);
    } else {
      drawer.appendChild(autoBtn);
    }
  }

  document.querySelectorAll('.swatch-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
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
      document.getElementById('swatch-picker').style.display = 'none';

      if (currentLoadedFileName) {
        try {
          const buf = encodeModelToBinaryVTS();
          if (buf) await saveModelToStorage(currentLoadedFileName, buf);
        } catch (err) {}
      }
    });
  });
}

// ═══════════════════════════════════════════════════════════
// 8. PROFILE, GRAPHICS QUALITY & 4-STAGE MODE CYCLE
//    0: MODE (Normal) -> 1: X-RAY -> 2: SHELL -> 3: STRUCT
// ═══════════════════════════════════════════════════════════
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

  if (stage === 0) {
    // 0: Normal Solid Model -> Button shows "MODE"
    meshList.forEach(m => {
      m.visible = true;
      setMeshTransparency(m, false, 1.0);
    });
    if (btnXray) {
      btnXray.innerText = 'MODE';
      btnXray.classList.remove('active-xray');
    }
  } else if (stage === 1) {
    // 1st Tap: X-RAY (Outer shell & top deck plates transparent, internal structure solid)
    if (hasBothGroups) {
      shellMeshes.forEach(m => {
        m.visible = true;
        setMeshTransparency(m, true, 0.22);
      });
      structureMeshes.forEach(m => {
        m.visible = true;
        setMeshTransparency(m, false, 1.0);
      });
    } else {
      meshList.forEach(m => {
        m.visible = true;
        setMeshTransparency(m, true, 0.35);
      });
    }
    if (btnXray) {
      btnXray.innerText = 'X-RAY';
      btnXray.classList.add('active-xray');
    }
  } else if (stage === 2) {
    // 2nd Tap: SHELL (Show ONLY outer shell & top deck plates)
    if (!hasBothGroups) {
      applyXrayStage(0);
      return;
    }
    shellMeshes.forEach(m => {
      m.visible = true;
      setMeshTransparency(m, false, 1.0);
    });
    structureMeshes.forEach(m => { m.visible = false; });
    if (btnXray) {
      btnXray.innerText = 'SHELL';
      btnXray.classList.add('active-xray');
    }
  } else if (stage === 3) {
    // 3rd Tap: STRUCT (Hide outer shell & top deck plates, show ONLY internal structure)
    if (!hasBothGroups) {
      applyXrayStage(0);
      return;
    }
    shellMeshes.forEach(m => { m.visible = false; });
    structureMeshes.forEach(m => {
      m.visible = true;
      setMeshTransparency(m, false, 1.0);
    });
    if (btnXray) {
      btnXray.innerText = 'STRUCT';
      btnXray.classList.add('active-xray');
    }
  }
}

function cycleXrayMode() {
  if (meshList.length === 0) return;
  const nextStage = (xrayStage + 1) % 4;
  applyXrayStage(nextStage);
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
    if (activeProfile === 'LITE') {
      m.material.roughness = 0.5;
      m.material.metalness = 0.1;
    } else {
      m.material.roughness = 0.35;
      m.material.metalness = 0.25;
    }
    m.material.needsUpdate = true;
  });
  if (xrayStage > 0) {
    applyXrayStage(xrayStage);
  }
}

// ═══════════════════════════════════════════════════════════
// 9. COMPLETE MEASUREMENT & CALIPER LOGIC + ORBIT LOCK TOGGLE
// ═══════════════════════════════════════════════════════════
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
    if (clearBtn && clearBtn.parentNode) {
      clearBtn.insertAdjacentElement('afterend', btn);
    } else {
      panel.appendChild(btn);
    }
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

function registerMeasurementPoint(worldPt) {
  if (measurePoints.length >= 2) clearMeasurements();
  measurePoints.push(worldPt);

  const pin = createScreenSpacePin(worldPt, 0x0284c7);
  pinMarkers.push(pin);

  if (measurePoints.length === 1) {
    const p1Disp = document.getElementById('p1-coords-display');
    if (p1Disp) p1Disp.innerText = `P1: [${worldPt.x.toFixed(1)}, ${worldPt.y.toFixed(1)}, ${worldPt.z.toFixed(1)}]`;
  } else if (measurePoints.length === 2) {
    const p2Disp = document.getElementById('p2-coords-display');
    if (p2Disp) p2Disp.innerText = `P2: [${worldPt.x.toFixed(1)}, ${worldPt.y.toFixed(1)}, ${worldPt.z.toFixed(1)}]`;

    const lineGeom = new THREE.BufferGeometry().setFromPoints(measurePoints);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x0284c7, linewidth: 2, depthTest: false });
    measureLine = new THREE.Line(lineGeom, lineMat);
    scene.add(measureLine);

    const [p1, p2] = measurePoints;
    document.getElementById('val-dist').innerText = p1.distanceTo(p2).toFixed(1);
    document.getElementById('val-dx').innerText = Math.abs(p2.x - p1.x).toFixed(1);
    document.getElementById('val-dy').innerText = Math.abs(p2.y - p1.y).toFixed(1);
    document.getElementById('val-dz').innerText = Math.abs(p2.z - p1.z).toFixed(1);
  }
}

function clearMeasurements() {
  pinMarkers.forEach(p => pointMarkersGroup.remove(p));
  pinMarkers = [];
  if (measureLine) { scene.remove(measureLine); measureLine = null; }
  measurePoints = [];
  document.getElementById('val-dist').innerText = '0.0';
  document.getElementById('val-dx').innerText = '0.0';
  document.getElementById('val-dy').innerText = '0.0';
  document.getElementById('val-dz').innerText = '0.0';
  const p1Disp = document.getElementById('p1-coords-display');
  const p2Disp = document.getElementById('p2-coords-display');
  if (p1Disp) p1Disp.innerText = 'P1: [---, ---, ---]';
  if (p2Disp) p2Disp.innerText = 'P2: [---, ---, ---]';
}

function registerCoordinatePoint(worldPt) {
  clearCoordinatePoint();
  coordMarker = createScreenSpacePin(worldPt, 0x059669);
  document.getElementById('inp-coord-x').value = worldPt.x.toFixed(1);
  document.getElementById('inp-coord-y').value = worldPt.y.toFixed(1);
  document.getElementById('inp-coord-z').value = worldPt.z.toFixed(1);
}

function clearCoordinatePoint() {
  if (coordMarker) { pointMarkersGroup.remove(coordMarker); coordMarker = null; }
}

function jumpToInputCoordinates() {
  const x = parseFloat(document.getElementById('inp-coord-x').value);
  const y = parseFloat(document.getElementById('inp-coord-y').value);
  const z = parseFloat(document.getElementById('inp-coord-z').value);
  if (isNaN(x) || isNaN(y) || isNaN(z)) {
    alert('Please enter valid X, Y, and Z numeric coordinates.');
    return;
  }
  const targetPt = new THREE.Vector3(x, y, z);
  registerCoordinatePoint(targetPt);
  controls.target.copy(targetPt);
  controls.update();
}

// ═══════════════════════════════════════════════════════════
// 10. GIRTH (DELEGATED TO vts-core.js) & ANGLE FINDER
// ═══════════════════════════════════════════════════════════
function registerGirthPoint(worldPt, meshObj, faceNormal = null) {
  if (girthPoints.length >= 2) clearGirthMeasurement();
  girthPoints.push({
    pt: worldPt.clone(),
    mesh: meshObj,
    faceNormal: faceNormal ? faceNormal.clone() : null
  });

  const pin = createScreenSpacePin(worldPt, 0xd97706);
  girthMarkers.push(pin);

  if (girthPoints.length === 2) {
    const res = getVtsCore().computeSectionGirth({
      p1: girthPoints[0].pt,
      p2: girthPoints[1].pt,
      mesh1: girthPoints[0].mesh,
      mesh2: girthPoints[1].mesh,
      n1: girthPoints[0].faceNormal,
      n2: girthPoints[1].faceNormal,
      camera,
      modelBBox
    });

    document.getElementById('val-girth-chord').innerText = res.chordDist.toFixed(1) + ' mm';

    const gGeom = new THREE.BufferGeometry().setFromPoints(res.pathPoints);
    const gMat = new THREE.LineBasicMaterial({ color: 0xd97706, linewidth: 3, depthTest: false });
    girthLine = new THREE.Line(gGeom, gMat);
    scene.add(girthLine);

    document.getElementById('val-girth-arc').innerText =
      res.finalArc.toFixed(1) + (res.isFallback ? ' mm (Approx)' : ' mm');
  }
}

function clearGirthMeasurement() {
  girthMarkers.forEach(p => pointMarkersGroup.remove(p));
  girthMarkers = [];
  if (girthLine) { scene.remove(girthLine); girthLine = null; }
  girthPoints = [];
  document.getElementById('val-girth-arc').innerText = '0.0 mm';
  document.getElementById('val-girth-chord').innerText = '0.0 mm';
}

function registerAnglePoint(worldPt) {
  if (anglePoints.length >= 3) clearAngleMeasurement();
  anglePoints.push(worldPt);

  const pinColors = [0x38bdf8, 0x7c3aed, 0xf43f5e];
  const pin = createScreenSpacePin(worldPt, pinColors[anglePoints.length - 1]);
  angleMarkers.push(pin);

  if (anglePoints.length === 3) {
    const [p1, pV, p3] = anglePoints;
    const lineMat = new THREE.LineBasicMaterial({ color: 0x7c3aed, linewidth: 2, depthTest: false });
    const l1 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pV, p1]), lineMat);
    const l2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pV, p3]), lineMat);
    scene.add(l1); scene.add(l2);
    angleLines.push(l1, l2);

    const vA = new THREE.Vector3().subVectors(p1, pV).normalize();
    const vB = new THREE.Vector3().subVectors(p3, pV).normalize();
    const deg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(vA.dot(vB), -1, 1)));
    document.getElementById('val-angle-deg').innerText = deg.toFixed(2) + '°';
  }
}

function clearAngleMeasurement() {
  angleMarkers.forEach(p => pointMarkersGroup.remove(p));
  angleMarkers = [];
  angleLines.forEach(l => scene.remove(l));
  angleLines = [];
  anglePoints = [];
  document.getElementById('val-angle-deg').innerText = '0.00°';
}

// ═══════════════════════════════════════════════════════════
// 11. INSPECT (SINGLE-LINE L x B x T + COG THK + MULTI-SELECT TICK)
// ═══════════════════════════════════════════════════════════
const STEEL_DENSITY = 7.85e-6;

function setupCompactInspectDimensions() {
  const bxEl = document.getElementById('part-bx');
  const byEl = document.getElementById('part-by');
  const bzEl = document.getElementById('part-bz');
  if (!bxEl || !byEl || !bzEl) return;

  const rowX = bxEl.closest('div');
  const rowY = byEl.closest('div');
  const rowZ = bzEl.closest('div');
  const parent = rowX && rowX.parentElement;

  if (parent && rowX && rowY && rowZ && rowX !== rowY && rowY !== rowZ) {
    if (parent.children.length === 3 && parent.id !== 'inspect-panel') {
      parent.style.display = 'flex';
      parent.style.alignItems = 'center';
      parent.style.justifyContent = 'space-between';
      parent.style.padding = '5px 8px';
      parent.innerHTML = `
        <span style="font-weight:700; font-size:11px; opacity:0.85;">L × B × T (X,Y,Z):</span>
        <span id="part-lbt-val" style="font-weight:800; font-size:12px; color:#0284c7; font-family:monospace;">---</span>
      `;
    } else {
      rowY.style.display = 'none';
      rowZ.style.display = 'none';
      rowX.style.display = 'flex';
      rowX.style.alignItems = 'center';
      rowX.style.justifyContent = 'space-between';
      rowX.style.gridColumn = '1 / -1';
      rowX.innerHTML = `
        <span style="font-weight:700; font-size:11px; opacity:0.85;">L × B × T (X,Y,Z):</span>
        <span id="part-lbt-val" style="font-weight:800; font-size:12px; color:#0284c7; font-family:monospace;">---</span>
      `;
    }
  }
}

function fmtDimVal(v) {
  return Number(v.toFixed(1)).toString();
}

function handleInspectClick(hit) {
  selectedObject = hit.object;
  meshList.forEach(m => {
    if (m.material && m.material.emissive) {
      if (selectedPartsSet.has(m)) m.material.emissive.setHex(0x1d4ed8);
      else m.material.emissive.setHex(0x000000);
    }
  });
  if (selectedObject.material && selectedObject.material.emissive) {
    selectedObject.material.emissive.setHex(0x38bdf8);
  }

  selectedObject.geometry.computeBoundingBox();
  selectedLocalBox = selectedObject.geometry.boundingBox;
  const size = new THREE.Vector3();
  selectedLocalBox.getSize(size);

  const sortedDims = [size.x, size.y, size.z].sort((a, b) => b - a);
  const L = sortedDims[0];
  const B = sortedDims[1];
  const cogThkNum = parseFloat(selectedObject.userData.cogThickness);
  const T = (!isNaN(cogThkNum) && cogThkNum > 0) ? cogThkNum : sortedDims[2];

  const lbtEl = document.getElementById('part-lbt-val');
  if (lbtEl) {
    lbtEl.innerText = `${fmtDimVal(L)} × ${fmtDimVal(B)} × ${fmtDimVal(T)} mm`;
  } else {
    const bx = document.getElementById('part-bx');
    const by = document.getElementById('part-by');
    const bz = document.getElementById('part-bz');
    if (bx) bx.innerText = fmtDimVal(L);
    if (by) by.innerText = fmtDimVal(B);
    if (bz) bz.innerText = fmtDimVal(T);
  }

  const calcT = Math.max(T, 0.5);
  const weightKg = (L * B * calcT * 0.7) * STEEL_DENSITY;
  const fallbackWeight = (weightKg < 1) ? (weightKg * 1000).toFixed(0) + ' g' : (weightKg < 1000) ? weightKg.toFixed(2) + ' KG' : (weightKg / 1000).toFixed(3) + ' T';

  document.getElementById('meta-part-name').innerText = selectedObject.userData.name || 'Ship Part';
  document.getElementById('meta-part-layer').innerText = selectedObject.userData.layerName || 'Default';
  document.getElementById('meta-part-weight').innerText = selectedObject.userData.cogWeight || fallbackWeight;
  document.getElementById('meta-part-perim').innerText = selectedObject.userData.cogDesc || (2 * (L + B)).toFixed(1) + ' mm';
}

function clearInspectSelection() {
  selectedObject = null;
  selectedLocalBox = null;
  clearDimensionHelper();

  meshList.forEach(m => {
    if (m.material && m.material.emissive) {
      m.material.emissive.setHex(selectedPartsSet.has(m) ? 0x1d4ed8 : 0x000000);
    }
  });

  document.getElementById('meta-part-name').innerText = '---';
  document.getElementById('meta-part-layer').innerText = '---';
  document.getElementById('meta-part-weight').innerText = '---';
  document.getElementById('meta-part-perim').innerText = '---';
  const lbtEl = document.getElementById('part-lbt-val');
  if (lbtEl) lbtEl.innerText = '---';
}

function applyMultiSelectionVisibility(latestMesh = null) {
  if (selectedPartsSet.size === 0) {
    meshList.forEach(m => {
      m.visible = true;
      if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
    });
    clearInspectSelection();
    return;
  }

  const combinedBox = new THREE.Box3();
  meshList.forEach(m => {
    const isPicked = selectedPartsSet.has(m);
    m.visible = isPicked;
    if (m.material && m.material.emissive) {
      m.material.emissive.setHex(isPicked ? 0x1d4ed8 : 0x000000);
    }
    if (isPicked) combinedBox.expandByObject(m);
  });

  if (latestMesh && selectedPartsSet.has(latestMesh)) {
    handleInspectClick({ object: latestMesh });
  }

  if (!combinedBox.isEmpty()) {
    const center = combinedBox.getCenter(new THREE.Vector3());
    const size = combinedBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 250);
    const dist = maxDim * 2.2;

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
    m.visible = (m === targetMesh);
  });

  handleInspectClick({ object: targetMesh });

  const box = new THREE.Box3().setFromObject(targetMesh);
  if (!box.isEmpty()) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 250);
    const dist = maxDim * 2.2;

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
      resultsBox.innerHTML = '';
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
        if (!seen.has(m)) {
          seen.add(m);
          matches.push(m);
        }
      });
      matches = matches.slice(0, 40);
    }

    if (matches.length === 0) {
      resultsBox.innerHTML = '<div class="search-res-item"><div class="search-res-sub">No matching part or description found</div></div>';
      resultsBox.style.display = 'block';
      return;
    }

    resultsBox.innerHTML = '';

    if (selectedPartsSet.size > 0) {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:6px 10px; background:rgba(2,132,199,0.16); border-bottom:1px solid rgba(148,163,184,0.25); font-size:11px; font-weight:700; position:sticky; top:0; z-index:2;';
      bar.innerHTML = `
        <span style="color:#0284c7;">✓ ${selectedPartsSet.size} Part(s) Selected</span>
        <button type="button" id="btn-clear-ticks" style="padding:2px 8px; border-radius:4px; border:1px solid #ef4444; background:#ef4444; color:#fff; font-size:10px; font-weight:700; cursor:pointer;">Clear Ticks</button>
      `;
      bar.querySelector('#btn-clear-ticks').addEventListener('click', (e) => {
        e.stopPropagation();
        selectedPartsSet.clear();
        applyMultiSelectionVisibility();
        renderSearchList();
      });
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

      chk.addEventListener('click', (e) => {
        e.stopPropagation();
      });

      chk.addEventListener('change', (e) => {
        e.stopPropagation();
        if (chk.checked) {
          selectedPartsSet.add(m);
          applyMultiSelectionVisibility(m);
        } else {
          selectedPartsSet.delete(m);
          const nextMesh = selectedPartsSet.size > 0 ? Array.from(selectedPartsSet).pop() : null;
          applyMultiSelectionVisibility(nextMesh);
        }
        renderSearchList();
      });

      const infoWrap = document.createElement('div');
      infoWrap.style.cssText = 'flex:1; min-width:0; cursor:pointer;';

      const titleText = m.userData.cogDesc
        ? `${m.userData.name} — ${m.userData.cogDesc}`
        : (m.userData.name || 'Part');
      const subText = `Panel: ${m.userData.layerName || 'Default'}${m.userData.cogWeight ? ' • Weight: ' + m.userData.cogWeight : ''}`;

      infoWrap.innerHTML = `
        <div class="search-res-main">${titleText}</div>
        <div class="search-res-sub">${subText}</div>
      `;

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

      div.appendChild(chk);
      div.appendChild(infoWrap);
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
        m.visible = true;
        if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
      });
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

  function makeLine(a, b, color) {
    return new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([a, b]),
      new THREE.LineBasicMaterial({ color, linewidth: 2, depthTest: false })
    );
  }
  if (axis === 'x') dimensionLinesGroup.add(makeLine(p0, pX, 0x0284c7));
  else if (axis === 'y') dimensionLinesGroup.add(makeLine(p0, pY, 0x059669));
  else if (axis === 'z') dimensionLinesGroup.add(makeLine(p0, pZ, 0xe11d48));
}

function clearDimensionHelper() {
  while (dimensionLinesGroup.children.length > 0) {
    dimensionLinesGroup.remove(dimensionLinesGroup.children[0]);
  }
}

// ═══════════════════════════════════════════════════════════
// 12. COMPOUND MULTI-AXIS SECTION CUTTER (X, Y, Z INDEPENDENT)
// ═══════════════════════════════════════════════════════════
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
    if (cutX) cutX.classList.toggle('active-axis', axis === 'x');
    if (cutY) cutY.classList.toggle('active-axis', axis === 'y');
    if (cutZ) cutZ.classList.toggle('active-axis', axis === 'z');

    if (clipActiveState[axis]) {
      const c = clipPlanes[axis].constant;
      const val = (clipInverts[axis] < 0) ? c : -c;
      inputVal.value = val.toFixed(1);
    } else {
      inputVal.value = '';
    }
  }

  if (cutX) cutX.addEventListener('click', () => setAxis('x'));
  if (cutY) cutY.addEventListener('click', () => setAxis('y'));
  if (cutZ) cutZ.addEventListener('click', () => setAxis('z'));

  if (flipBtn) {
    flipBtn.addEventListener('click', () => {
      clipInverts[currentCutAxis] *= -1;
      updateClipPlane();
    });
  }

  if (slider) slider.addEventListener('input', updateClipPlane);

  if (btnGo) {
    btnGo.addEventListener('click', () => {
      const val = parseFloat(inputVal.value);
      if (!isNaN(val)) setCutToExactCoordinate(val);
    });
  }

  if (resetCutBtn) {
    resetCutBtn.addEventListener('click', () => resetAllClippingPlanes());
  }
}

function updateClipPlane() {
  const slider = document.getElementById('cut-slider');
  const inputVal = document.getElementById('cut-manual-input');
  if (!slider || !inputVal) return;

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
  clipPlanes[currentCutAxis].normal.copy(normal);
  clipPlanes[currentCutAxis].constant = (inv < 0) ? targetCoord : -targetCoord;
  inputVal.value = targetCoord.toFixed(1);

  applyCompoundClippingPlanes();
}

function setCutToExactCoordinate(exactCoord) {
  clipActiveState[currentCutAxis] = true;
  const min = modelBBox.min, max = modelBBox.max;
  let minVal = 0, maxVal = 0;

  if (currentCutAxis === 'x') { minVal = min.x; maxVal = max.x; }
  else if (currentCutAxis === 'y') { minVal = min.y; maxVal = max.y; }
  else { minVal = min.z; maxVal = max.z; }

  const clamped = Math.max(minVal, Math.min(maxVal, exactCoord));
  const percent = ((clamped - minVal) / Math.max(maxVal - minVal, 0.0001)) * 100;
  document.getElementById('cut-slider').value = percent;
  updateClipPlane();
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

function resetAllClippingPlanes() {
  clipActiveState.x = false;
  clipActiveState.y = false;
  clipActiveState.z = false;
  clipInverts.x = -1; clipInverts.y = -1; clipInverts.z = -1;

  document.getElementById('cut-slider').value = 100;
  document.getElementById('cut-manual-input').value = '';

  meshList.forEach(m => {
    if (m.material) {
      m.material.clippingPlanes = [];
      m.material.needsUpdate = true;
    }
  });
  if (sharedEdgeMaterial) {
    sharedEdgeMaterial.clippingPlanes = [];
    sharedEdgeMaterial.needsUpdate = true;
  }
}

// ═══════════════════════════════════════════════════════════
// 13. RECENT MODELS MODAL UI
// ═══════════════════════════════════════════════════════════
async function showRecentModal() {
  const container = document.getElementById('recent-list-container');
  if (!container) return;
  container.innerHTML = '<div style="text-align:center; padding:20px; font-size:12px; color:#64748b;">Loading recent files...</div>';
  document.getElementById('recent-modal').style.display = 'flex';

  const items = await getAllRecentModels();

  if (!items || items.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding:30px 10px; color:#64748b; font-size:12px;">
        No recently opened 3D models found.<br>Click <b>Open</b> to load a file.
      </div>`;
    return;
  }

  container.innerHTML = '';
  items.forEach(item => {
    const dateStr = new Date(item.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
    const div = document.createElement('div');
    div.className = 'recent-item';
    div.innerHTML = `
      <div class="recent-item-info">
        <div class="recent-item-title">${item.name}</div>
        <div class="recent-item-meta">${item.size} • ${dateStr}</div>
      </div>
      <button class="recent-del-btn" title="Remove">&times;</button>
    `;

    div.querySelector('.recent-item-info').addEventListener('click', () => {
      document.getElementById('recent-modal').style.display = 'none';
      currentLoadedFileName = item.name.toLowerCase();
      document.getElementById('active-file-display').innerText = currentLoadedFileName;
      showLoader(`Loading ${item.name}...`);

      setTimeout(() => {
        try {
          const u8 = new Uint8Array(item.buffer);
          const vts = getVtsCore();
          if (vts.isVTSBuffer(u8)) {
            loadBinaryVTSBuffer(item.buffer);
          } else if (rhinoReady && rhinoModule) {
            const doc = rhinoModule.File3dm.fromByteArray(u8);
            if (doc) loadRhinoDoc(doc, item.name);
            else throw new Error('Could not parse cached model data.');
          }
        } catch (err) {
          alert('Failed to open cached model:\n' + err.message);
        } finally {
          hideLoader();
        }
      }, 30);
    });

    div.querySelector('.recent-del-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      await deleteModelFromStorage(item.name);
      showRecentModal();
    });

    container.appendChild(div);
  });
}

// ═══════════════════════════════════════════════════════════
// 14. SAFE POINT PICKING (HOLD RING + NO ACCIDENTAL DROP ON MOVE)
// ═══════════════════════════════════════════════════════════
function isToolActive() {
  return ['measure', 'coords', 'angle', 'girth'].includes(currentMode);
}

function updateControlsLockState() {
  if (!controls) return;
  controls.enabled = !isFrozen;
}

function switchMode(newMode) {
  currentMode = newMode;
  clearDimensionHelper();
  hideLoupe();

  document.querySelectorAll('.mode-btn').forEach(b => {
    b.className = 'mode-btn';
  });

  const activeBtn = document.getElementById(`mode-${newMode}`);
  if (activeBtn) activeBtn.className = `mode-btn active-${newMode}`;

  document.querySelectorAll('.panel-bottom').forEach(p => p.style.display = 'none');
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

function setupEvents() {
  const dom = renderer.domElement;
  const formBtn = document.getElementById('btn-forming-iso');

  ['view', 'coords', 'measure', 'girth', 'angle', 'section', 'inspect'].forEach(m => {
    const btn = document.getElementById(`mode-${m}`);
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        switchMode(m);
      });
    }
  });

  const btnNavSwitch = document.getElementById('btn-freeze-orbit');
  if (btnNavSwitch) {
    btnNavSwitch.innerText = 'ORBIT';
    btnNavSwitch.addEventListener('click', () => {
      const nextMode = navMode === 'orbit' ? 'pivot' : (navMode === 'pivot' ? 'look' : 'orbit');
      setNavigationMode(nextMode);
    });
  }

  const btnXray = document.getElementById('btn-toggle-xray');
  if (btnXray) {
    btnXray.innerText = 'MODE';
    btnXray.addEventListener('click', cycleXrayMode);
  }

  const btnQuality = document.getElementById('btn-quality-toggle');
  if (btnQuality) {
    btnQuality.addEventListener('click', () => {
      applyQualityProfile(activeProfile === 'PRO' ? 'LITE' : 'PRO');
    });
  }

  const vZ = document.getElementById('btn-view-z');
  const vY = document.getElementById('btn-view-y');
  const vX = document.getElementById('btn-view-x');
  const vIso = document.getElementById('btn-view-iso');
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
    pill.addEventListener('click', function(e) {
      e.stopPropagation();
      this.classList.toggle('expanded');
    });
    window.addEventListener('click', (e) => {
      if (!pill.contains(e.target)) pill.classList.remove('expanded');
    });
  }

  dom.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
    pointerMovedBeyondTol = false;
    lastLoupePointer.x = e.clientX;
    lastLoupePointer.y = e.clientY;

    const isPrimary = (e.button === 0 || e.pointerType === 'touch' || e.button === undefined);

    if (isToolActive() && isPrimary) {
      if (isFrozen) {
        cancelPickTimer();
        controls.enabled = false;
        isInspectingLoupe = true;
        requestLoupeUpdate();
      } else if (e.pointerType !== 'mouse') {
        controls.enabled = true;
        cancelPickTimer();
        showHoldRing(e.clientX, e.clientY);
        pickTimer = setTimeout(() => {
          pickTimer = null;
          hideHoldRing();
          controls.enabled = false;
          isInspectingLoupe = true;
          requestLoupeUpdate();
        }, PICK_HOLD_MS);
      } else {
        controls.enabled = true;
        cancelPickTimer();
        pickTimer = setTimeout(() => {
          pickTimer = null;
          controls.enabled = false;
          isInspectingLoupe = true;
          requestLoupeUpdate();
        }, PICK_HOLD_MS);
      }
    } else {
      cancelPickTimer();
      updateControlsLockState();
    }
  });

  dom.addEventListener('pointermove', (e) => {
    const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);

    if (!isInspectingLoupe && moveDist > PICK_MOVE_TOL) {
      pointerMovedBeyondTol = true;
      cancelPickTimer();
    }

    if (isInspectingLoupe) {
      lastLoupePointer.x = e.clientX;
      lastLoupePointer.y = e.clientY;
      requestLoupeUpdate();
    }

    if (isToolActive() && !pointerMovedBeyondTol) {
      const snap = findMagneticSnapPoint(e.clientX, e.clientY);
      if (snap) {
        activeSnappedPoint = snap;
        snapCursorEl.style.left = `${e.clientX}px`;
        snapCursorEl.style.top = `${e.clientY}px`;
        snapCursorEl.style.display = 'block';
        snapCursorEl.style.borderColor = (snap.snapType === 'corner') ? '#10b981' : (snap.snapType === 'edge' ? '#0284c7' : '#f59e0b');
      } else {
        activeSnappedPoint = null;
        snapCursorEl.style.display = 'none';
      }
    } else {
      if (snapCursorEl) snapCursorEl.style.display = 'none';
    }
  });

  dom.addEventListener('pointerup', (e) => {
    const wasLoupeActive = isInspectingLoupe;
    const dx = Math.abs(e.clientX - pointerDownPos.x);
    const dy = Math.abs(e.clientY - pointerDownPos.y);
    const isStationaryTap = (!pointerMovedBeyondTol && dx <= PICK_MOVE_TOL && dy <= PICK_MOVE_TOL);

    if (isToolActive()) {
      if (wasLoupeActive || isStationaryTap) {
        let resolvedPoint = null;
        let resolvedMesh = null;
        let resolvedNormal = null;

        if (wasLoupeActive && activeSnappedPoint) {
          resolvedPoint = activeSnappedPoint.point;
          resolvedMesh = activeSnappedPoint.object;
          resolvedNormal = activeSnappedPoint.faceNormal || null;
        } else {
          const snap = findMagneticSnapPoint(e.clientX, e.clientY);
          if (snap) {
            resolvedPoint = snap.point;
            resolvedMesh = snap.object;
            resolvedNormal = snap.faceNormal || null;
          }
        }

        if (resolvedPoint) {
          if (currentMode === 'measure') registerMeasurementPoint(resolvedPoint);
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
        controls.target.copy(snap.point);
        controls.update();
        showTemporaryPivotPin(snap.point);
      }
    }

    pointerMovedBeyondTol = false;
    hideLoupe();
    updateControlsLockState();
  });

  dom.addEventListener('pointercancel', () => {
    pointerMovedBeyondTol = false;
    hideLoupe();
    updateControlsLockState();
  });

  const fileInp = document.getElementById('file-input');
  if (fileInp) fileInp.addEventListener('change', handleFileSelect);

  const cogInp = document.getElementById('cog-file-input');
  if (cogInp) cogInp.addEventListener('change', handleCogExcelUpload);

  const cogInpInspect = document.getElementById('cog-file-input-inspect');
  if (cogInpInspect) cogInpInspect.addEventListener('change', handleCogExcelUpload);

  const btnCogSkip = document.getElementById('btn-cog-skip');
  if (btnCogSkip) {
    btnCogSkip.addEventListener('click', () => {
      const banner = document.getElementById('cog-prompt-banner');
      if (banner) banner.style.display = 'none';
    });
  }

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
  if (btnCloseRecent) {
    btnCloseRecent.addEventListener('click', () => {
      document.getElementById('recent-modal').style.display = 'none';
    });
  }

  const btnJump = document.getElementById('btn-jump-coord');
  if (btnJump) btnJump.addEventListener('click', jumpToInputCoordinates);

  const btnHidePart = document.getElementById('btn-hide-part');
  if (btnHidePart) {
    btnHidePart.addEventListener('click', () => {
      if (selectedObject) { selectedObject.visible = false; clearDimensionHelper(); }
    });
  }

  const btnIsoPart = document.getElementById('btn-isolate-part');
  if (btnIsoPart) {
    btnIsoPart.addEventListener('click', () => {
      if (!selectedObject) return;
      isolateAndZoomToPart(selectedObject);
    });
  }

  const btnUnhideAll = document.getElementById('btn-unhide-all');
  if (btnUnhideAll) {
    btnUnhideAll.addEventListener('click', () => {
      selectedPartsSet.clear();
      meshList.forEach(m => {
        m.visible = true;
        if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
      });
      applyXrayStage(0);
      updateControlsLockState();
    });
  }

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

  const fInc = document.getElementById('btn-font-inc');
  const fDec = document.getElementById('btn-font-dec');
  if (fInc) {
    fInc.addEventListener('click', () => {
      if (currentScale < 1.7) {
        currentScale = +(currentScale + 0.1).toFixed(2);
        document.documentElement.style.setProperty('--ui-scale', currentScale);
      }
    });
  }
  if (fDec) {
    fDec.addEventListener('click', () => {
      if (currentScale > 0.8) {
        currentScale = +(currentScale - 0.1).toFixed(2);
        document.documentElement.style.setProperty('--ui-scale', currentScale);
      }
    });
  }
}

function handleFileSelect(evt) {
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;

  const fileName = file.name.toLowerCase();
  const validExts = ['.3dm', '.vts', '.step', '.stp', '.iges', '.igs', '.dxf', '.3dxf', '.3dd'];
  if (!validExts.some(ext => fileName.endsWith(ext))) {
    alert('Unsupported file format. Please select a .3dd, .3dm, .step, .stp, .iges, .igs, .dxf, .3dxf, or .vts file.');
    evt.target.value = '';
    return;
  }

  currentLoadedFileName = fileName;
  document.getElementById('active-file-display').innerText = fileName;
  showLoader('Reading file...');

  const reader = new FileReader();
  reader.onerror = () => { hideLoader(); alert('Failed to read file.'); };

  if (fileName.endsWith('.dxf') || fileName.endsWith('.3dxf') || fileName.endsWith('.3dd')) {
    reader.onload = function(e) {
      try {
        if (fileName.endsWith('.3dd')) load3ddBuffer(e.target.result, file.name);
        else loadDxfBuffer(e.target.result, file.name);
      } catch (err) {
        alert('Error parsing CAD file:\n' + err.message);
      } finally {
        evt.target.value = '';
      }
    };
    reader.readAsText(file);
  } else {
    reader.onload = function(e) {
      (async () => {
        try {
          const buffer = e.target.result;
          if (fileName.endsWith('.vts')) {
            loadBinaryVTSBuffer(buffer);
            const u8 = new Uint8Array(buffer);
            if (getVtsCore().isLegacyVTS1(u8)) {
              const upgraded = encodeModelToBinaryVTS();
              if (upgraded) await saveModelToStorage(file.name, upgraded);
            } else {
              await saveModelToStorage(file.name, buffer);
            }
          } else if (fileName.endsWith('.step') || fileName.endsWith('.stp') || fileName.endsWith('.iges') || fileName.endsWith('.igs')) {
            await loadStepOrIgesBuffer(buffer, file.name);
          } else {
            if (!rhinoReady || !rhinoModule) throw new Error('Rhino engine initializing. Please wait...');
            const doc = rhinoModule.File3dm.fromByteArray(new Uint8Array(buffer));
            if (!doc) throw new Error('Unable to parse 3DM format.');
            loadRhinoDoc(doc, file.name);
          }
        } catch (err) {
          alert('Error opening file:\n' + err.message);
        } finally {
          evt.target.value = '';
          hideLoader();
        }
      })();
    };
    reader.readAsArrayBuffer(file);
  }
}

function showLoader(txt) {
  document.getElementById('loader-msg').innerText = txt || 'Loading...';
  document.getElementById('loader').style.display = 'flex';
}
function hideLoader() {
  document.getElementById('loader').style.display = 'none';
}

// ═══════════════════════════════════════════════════════════
// 15. BOOTSTRAP INITIALIZATION (DEFAULT DARK / BLACK THEME)
// ═══════════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', async () => {
  initThree();
  initRhino();
  initOCCT();
  setupCompactInspectDimensions();
  setupMeasurementLockButtons();
  setupEvents();
  setupColorPaletteEvents();
  setupSectionCutControls();
  setupInspectSearch();
  applyQualityProfile(activeProfile);

  window.setCameraView = setCameraView;
  window.highlightAxisDimension = highlightAxisDimension;

  const savedTheme = localStorage.getItem('vt_viewer_theme');
  applyThemeState(savedTheme !== 'light');

  try {
    await initDB();
    const recents = await getAllRecentModels();
    if (recents && recents.length > 0) showRecentModal();
  } catch (e) {
    console.warn('DB initialization error:', e);
  }
});

// ═══════════════════════════════════════════════════════════
// 16. PWA FILE HANDLER (AUTO-LOAD ON DOUBLE-CLICK / TAP)
// ═══════════════════════════════════════════════════════════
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

      const lowerName = file.name.toLowerCase();

      if (lowerName.endsWith('.3dm')) {
        showLoader('Initializing 3DM Engine...');
        let tries = 0;
        while (!rhinoReady && tries < 40) {
          await new Promise(r => setTimeout(r, 150));
          tries++;
        }
      } else if (
        lowerName.endsWith('.step') || lowerName.endsWith('.stp') ||
        lowerName.endsWith('.iges') || lowerName.endsWith('.igs')
      ) {
        showLoader('Initializing CAD Engine...');
        let tries = 0;
        while (!occtReady && tries < 40) {
          await new Promise(r => setTimeout(r, 150));
          tries++;
        }
      }

      const recentModal = document.getElementById('recent-modal');
      if (recentModal) recentModal.style.display = 'none';

      handleFileSelect({ target: { files: [file], value: '' } });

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
