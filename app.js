'use strict';

// ═══════════════════════════════════════════════════════════
// GLOBAL ENGINE & SCENE STATE
// ═══════════════════════════════════════════════════════════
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
let measurePoints = [], pinMarkers = [], measureLine = null;
let girthPoints = [], girthMarkers = [], girthLine = null;
let anglePoints = [], angleMarkers = [], angleLines = [];
let coordMarker = null;

let currentMode = 'view';
let isFrozen = false, isXRay = false, isDarkMode = false;
let isAutoColorEnabled = false;
let navMode = 'orbit'; // 'orbit' | 'pivot' | 'look'
let pivotIndicatorPin = null;
let pivotIndicatorTimer = null;

let snapCursorEl = null, activeSnappedPoint = null, selectedColorDotHex = null;
let selectedObject = null, selectedLocalBox = null;
const dimensionLinesGroup = new THREE.Group();

let currentScale = window.innerWidth >= 768 ? 1.25 : 1.0;
let activeProfile = localStorage.getItem('vt_viewer_profile') || 'PRO';

// Active File Name Tracking
let currentLoadedFileName = 'model.vts';

// Magnifier Loupe State
let isInspectingLoupe = false;
let loupePendingUpdate = false;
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
    if (colorVal > 0 && colorVal < ACI_COLORS.length) return ACI_COLORS[colorVal];
    if (colorVal > 255) return colorVal;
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
// 2. VTS SECURITY CORE (LOSSLESS INDEXING + PURE-JS CIPHER + ANTI-TAMPER)
// ═══════════════════════════════════════════════════════════
function pad4(n) { return (4 - (n % 4)) % 4; }

const VTS_SECURITY_CORE = (() => {
  const K0 = 0x56544053;
  const K1 = 0x4f465439;
  const K2 = 0x9e3779b9;
  const K3 = 0x85ebca6b;

  function mix32(h) {
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  }

  function computeIntegrityTag(headerView, payloadBytes) {
    let h0 = mix32(K0 ^ headerView.getUint32(4, true) ^ headerView.getUint32(8, true));
    let h1 = mix32(K1 ^ headerView.getUint32(12, true) ^ headerView.getUint32(16, true));
    let h2 = mix32(K2 ^ payloadBytes.length);

    const wordLen = payloadBytes.length >>> 2;
    const words = new Uint32Array(payloadBytes.buffer, payloadBytes.byteOffset, wordLen);

    for (let i = 0; i < wordLen; i++) {
      const w = words[i];
      h0 = mix32(h0 ^ w);
      h1 = mix32(h1 + ((w << 7) | (w >>> 25)));
      h2 = mix32(h2 ^ (w + K3));
    }

    const tailStart = wordLen << 2;
    for (let i = tailStart; i < payloadBytes.length; i++) {
      const b = payloadBytes[i];
      h0 = mix32(h0 ^ (b << ((i & 3) * 8)));
      h1 = mix32(h1 + b + K2);
      h2 = mix32(h2 ^ (b * 0x01000193));
    }

    return [h0 >>> 0, h1 >>> 0, h2 >>> 0];
  }

  function transformKeystream(bytes, n0, n1) {
    let s0 = mix32(K0 ^ n0);
    let s1 = mix32(K1 ^ n1);
    let s2 = mix32(K2 ^ n0 ^ n1);
    let s3 = mix32(K3 + (n0 ^ 0xa5a5a5a5));

    const wordLen = bytes.length >>> 2;
    const words = new Uint32Array(bytes.buffer, bytes.byteOffset, wordLen);

    for (let i = 0; i < wordLen; i++) {
      let t = s3;
      const s = s0;
      s3 = s2;
      s2 = s1;
      s1 = s;
      t ^= t << 11;
      t ^= t >>> 8;
      s0 = (t ^ s ^ (s >>> 19)) >>> 0;
      const ks = (s0 + mix32(s1 + i)) >>> 0;
      words[i] = (words[i] ^ ks) >>> 0;
    }

    const tailStart = wordLen << 2;
    if (tailStart < bytes.length) {
      let t = s3;
      const s = s0;
      t ^= t << 11;
      t ^= t >>> 8;
      const finalWord = ((t ^ s ^ (s >>> 19)) + mix32(s1 + wordLen)) >>> 0;
      for (let i = tailStart; i < bytes.length; i++) {
        const shift = (i - tailStart) * 8;
        bytes[i] ^= (finalWord >>> shift) & 0xff;
      }
    }
  }

  function isLegacyVTS1(u8) {
    return u8 && u8.length >= 8 && u8[0] === 0x56 && u8[1] === 0x54 && u8[2] === 0x53 && u8[3] === 0x31;
  }

  function isSecureVTS2(u8) {
    return u8 && u8.length >= 32 && u8[0] === 0x56 && u8[1] === 0x54 && u8[2] === 0x53 && u8[3] === 0x32;
  }

  function isVTSBuffer(u8) {
    return isSecureVTS2(u8) || isLegacyVTS1(u8);
  }

  function deduplicateMeshGeometry(mesh) {
    const geom = mesh.geometry;
    const posAttr = geom && geom.attributes && geom.attributes.position;
    if (!posAttr || posAttr.count === 0) return null;

    const idxAttr = geom.index;
    const totalVerts = idxAttr ? idxAttr.count : posAttr.count;
    if (totalVerts === 0) return null;

    const f32 = new Float32Array(3);
    const u32 = new Uint32Array(f32.buffer);
    const vertMap = new Map();
    const uniqueCoords = [];
    const indexList = new Uint32Array(totalVerts);

    for (let i = 0; i < totalVerts; i++) {
      const srcIdx = idxAttr ? idxAttr.getX(i) : i;
      const rx = posAttr.getX(srcIdx);
      const ry = posAttr.getY(srcIdx);
      const rz = posAttr.getZ(srcIdx);

      const x = rx === 0 ? 0 : rx;
      const y = ry === 0 ? 0 : ry;
      const z = rz === 0 ? 0 : rz;

      f32[0] = x;
      f32[1] = y;
      f32[2] = z;

      const key = `${u32[0]}_${u32[1]}_${u32[2]}`;
      let mappedIdx = vertMap.get(key);
      if (mappedIdx === undefined) {
        mappedIdx = uniqueCoords.length / 3;
        vertMap.set(key, mappedIdx);
        uniqueCoords.push(x, y, z);
      }
      indexList[i] = mappedIdx;
    }

    const uniqueVertCount = uniqueCoords.length / 3;
    const useUint32Indices = uniqueVertCount > 65535;
    const compactIndices = useUint32Indices ? indexList : new Uint16Array(indexList);

    return {
      uniqueVerts: new Float32Array(uniqueCoords),
      uniqueVertCount,
      indices: compactIndices,
      indexCount: totalVerts,
      useUint32Indices,
      isLineSegments: Boolean(mesh.isLineSegments)
    };
  }

  function encode(meshes) {
    const encoder = new TextEncoder();
    const packedParts = [];
    let payloadBytesLen = 4;

    meshes.forEach((m) => {
      const dedup = deduplicateMeshGeometry(m);
      if (!dedup) return;

      const nameBytes = encoder.encode(m.userData.name || 'Part');
      const panelVal = m.userData.layerName || 'Default';
      const weightVal = m.userData.cogWeight || '';
      const descVal = m.userData.cogDesc || '';
      const metaStr = (weightVal || descVal) ? `${panelVal}|${weightVal}|${descVal}` : panelVal;
      const metaBytes = encoder.encode(metaStr);

      const color = (m.material && m.material.color) ? m.material.color.getHex() : 0x3b82f6;
      const namePad = pad4(nameBytes.length);
      const metaPad = pad4(metaBytes.length);
      const idxByteLen = dedup.indices.byteLength;
      const idxPad = pad4(idxByteLen);

      payloadBytesLen +=
        4 + nameBytes.length + namePad +
        4 + metaBytes.length + metaPad +
        16 +
        dedup.uniqueVerts.byteLength +
        idxByteLen + idxPad;

      packedParts.push({
        nameBytes, namePad,
        metaBytes, metaPad,
        color,
        dedup,
        idxPad
      });
    });

    if (packedParts.length === 0) return null;

    const totalBuffer = new ArrayBuffer(32 + payloadBytesLen);
    const fullU8 = new Uint8Array(totalBuffer);
    const headerView = new DataView(totalBuffer, 0, 32);
    const payloadU8 = new Uint8Array(totalBuffer, 32, payloadBytesLen);
    const payloadView = new DataView(totalBuffer, 32, payloadBytesLen);

    payloadView.setUint32(0, packedParts.length, true);
    let offset = 4;

    packedParts.forEach((p) => {
      payloadView.setUint32(offset, p.nameBytes.length, true); offset += 4;
      payloadU8.set(p.nameBytes, offset); offset += p.nameBytes.length + p.namePad;

      payloadView.setUint32(offset, p.metaBytes.length, true); offset += 4;
      payloadU8.set(p.metaBytes, offset); offset += p.metaBytes.length + p.metaPad;

      const flags = (p.dedup.isLineSegments ? 1 : 0) | (p.dedup.useUint32Indices ? 2 : 0);
      payloadView.setUint32(offset, p.color, true); offset += 4;
      payloadView.setUint32(offset, flags, true); offset += 4;
      payloadView.setUint32(offset, p.dedup.uniqueVertCount, true); offset += 4;
      payloadView.setUint32(offset, p.dedup.indexCount, true); offset += 4;

      new Float32Array(totalBuffer, 32 + offset, p.dedup.uniqueVerts.length).set(p.dedup.uniqueVerts);
      offset += p.dedup.uniqueVerts.byteLength;

      if (p.dedup.useUint32Indices) {
        new Uint32Array(totalBuffer, 32 + offset, p.dedup.indexCount).set(p.dedup.indices);
      } else {
        new Uint16Array(totalBuffer, 32 + offset, p.dedup.indexCount).set(p.dedup.indices);
      }
      offset += p.dedup.indices.byteLength + p.idxPad;
    });

    const nonce0 = (((Math.random() * 0xffffffff) >>> 0) ^ ((Date.now() & 0xffffffff) >>> 0)) >>> 0;
    const nonce1 = (((Math.random() * 0xffffffff) >>> 0) ^ (((performance.now() * 1000) | 0) >>> 0)) >>> 0;

    fullU8[0] = 0x56; fullU8[1] = 0x54; fullU8[2] = 0x53; fullU8[3] = 0x32;
    headerView.setUint32(4, 0x00020001, true);
    headerView.setUint32(8, nonce0, true);
    headerView.setUint32(12, nonce1, true);
    headerView.setUint32(16, payloadBytesLen, true);

    transformKeystream(payloadU8, nonce0, nonce1);

    const [mac0, mac1, mac2] = computeIntegrityTag(headerView, payloadU8);
    headerView.setUint32(20, mac0, true);
    headerView.setUint32(24, mac1, true);
    headerView.setUint32(28, mac2, true);

    return totalBuffer;
  }

  function decodeLegacyVTS1(buffer) {
    const view = new DataView(buffer);
    const partCount = view.getUint32(4, true);
    let offset = 8;
    const decoder = new TextDecoder();
    const items = [];

    for (let i = 0; i < partCount; i++) {
      const nameLen = view.getUint32(offset, true); offset += 4;
      const name = decoder.decode(new Uint8Array(buffer, offset, nameLen));
      offset += nameLen + pad4(nameLen);

      const layerLen = view.getUint32(offset, true); offset += 4;
      const rawLayer = decoder.decode(new Uint8Array(buffer, offset, layerLen));
      offset += layerLen + pad4(layerLen);

      const segments = rawLayer.split('|');
      const layer = segments[0] || 'Default';
      const cogWeight = segments[1] || '';
      const cogDesc = segments.slice(2).join('|') || '';

      const color = view.getUint32(offset, true); offset += 4;
      const floatCount = view.getUint32(offset, true); offset += 4;
      const floatData = new Float32Array(buffer.slice(offset, offset + floatCount * 4));
      offset += floatCount * 4;

      items.push({ name, layer, cogWeight, cogDesc, color, floatData, isLineSegments: false });
    }
    return items;
  }

  function decodeSecureVTS2(buffer) {
    if (buffer.byteLength < 36) {
      throw new Error('Security Alert: Corrupted VTS2 header.');
    }

    const headerView = new DataView(buffer, 0, 32);
    const nonce0 = headerView.getUint32(8, true);
    const nonce1 = headerView.getUint32(12, true);
    const expectedPayloadLen = headerView.getUint32(16, true);

    if (buffer.byteLength !== 32 + expectedPayloadLen) {
      throw new Error('Security Alert: VTS file size mismatch (tampered or truncated).');
    }

    const payloadCopy = new Uint8Array(buffer.slice(32));
    const [calc0, calc1, calc2] = computeIntegrityTag(headerView, payloadCopy);

    const stored0 = headerView.getUint32(20, true);
    const stored1 = headerView.getUint32(24, true);
    const stored2 = headerView.getUint32(28, true);

    if (calc0 !== stored0 || calc1 !== stored1 || calc2 !== stored2) {
      throw new Error('Security Alert: VTS file integrity check failed (file modified or corrupted).');
    }

    transformKeystream(payloadCopy, nonce0, nonce1);

    const pBuf = payloadCopy.buffer;
    const pView = new DataView(pBuf);
    const decoder = new TextDecoder();

    const partCount = pView.getUint32(0, true);
    let offset = 4;
    const items = [];

    for (let i = 0; i < partCount; i++) {
      const nameLen = pView.getUint32(offset, true); offset += 4;
      const name = decoder.decode(new Uint8Array(pBuf, offset, nameLen));
      offset += nameLen + pad4(nameLen);

      const metaLen = pView.getUint32(offset, true); offset += 4;
      const rawMeta = decoder.decode(new Uint8Array(pBuf, offset, metaLen));
      offset += metaLen + pad4(metaLen);

      const segments = rawMeta.split('|');
      const layer = segments[0] || 'Default';
      const cogWeight = segments[1] || '';
      const cogDesc = segments.slice(2).join('|') || '';

      const color = pView.getUint32(offset, true); offset += 4;
      const flags = pView.getUint32(offset, true); offset += 4;
      const uniqueVertCount = pView.getUint32(offset, true); offset += 4;
      const indexCount = pView.getUint32(offset, true); offset += 4;

      const isLineSegments = (flags & 1) !== 0;
      const useUint32Indices = (flags & 2) !== 0;

      const uniqueVerts = new Float32Array(pBuf, offset, uniqueVertCount * 3);
      offset += uniqueVertCount * 3 * 4;

      let indices;
      if (useUint32Indices) {
        indices = new Uint32Array(pBuf, offset, indexCount);
        offset += indexCount * 4;
      } else {
        indices = new Uint16Array(pBuf, offset, indexCount);
        offset += indexCount * 2 + pad4(indexCount * 2);
      }

      const floatData = new Float32Array(indexCount * 3);
      for (let k = 0; k < indexCount; k++) {
        const vi = indices[k] * 3;
        const dst = k * 3;
        floatData[dst] = uniqueVerts[vi];
        floatData[dst + 1] = uniqueVerts[vi + 1];
        floatData[dst + 2] = uniqueVerts[vi + 2];
      }

      items.push({ name, layer, cogWeight, cogDesc, color, floatData, isLineSegments });
    }

    return items;
  }

  function decode(buffer) {
    const u8 = new Uint8Array(buffer);
    if (isSecureVTS2(u8)) return decodeSecureVTS2(buffer);
    if (isLegacyVTS1(u8)) return decodeLegacyVTS1(buffer);
    throw new Error('Invalid or unrecognized .vts file signature.');
  }

  return { encode, decode, isVTSBuffer, isLegacyVTS1 };
})();

function encodeModelToBinaryVTS() {
  return VTS_SECURITY_CORE.encode(meshList);
}

function loadBinaryVTSBuffer(buffer) {
  const parts = VTS_SECURITY_CORE.decode(buffer);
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
// 2B. CADMATIC COG EXCEL SYNC ENGINE (AUTO PORT/STBD Y-MIRROR)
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

  if (totalArea > 0) {
    return centroid.divideScalar(totalArea);
  }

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

      let colMap = { part: 0, panel: 1, cogL: 3, cogB: 4, cogH: 5, weight: 6, desc: 7 };
      const cogRecords = [];

      rows.forEach((row) => {
        if (!Array.isArray(row) || row.length < 2) return;

        const lowerCells = row.map(c => String(c || '').trim().toLowerCase());
        const partIdx = lowerCells.indexOf('part');
        if (partIdx !== -1 && (lowerCells.includes('panel') || lowerCells.some(h => h.includes('desc')))) {
          colMap.part = partIdx;
          lowerCells.forEach((h, idx) => {
            if (h === 'panel') colMap.panel = idx;
            else if (h.includes('cog l')) colMap.cogL = idx;
            else if (h.includes('cog b')) colMap.cogB = idx;
            else if (h.includes('cog h')) colMap.cogH = idx;
            else if (h === 'weight') colMap.weight = idx;
            else if (h.includes('desc')) colMap.desc = idx;
          });
          return;
        }

        const partRaw = String(row[colMap.part] || '').trim();
        const descRaw = String(row[colMap.desc] || '').trim();
        if (!partRaw || !descRaw) return;
        if (partRaw.toLowerCase().includes('weight') || partRaw.toLowerCase().includes('project')) return;

        const panelRaw = String(row[colMap.panel] || '').trim();
        const cogL = parseFloat(row[colMap.cogL]);
        const cogB = parseFloat(row[colMap.cogB]);
        const cogH = parseFloat(row[colMap.cogH]);
        const weightVal = parseFloat(row[colMap.weight]);

        if (!isNaN(cogL) && !isNaN(cogB) && !isNaN(cogH)) {
          cogRecords.push({
            partRaw,
            panel: panelRaw,
            desc: descRaw,
            cogL,
            cogB,
            cogH,
            weight: isNaN(weightVal) ? '' : `${weightVal} KG`,
            used: false
          });
        }
      });

      if (cogRecords.length === 0) {
        throw new Error('No valid COG rows found in this Excel sheet.');
      }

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
        mesh.userData.cogDesc = rec.desc;
        matchedCount++;
      });

      if (isAutoColorEnabled) {
        applyAutoColorState(true);
      }

      if (currentLoadedFileName) {
        const buf = encodeModelToBinaryVTS();
        if (buf) await saveModelToStorage(currentLoadedFileName, buf);
      }

      if (selectedObject) {
        handleInspectClick({ object: selectedObject });
      }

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
// 3. THREE.JS INITIALIZATION WITH HIGH-CONTRAST 3D SHADING
// ═══════════════════════════════════════════════════════════
function initThree() {
  const container = document.getElementById('viewport');
  snapCursorEl = document.getElementById('snap-cursor');

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f5f9);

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

  // High-Contrast 3D Shading: clear light/shadow contrast across angled plates & stiffeners
  ambientLight = new THREE.AmbientLight(0xffffff, 0.22);
  scene.add(ambientLight);

  hemiLight = new THREE.HemisphereLight(0xffffff, 0x1e293b, 0.28);
  hemiLight.position.set(0, 0, 5000);
  scene.add(hemiLight);

  dirLight1 = new THREE.DirectionalLight(0xffffff, 1.15);
  dirLight1.position.set(6000, -5000, 7500);
  scene.add(dirLight1);

  dirLight2 = new THREE.DirectionalLight(0xcbd5e1, 0.42);
  dirLight2.position.set(-6500, 5500, 2000);
  scene.add(dirLight2);

  dirLight3 = new THREE.DirectionalLight(0x475569, 0.15);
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
    occtEngine = await occtimportjs({
      locateFile: (name) => './' + name
    });
    occtReady = true;
    console.log('OCCT Lightweight CAD Engine Ready');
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

  // Hide dense edges when zoomed out (ratio > 0.55), smoothly show on close-up zoom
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
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
    modelRoot.remove(child);
  }
  meshList = [];
  isAutoColorEnabled = false;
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
      color: 0x0f172a,
      transparent: true,
      opacity: 0.26
    });
  }
  sharedEdgeMaterial.clippingPlanes = [];
  sharedEdgeMaterial.visible = false;
  sharedEdgeMaterial.needsUpdate = true;

  meshList.forEach(m => {
    if (!m.isMesh || !m.geometry) return;
    const pos = m.geometry.attributes.position;
    if (!pos || pos.count > 120000) return;

    // 48-degree threshold ignores curved hull plate sub-facets while keeping sharp structural edges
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

// ═══════════════════════════════════════════════════════════
// UNIVERSAL AUTO-COLOR ENGINE (FB, BP, STIFFENERS, DECKS, BULKHEADS, FRAMES)
// ═══════════════════════════════════════════════════════════
function applyAutoColorState(enable) {
  isAutoColorEnabled = Boolean(enable);

  const COLOR_FB = 0xf97316;     // Orange (Flat Bar)
  const COLOR_BP = 0xfacc15;     // Yellow (Bulb Plate / HP)
  const COLOR_STIFF = 0xe879f9;  // Pink/Magenta (Stiffeners / Brackets / Profiles)

  const SECTION_PALETTE = [
    0x38bdf8, 0x22c55e, 0x6366f1, 0x14b8a6, 0xef4444,
    0x3b82f6, 0x84cc16, 0x8b5cf6, 0x06b6d4, 0xf43f5e,
    0x10b981, 0x0ea5e9, 0xd946ef, 0x2563eb, 0x059669,
    0x7c3aed, 0x0891b2, 0xe11d48, 0x4f46e5, 0x0d9488
  ];

  const sectionColorMap = {};
  let sectionCursor = 0;

  function getSectionColor(key) {
    if (sectionColorMap[key] === undefined) {
      sectionColorMap[key] = SECTION_PALETTE[sectionCursor % SECTION_PALETTE.length];
      sectionCursor++;
    }
    return sectionColorMap[key];
  }

  const genericLayers = new Set([
    '', 'default', 'layer 0', '0', 'step_body', 'iges_surface'
  ]);

  const tempBox = new THREE.Box3();
  const tempSize = new THREE.Vector3();
  const tempCenter = new THREE.Vector3();

  meshList.forEach((m) => {
    if (!m.material || !m.material.color) return;

    if (m.userData.trueOriginalColor === undefined) {
      m.userData.trueOriginalColor = m.userData.originalColor ?? m.material.color.getHex();
    }

    if (!isAutoColorEnabled) {
      m.material.color.setHex(m.userData.trueOriginalColor);
      m.material.needsUpdate = true;
      return;
    }

    const pType = m.userData.partType || '';
    const desc = m.userData.cogDesc || '';
    const name = m.userData.name || '';
    const layer = m.userData.layerName || '';
    const combined = `${pType} ${desc} ${name} ${layer}`.toLowerCase();

    let targetHex = null;

    // 1. Structural Member Keyword Classification (FB, BP, Stiffeners/Brackets)
    if (/\bfb\b|\bfb[\d_-]|flat\s*bar/.test(combined)) {
      targetHex = COLOR_FB;
    } else if (/\bbp\b|\bbp[\d_-]|\bhp\s*\d|bulb/.test(combined)) {
      targetHex = COLOR_BP;
    } else if (/\bstiff|stiffener|\bstf\b|bracket|\bbkt\b|profile|\bangle\b|\bt-bar\b|\bl-bar\b/.test(combined)) {
      targetHex = COLOR_STIFF;
    } else {
      // 2. Panel / Section Metadata Classification (Frames, Bulkheads, Decks, Layers)
      const cleanLayer = layer.trim();
      if (!genericLayers.has(cleanLayer.toLowerCase())) {
        targetHex = getSectionColor(`PANEL_${cleanLayer}`);
      } else {
        // 3. Smart Geometric Section Fallback (for .3dm / .stp without layer/COG metadata)
        tempBox.setFromObject(m);
        if (!tempBox.isEmpty()) {
          tempBox.getSize(tempSize);
          tempBox.getCenter(tempCenter);

          const dims = [
            { axis: 'x', val: tempSize.x },
            { axis: 'y', val: tempSize.y },
            { axis: 'z', val: tempSize.z }
          ].sort((a, b) => b.val - a.val);

          const dMax = dims[0].val;
          const dMid = dims[1].val;
          const dMin = dims[2].val;

          // Slender bars -> Stiffener/Profile color
          if (dMax / Math.max(dMid, 1) > 4.5 && dMid < 350) {
            targetHex = COLOR_STIFF;
          } else if (dims[2].axis === 'z') {
            // Horizontal Decks grouped by Z-elevation
            targetHex = getSectionColor(`DECK_Z_${Math.round(tempCenter.z / 450)}`);
          } else if (dims[2].axis === 'x') {
            // Transverse Frames / Bulkheads grouped by X-station
            targetHex = getSectionColor(`FRAME_BHD_X_${Math.round(tempCenter.x / 550)}`);
          } else {
            // Longitudinal Girders / Side Shell grouped by Y-offset
            targetHex = getSectionColor(`GIRDER_SHELL_Y_${Math.round(tempCenter.y / 550)}`);
          }
        } else {
          targetHex = getSectionColor('MISC_SECTION');
        }
      }
    }

    m.material.color.setHex(targetHex);
    m.material.needsUpdate = true;
  });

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
// CADMATIC .3DD (ASCII 3D DUMP) NATIVE PARSER (ORIGINAL OR AUTO-COLOR)
// ═══════════════════════════════════════════════════════════
function load3ddBuffer(textData, fileName) {
  showLoader(`Parsing CADMATIC .3DD: ${fileName}...`);
  clearModelScene();

  setTimeout(() => {
    try {
      const lines = textData.split(/\r?\n/);
      const totalLines = lines.length;

      const fileColorTable = {};
      const uniqueFileColors = new Set();
      const rawObjects = [];

      let meta = {};
      let colorIdx = 1;
      let explicitRgbHex = null;
      let colorGroups = {};

      function resolve3ddColor(cIdx, rgbHex) {
        if (rgbHex !== null && rgbHex !== undefined) return rgbHex;
        if (fileColorTable[cIdx] !== undefined) return fileColorTable[cIdx];
        if (cIdx > 0 && cIdx < ACI_COLORS.length) return ACI_COLORS[cIdx];
        if (cIdx >= ACI_COLORS.length && cIdx <= 255) {
          const hue = ((cIdx * 137.508) % 360) / 360;
          return new THREE.Color().setHSL(hue, 0.72, 0.52).getHex();
        }
        if (cIdx > 255) return cIdx & 0xffffff;
        return 0x38bdf8;
      }

      function flushCurrentObject() {
        const keys = Object.keys(colorGroups);
        if (keys.length > 0) {
          const partName = meta['NCH_PART'] || meta['nam'] || `Part_${rawObjects.length + 1}`;
          const panelName = meta['NCH_PANEL'] || meta['NCH_NCH_PANEL'] || 'Default';
          const rawWt = meta['NCH_NCH_NETTO-WEIGHT'] || '';
          const cogWeight = rawWt ? `${rawWt} KG` : '';
          const cogDesc = meta['NCH_NCH_DESCRIPTION'] || meta['NCH_NCH_DRAWINGNAME'] || meta['typ'] || '';
          const partType = meta['typ'] || '';

          keys.forEach((colKey) => {
            const positions = colorGroups[colKey];
            if (!positions || positions.length < 9) return;

            const originalHex = parseInt(colKey, 10);
            uniqueFileColors.add(originalHex);

            rawObjects.push({
              positions,
              originalHex,
              partName,
              panelName,
              cogWeight,
              cogDesc,
              partType
            });
          });
        }
        meta = {};
        colorIdx = 1;
        explicitRgbHex = null;
        colorGroups = {};
      }

      for (let i = 0; i < totalLines; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        if (line.startsWith('I ') || line.startsWith('I\t')) {
          if (Object.keys(colorGroups).length > 0) flushCurrentObject();
          meta = {};
          const body = line.slice(2);
          const fields = body.split(';');
          for (let f = 0; f < fields.length; f++) {
            const field = fields[f].trim();
            if (!field) continue;
            const sp = field.indexOf(' ');
            if (sp !== -1) {
              const k = field.slice(0, sp).trim();
              const v = field.slice(sp + 1).trim();
              if (k && v) {
                meta[k] = v;
                if ((k === 'col' || k === 'clr' || k === 'color') && /^\d+$/.test(v)) {
                  colorIdx = parseInt(v, 10);
                }
              }
            }
          }
        } else if (line === '#') {
          flushCurrentObject();
        } else if (/^c\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i.test(line)) {
          const cm = line.match(/^c\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
          const idx = parseInt(cm[1], 10);
          let r = parseFloat(cm[2]), g = parseFloat(cm[3]), b = parseFloat(cm[4]);
          if (r > 1 || g > 1 || b > 1) { r /= 255; g /= 255; b /= 255; }
          fileColorTable[idx] = new THREE.Color(r, g, b).getHex();
        } else if (/^rgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i.test(line)) {
          const rm = line.match(/^rgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
          let r = parseFloat(rm[1]), g = parseFloat(rm[2]), b = parseFloat(rm[3]);
          if (r > 1 || g > 1 || b > 1) { r /= 255; g /= 255; b /= 255; }
          explicitRgbHex = new THREE.Color(r, g, b).getHex();
        } else if (/^fs\s+(\d+)\s+(\d+)/i.test(line)) {
          const match = line.match(/^fs\s+(\d+)\s+(\d+)/i);
          const vCount = parseInt(match[1], 10);
          const fCount = parseInt(match[2], 10);

          const activeColorHex = resolve3ddColor(colorIdx, explicitRgbHex);
          if (!colorGroups[activeColorHex]) colorGroups[activeColorHex] = [];
          const targetPositions = colorGroups[activeColorHex];

          const verts = [];
          while (verts.length < vCount && i + 1 < totalLines) {
            i++;
            const vLine = lines[i].trim();
            if (!vLine) continue;
            const parts = vLine.split(/\s+/);
            if (parts.length >= 3) {
              verts.push([parseFloat(parts[0]), parseFloat(parts[1]), parseFloat(parts[2])]);
            }
          }

          let facesRead = 0;
          while (facesRead < fCount && i + 1 < totalLines) {
            i++;
            const fLine = lines[i].trim();
            if (!fLine) continue;
            const tokens = fLine.split(/\s+/);
            const nVerts = parseInt(tokens[0], 10);

            if (!isNaN(nVerts) && nVerts >= 3) {
              const fIdx = [];
              for (let t = 1; t < tokens.length && fIdx.length < nVerts; t++) {
                if (/^\d+$/.test(tokens[t])) {
                  fIdx.push(parseInt(tokens[t], 10));
                }
              }
              for (let k = 1; k < fIdx.length - 1; k++) {
                const v0 = verts[fIdx[0]];
                const v1 = verts[fIdx[k]];
                const v2 = verts[fIdx[k + 1]];
                if (v0 && v1 && v2) {
                  targetPositions.push(
                    v0[0], v0[1], v0[2],
                    v1[0], v1[1], v1[2],
                    v2[0], v2[1], v2[2]
                  );
                }
              }
            }
            facesRead++;
          }
        } else if (/^\d+$/.test(line)) {
          colorIdx = parseInt(line, 10);
          explicitRgbHex = null;
        }
      }

      flushCurrentObject();

      if (rawObjects.length === 0) {
        throw new Error('No 3D Face Sets (fs) found in this .3dd file.');
      }

      const useOriginalColors = uniqueFileColors.size > 1;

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

      // Auto-enable section colors if the .3dd only had a single monochrome color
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
// 3D DXF ADVANCED SMART-GROUPING & COMPLETE COLOR ENGINE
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
      const layerTable = (dxf.tables && dxf.tables.layer && dxf.tables.layer.layers) ? dxf.tables.layer.layers : (dxf.tables && dxf.tables.layers) ? dxf.tables.layers : {};
      
      Object.keys(layerTable).forEach(k => {
        const lyr = layerTable[k];
        if (lyr && lyr.color !== undefined) {
          layerColorMap[k] = resolveAciColor(lyr.color, 0x38bdf8);
        }
      });

      const expandedEntities = [];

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
            const currentInsertColor = (ent.color !== undefined && ent.color !== 0 && ent.color !== 256)
              ? resolveAciColor(ent.color)
              : parentColor;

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
        
        let resolvedColor = 0x38bdf8;
        if (ent.color !== undefined && ent.color !== 0 && ent.color !== 256) {
          resolvedColor = resolveAciColor(ent.color);
        } else if (ent._inheritedColor) {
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

          partBuckets[partKey].faceCoords.push(v[0].x, v[0].y, v[0].z || 0);
          partBuckets[partKey].faceCoords.push(v[1].x, v[1].y, v[1].z || 0);
          partBuckets[partKey].faceCoords.push(v[2].x, v[2].y, v[2].z || 0);

          if (v.length >= 4 && (v[2].x !== v[3].x || v[2].y !== v[3].y || (v[2].z || 0) !== (v[3].z || 0))) {
            partBuckets[partKey].faceCoords.push(v[0].x, v[0].y, v[0].z || 0);
            partBuckets[partKey].faceCoords.push(v[2].x, v[2].y, v[2].z || 0);
            partBuckets[partKey].faceCoords.push(v[3].x, v[3].y, v[3].z || 0);
          }
        } else if (['LINE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE'].includes(ent.type)) {
          if (ent.type === 'LINE' && ent.vertices && ent.vertices.length >= 2) {
            partBuckets[partKey].lineCoords.push(ent.vertices[0].x, ent.vertices[0].y, ent.vertices[0].z || 0);
            partBuckets[partKey].lineCoords.push(ent.vertices[1].x, ent.vertices[1].y, ent.vertices[1].z || 0);
          } else if (ent.vertices && ent.vertices.length >= 2) {
            for (let i = 0; i < ent.vertices.length - 1; i++) {
              partBuckets[partKey].lineCoords.push(ent.vertices[i].x, ent.vertices[i].y, ent.vertices[i].z || 0);
              partBuckets[partKey].lineCoords.push(ent.vertices[i + 1].x, ent.vertices[i + 1].y, ent.vertices[i + 1].z || 0);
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

      if (loadedCount === 0) {
        throw new Error('DXF did not contain 3D Face or Frame geometry.');
      }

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
// STEP & IGES HIGH-PRECISION LOADER (FIXED TYPED ARRAY & VTS)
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

      if (!geom.attributes.normal) {
        geom.computeVertexNormals();
      }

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

    if (meshList.length === 0) {
      throw new Error('No renderable solid bodies found in this CAD file.');
    }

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
// RHINO 3DM LOADER (PROMPTS FOR CADMATIC COG EXCEL)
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
    console.error('Rendering failed:', err);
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
    if (!modelBBox.isEmpty()) {
      controls.target.copy(modelBBox.getCenter(new THREE.Vector3()));
    }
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
// 6. INTELLIGENT OSNAP (CORNER & EDGE AUTO-MAGNETIC SNAP)
// ═══════════════════════════════════════════════════════════
function createScreenSpacePin(worldPos, colorHex = 0x0284c7) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute([worldPos.x, worldPos.y, worldPos.z], 3));
  
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    size: 9,
    sizeAttenuation: false,
    depthTest: false
  });
  const point = new THREE.Points(geom, mat);
  pointMarkersGroup.add(point);
  return point;
}

function clearAllPins() {
  while (pointMarkersGroup.children.length > 0) {
    pointMarkersGroup.remove(pointMarkersGroup.children[0]);
  }
}

function findMagneticSnapPoint(screenX, screenY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const mouse = new THREE.Vector2(
    ((screenX - rect.left) / rect.width) * 2 - 1,
    -((screenY - rect.top) / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(mouse, camera);
  const visibleMeshes = meshList.filter(m => m.visible);
  const hits = raycaster.intersectObjects(visibleMeshes, false);

  if (hits.length === 0) return null;

  const hit = hits[0];
  const geom = hit.object.geometry;
  const posAttr = geom.attributes.position;

  const vA = new THREE.Vector3(), vB = new THREE.Vector3();
  const vScreen = new THREE.Vector3();

  let closestCorner = null;
  let minCornerDist = 32;

  let closestEdgePt = null;
  let minEdgeDist = 24;

  const checkVertex = (idx) => {
    vA.fromBufferAttribute(posAttr, idx).applyMatrix4(hit.object.matrixWorld);
    vScreen.copy(vA).project(camera);
    const sx = ((vScreen.x + 1) * rect.width) / 2;
    const sy = ((-vScreen.y + 1) * rect.height) / 2;
    const dist = Math.hypot(sx - screenX, sy - screenY);
    if (dist < minCornerDist) {
      minCornerDist = dist;
      closestCorner = vA.clone();
    }
  };

  const checkEdge = (idx1, idx2) => {
    vA.fromBufferAttribute(posAttr, idx1).applyMatrix4(hit.object.matrixWorld);
    vB.fromBufferAttribute(posAttr, idx2).applyMatrix4(hit.object.matrixWorld);

    const line = new THREE.Line3(vA, vB);
    const closestOnLine = new THREE.Vector3();
    line.closestPointToPoint(hit.point, true, closestOnLine);

    vScreen.copy(closestOnLine).project(camera);
    const sx = ((vScreen.x + 1) * rect.width) / 2;
    const sy = ((-vScreen.y + 1) * rect.height) / 2;
    const dist = Math.hypot(sx - screenX, sy - screenY);

    if (dist < minEdgeDist) {
      minEdgeDist = dist;
      closestEdgePt = closestOnLine.clone();
    }
  };

  if (hit.face) {
    const a = hit.face.a, b = hit.face.b, c = hit.face.c;
    checkVertex(a); checkVertex(b); checkVertex(c);
    checkEdge(a, b); checkEdge(b, c); checkEdge(c, a);
  } else {
    const count = Math.min(posAttr.count, 300);
    for (let i = 0; i < count; i++) {
      checkVertex(i);
    }
  }

  if (closestCorner) {
    return { point: closestCorner, object: hit.object, snapType: 'corner', isCorner: true };
  } else if (closestEdgePt) {
    return { point: closestEdgePt, object: hit.object, snapType: 'edge', isCorner: false };
  }

  return { point: hit.point, object: hit.object, snapType: 'surface', isCorner: false };
}

// ═══════════════════════════════════════════════════════════
// MAGNIFIER LOUPE ENGINE (AUTO OSNAP POP-UP)
// ═══════════════════════════════════════════════════════════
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

  const loupeCtx = loupeCanvas.getContext('2d');

  loupeEl.style.left = `${screenX}px`;
  loupeEl.style.top = `${Math.max(screenY - 120, 80)}px`;
  loupeEl.style.display = 'block';

  const snap = findMagneticSnapPoint(screenX, screenY);
  if (snap) {
    activeSnappedPoint = snap;
    const ptScreen = snap.point.clone().project(camera);
    const w = renderer.domElement.width;
    const h = renderer.domElement.height;
    const srcX = (ptScreen.x * 0.5 + 0.5) * w - 70;
    const srcY = (-ptScreen.y * 0.5 + 0.5) * h - 70;

    loupeCtx.clearRect(0, 0, 140, 140);
    try {
      loupeCtx.drawImage(
        renderer.domElement,
        Math.max(0, srcX), Math.max(0, srcY), 140, 140,
        0, 0, 140, 140
      );

      loupeCtx.save();
      loupeCtx.translate(70, 70);
      if (snap.snapType === 'corner') {
        loupeCtx.strokeStyle = '#10b981';
        loupeCtx.lineWidth = 2.5;
        loupeCtx.strokeRect(-6, -6, 12, 12);
      } else if (snap.snapType === 'edge') {
        loupeCtx.strokeStyle = '#0284c7';
        loupeCtx.lineWidth = 2.5;
        loupeCtx.beginPath();
        loupeCtx.moveTo(0, -7);
        loupeCtx.lineTo(6, 5);
        loupeCtx.lineTo(-6, 5);
        loupeCtx.closePath();
        loupeCtx.stroke();
      }
      loupeCtx.restore();
    } catch (e) {}
  }
}

function hideLoupe() {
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
    if (m.material && m.material.color) {
      uniqueColors.add(m.material.color.getHex());
    }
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

  // Inject Auto-Color ON/OFF button right below the color dots inside #color-palette-drawer
  if (drawer && !document.getElementById('btn-auto-color-toggle')) {
    const styleEl = document.createElement('style');
    styleEl.textContent = `
      #color-palette-drawer:not(.expanded) #btn-auto-color-toggle { display: none !important; }
      #color-palette-drawer.expanded #btn-auto-color-toggle {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        margin-top: 6px;
        padding: 6px 10px;
        border-radius: 8px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background: rgba(15, 23, 42, 0.88);
        color: #cbd5e1;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.3px;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.2s ease;
      }
      #color-palette-drawer.expanded #btn-auto-color-toggle .ac-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #64748b;
        display: inline-block;
      }
      #color-palette-drawer.expanded #btn-auto-color-toggle.is-on {
        background: linear-gradient(135deg, #0284c7, #0ea5e9);
        color: #ffffff;
        border-color: #38bdf8;
        box-shadow: 0 2px 8px rgba(2, 132, 199, 0.45);
      }
      #color-palette-drawer.expanded #btn-auto-color-toggle.is-on .ac-dot {
        background: #4ade80;
        box-shadow: 0 0 6px #4ade80;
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
          if (!isAutoColorEnabled) {
            m.userData.trueOriginalColor = targetHex;
          }
        }
      });

      populateColorPalette();
      document.getElementById('swatch-picker').style.display = 'none';

      if (currentLoadedFileName) {
        try {
          const buf = encodeModelToBinaryVTS();
          if (buf) await saveModelToStorage(currentLoadedFileName, buf);
        } catch (err) {
          console.warn('Auto-save color state failed:', err);
        }
      }
    });
  });
}

// ═══════════════════════════════════════════════════════════
// 8. PROFILE & GRAPHICS QUALITY
// ═══════════════════════════════════════════════════════════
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
    edgeLinesList.forEach(line => line.visible = true);
  } else {
    if (btnQuality) { btnQuality.innerText = 'LITE'; btnQuality.className = 'btn-quality mode-lite'; }
    if (proBadge) { proBadge.innerText = 'LITE'; proBadge.style.background = '#64748b'; }
    document.body.classList.add('lite-mode');

    if (renderer) renderer.setPixelRatio(1.0);
    edgeLinesList.forEach(line => line.visible = false);

    if (!['view', 'coords', 'measure'].includes(currentMode)) {
      switchMode('view');
    }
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
    if (isXRay) {
      m.material.transparent = true;
      m.material.opacity = 0.35;
      m.material.depthWrite = false;
    }
    m.material.needsUpdate = true;
  });
}

// ═══════════════════════════════════════════════════════════
// 9. COMPLETE MEASUREMENT & CALIPER LOGIC
// ═══════════════════════════════════════════════════════════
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
// 10. GIRTH & ANGLE FINDER
// ═══════════════════════════════════════════════════════════
function registerGirthPoint(worldPt, meshObj) {
  if (girthPoints.length >= 2) clearGirthMeasurement();
  girthPoints.push({ pt: worldPt, mesh: meshObj });

  const pin = createScreenSpacePin(worldPt, 0xd97706);
  girthMarkers.push(pin);

  if (girthPoints.length === 2) {
    calculateSmoothSurfaceGirth();
  }
}

function calculateSmoothSurfaceGirth() {
  const p1 = girthPoints[0].pt;
  const p2 = girthPoints[1].pt;
  const mesh = girthPoints[1].mesh;

  const chordDist = p1.distanceTo(p2);
  document.getElementById('val-girth-chord').innerText = chordDist.toFixed(1) + ' mm';

  const geom = mesh.geometry;
  const pos = geom.attributes.position;
  const vertexCount = pos.count;

  const worldVerts = new Float32Array(vertexCount * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < vertexCount; i++) {
    v.fromBufferAttribute(pos, i);
    v.applyMatrix4(mesh.matrixWorld);
    worldVerts[i * 3] = v.x;
    worldVerts[i * 3 + 1] = v.y;
    worldVerts[i * 3 + 2] = v.z;
  }

  const chordDir = new THREE.Vector3().subVectors(p2, p1).normalize();
  const numSamples = 20;
  const sampledRidge = [p1.clone()];

  for (let s = 1; s < numSamples; s++) {
    const t = s / numSamples;
    const targetPt = new THREE.Vector3().lerpVectors(p1, p2, t);
    let bestDistSq = Infinity, bestPt = targetPt;

    for (let i = 0; i < vertexCount; i++) {
      const dx = worldVerts[i * 3] - targetPt.x;
      const dy = worldVerts[i * 3 + 1] - targetPt.y;
      const dz = worldVerts[i * 3 + 2] - targetPt.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestPt = new THREE.Vector3(worldVerts[i * 3], worldVerts[i * 3 + 1], worldVerts[i * 3 + 2]);
      }
    }

    const projVec = new THREE.Vector3().subVectors(bestPt, p1);
    const dot = projVec.dot(chordDir);
    const projected = new THREE.Vector3().copy(p1).addScaledVector(chordDir, dot);
    const bulgeOffset = new THREE.Vector3().subVectors(bestPt, projected);

    sampledRidge.push(new THREE.Vector3().lerpVectors(p1, p2, t).add(bulgeOffset));
  }
  sampledRidge.push(p2.clone());

  const smoothCurve = new THREE.CatmullRomCurve3(sampledRidge, false, 'centripetal', 0.5);
  const curvePoints = smoothCurve.getPoints(50);

  let totalGirth = 0;
  for (let i = 0; i < curvePoints.length - 1; i++) {
    totalGirth += curvePoints[i].distanceTo(curvePoints[i + 1]);
  }
  if (totalGirth < chordDist) totalGirth = chordDist;

  const gGeom = new THREE.BufferGeometry().setFromPoints(curvePoints);
  const gMat = new THREE.LineBasicMaterial({ color: 0xd97706, linewidth: 3, depthTest: false });
  girthLine = new THREE.Line(gGeom, gMat);
  scene.add(girthLine);

  document.getElementById('val-girth-arc').innerText = totalGirth.toFixed(1) + ' mm';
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
// 11. INSPECT (PART, PANEL, WEIGHT, DESCRIPTION ONLY) & SEARCH
// ═══════════════════════════════════════════════════════════
const STEEL_DENSITY = 7.85e-6;

function handleInspectClick(hit) {
  selectedObject = hit.object;
  meshList.forEach(m => {
    if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
  });
  if (selectedObject.material && selectedObject.material.emissive) selectedObject.material.emissive.setHex(0x38bdf8);

  selectedObject.geometry.computeBoundingBox();
  selectedLocalBox = selectedObject.geometry.boundingBox;
  const size = new THREE.Vector3();
  selectedLocalBox.getSize(size);

  document.getElementById('part-bx').innerText = size.x.toFixed(1);
  document.getElementById('part-by').innerText = size.y.toFixed(1);
  document.getElementById('part-bz').innerText = size.z.toFixed(1);

  const sortedDims = [size.x, size.y, size.z].sort((a, b) => b - a);
  const L = sortedDims[0], B = sortedDims[1], T = Math.max(sortedDims[2], 0.5);
  const weightKg = (L * B * T * 0.7) * STEEL_DENSITY;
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
    if (m.material && m.material.emissive) m.material.emissive.setHex(0x000000);
  });

  document.getElementById('meta-part-name').innerText = '---';
  document.getElementById('meta-part-layer').innerText = '---';
  document.getElementById('meta-part-weight').innerText = '---';
  document.getElementById('meta-part-perim').innerText = '---';
  document.getElementById('part-bx').innerText = '0.0';
  document.getElementById('part-by').innerText = '0.0';
  document.getElementById('part-bz').innerText = '0.0';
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

  searchInp.addEventListener('input', () => {
    const q = searchInp.value.trim().toLowerCase();
    if (!q) {
      resultsBox.style.display = 'none';
      resultsBox.innerHTML = '';
      return;
    }

    const matches = meshList.filter(m => {
      const n = (m.userData.name || '').toLowerCase();
      const d = (m.userData.cogDesc || '').toLowerCase();
      const l = (m.userData.layerName || '').toLowerCase();
      return n.includes(q) || d.includes(q) || l.includes(q);
    }).slice(0, 25);

    if (matches.length === 0) {
      resultsBox.innerHTML = '<div class="search-res-item"><div class="search-res-sub">No matching part or description found</div></div>';
      resultsBox.style.display = 'block';
      return;
    }

    resultsBox.innerHTML = '';
    matches.forEach(m => {
      const div = document.createElement('div');
      div.className = 'search-res-item';
      const titleText = m.userData.cogDesc
        ? `${m.userData.name} — ${m.userData.cogDesc}`
        : (m.userData.name || 'Part');
      const subText = `Panel: ${m.userData.layerName || 'Default'}${m.userData.cogWeight ? ' • Weight: ' + m.userData.cogWeight : ''}`;

      div.innerHTML = `
        <div class="search-res-main">${titleText}</div>
        <div class="search-res-sub">${subText}</div>
      `;
      div.addEventListener('click', () => {
        searchInp.value = titleText;
        resultsBox.style.display = 'none';
        isolateAndZoomToPart(m);
      });
      resultsBox.appendChild(div);
    });
    resultsBox.style.display = 'block';
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      searchInp.value = '';
      resultsBox.style.display = 'none';
      meshList.forEach(m => m.visible = true);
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
    resetCutBtn.addEventListener('click', () => {
      resetAllClippingPlanes();
    });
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
          if (VTS_SECURITY_CORE.isVTSBuffer(u8)) {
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
// 14. SELECTIVE ORBIT LOCK, LOUPE TOUCH & EVENT DISPATCHER
// ═══════════════════════════════════════════════════════════
function updateControlsLockState() {
  if (isFrozen) {
    controls.enabled = false;
    return;
  }
  if (['view', 'section', 'inspect'].includes(currentMode)) {
    controls.enabled = true;
  } else {
    controls.enabled = false;
  }
}

function switchMode(newMode) {
  currentMode = newMode;
  clearDimensionHelper();
  hideLoupe();

  document.querySelectorAll('.mode-btn').forEach(b => {
    b.className = 'mode-btn';
  });

  const activeBtn = document.getElementById(`mode-${newMode}`);
  if (activeBtn) {
    activeBtn.className = `mode-btn active-${newMode}`;
  }

  document.querySelectorAll('.panel-bottom').forEach(p => p.style.display = 'none');
  const activePanel = document.getElementById(`${newMode}-panel`);
  if (activePanel) {
    activePanel.style.display = 'block';
  }

  updateControlsLockState();

  if (snapCursorEl) snapCursorEl.style.display = 'none';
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

  // Side Switch: Cycle ORBIT -> PIVOT -> LOOK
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
    btnXray.addEventListener('click', () => {
      isXRay = !isXRay;
      btnXray.classList.toggle('active-xray', isXRay);
      meshList.forEach(m => {
        if (!m.material) return;
        m.material.transparent = isXRay;
        m.material.opacity = isXRay ? 0.35 : 1.0;
        m.material.depthWrite = !isXRay;
        m.material.needsUpdate = true;
      });
    });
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
      isDarkMode = !isDarkMode;
      document.body.classList.toggle('dark-mode', isDarkMode);
      document.getElementById('theme-icon').innerText = isDarkMode ? '🌙' : '☀️';
      if (scene) scene.background = new THREE.Color(isDarkMode ? 0x0a0f1d : 0xf1f5f9);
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

    const isToolMode = ['measure', 'coords', 'angle', 'girth'].includes(currentMode);
    const isPrimary = (e.button === 0 || e.pointerType === 'touch' || e.button === undefined);

    if (isToolMode && isPrimary) {
      controls.enabled = false;
      isInspectingLoupe = true;
      lastLoupePointer.x = e.clientX;
      lastLoupePointer.y = e.clientY;
      requestLoupeUpdate();
    } else {
      updateControlsLockState();
    }
  });

  dom.addEventListener('pointermove', (e) => {
    if (isInspectingLoupe) {
      lastLoupePointer.x = e.clientX;
      lastLoupePointer.y = e.clientY;
      requestLoupeUpdate();
    }

    if (['measure', 'coords', 'girth', 'angle'].includes(currentMode)) {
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
    const duration = performance.now() - pointerDownPos.time;
    const dx = Math.abs(e.clientX - pointerDownPos.x);
    const dy = Math.abs(e.clientY - pointerDownPos.y);
    const isClickOrTap = (dx < 10 && dy < 10);

    let resolvedPoint = null;
    let resolvedMesh = null;

    if (activeSnappedPoint) {
      resolvedPoint = activeSnappedPoint.point;
      resolvedMesh = activeSnappedPoint.object;
    } else {
      const snap = findMagneticSnapPoint(e.clientX, e.clientY);
      if (snap) {
        resolvedPoint = snap.point;
        resolvedMesh = snap.object;
      }
    }

    if (['measure', 'coords', 'girth', 'angle'].includes(currentMode)) {
      if (resolvedPoint && (isClickOrTap || duration > 250)) {
        if (currentMode === 'measure') registerMeasurementPoint(resolvedPoint);
        else if (currentMode === 'coords') registerCoordinatePoint(resolvedPoint);
        else if (currentMode === 'girth') registerGirthPoint(resolvedPoint, resolvedMesh);
        else if (currentMode === 'angle') registerAnglePoint(resolvedPoint);
      }
    } else if (currentMode === 'inspect' && isClickOrTap) {
      const snap = findMagneticSnapPoint(e.clientX, e.clientY);
      if (snap) {
        handleInspectClick(snap);
      } else {
        clearInspectSelection();
      }
    } else if (currentMode === 'view' && navMode === 'pivot' && isClickOrTap) {
      const snap = findMagneticSnapPoint(e.clientX, e.clientY);
      if (snap && snap.point) {
        controls.target.copy(snap.point);
        controls.update();
        showTemporaryPivotPin(snap.point);
      }
    }

    hideLoupe();
    updateControlsLockState();
  });

  dom.addEventListener('pointercancel', () => {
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
      meshList.forEach(m => m.visible = true);
      updateControlsLockState();
    });
  }

  // ═══════════════════════════════════════════════════════════
  // MODULAR BRIDGE: LAUNCH FORMING STUDIO WITHOUT WARNING BOX
  // ═══════════════════════════════════════════════════════════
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
        if (fileName.endsWith('.3dd')) {
          load3ddBuffer(e.target.result, file.name);
        } else {
          loadDxfBuffer(e.target.result, file.name);
        }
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
            if (VTS_SECURITY_CORE.isLegacyVTS1(u8)) {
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
// 15. BOOTSTRAP INITIALIZATION
// ═══════════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', async () => {
  initThree();
  initRhino();
  initOCCT();
  setupEvents();
  setupColorPaletteEvents();
  setupSectionCutControls();
  setupInspectSearch();
  applyQualityProfile(activeProfile);

  window.setCameraView = setCameraView;
  window.highlightAxisDimension = highlightAxisDimension;

  try {
    await initDB();
    const recents = await getAllRecentModels();
    if (recents && recents.length > 0) {
      showRecentModal();
    }
  } catch (e) {
    console.warn('DB initialization error:', e);
  }

  const savedTheme = localStorage.getItem('vt_viewer_theme');
  if (savedTheme === 'dark') {
    isDarkMode = true;
    document.body.classList.add('dark-mode');
    document.getElementById('theme-icon').innerText = '🌙';
    if (scene) scene.background = new THREE.Color(0x0a0f1d);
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
