'use strict';

// ═══════════════════════════════════════════════════════════
// VTS CORE ENGINE v4.0.7 (vts-core.js)
// Security Cipher + Lossless Indexing + Embedded ViewState (Color/AutoColor/Hide/Cut)
// + .3DD + AutoColor + COG + Curved Girth Solver + Hull Classifier
// ═══════════════════════════════════════════════════════════
window.VTS_SECURITY_CORE = (() => {
  const VERSION = '4.0.7';
  const K0 = 0x56544053;
  const K1 = 0x4f465439;
  const K2 = 0x9e3779b9;
  const K3 = 0x85ebca6b;
  const EXPECTED_APP_SIG = 'VT@SOFT_CSL_3D_VIEWER';

  let authorizedAppSig = EXPECTED_APP_SIG;

  function pad4(n) {
    return (4 - (n % 4)) % 4;
  }

  function authorize(sig) {
    authorizedAppSig = String(sig || '');
  }

  function verifyCaller() {
    if (authorizedAppSig !== EXPECTED_APP_SIG) {
      throw new Error('Security Alert: Unauthorized VTS Core access.');
    }
  }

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

  function encode(meshes, viewState = null) {
    verifyCaller();
    const encoder = new TextEncoder();
    const packedParts = [];
    let payloadBytesLen = 4;

    let serializedViewState = '';
    if (viewState && typeof viewState === 'object') {
      try {
        serializedViewState = JSON.stringify(viewState).replace(/\|/g, '');
      } catch (e) {
        serializedViewState = '';
      }
    }

    meshes.forEach((m) => {
      const dedup = deduplicateMeshGeometry(m);
      if (!dedup) return;

      const isFirstPacked = packedParts.length === 0;
      const nameBytes = encoder.encode(m.userData.name || 'Part');
      const panelVal = m.userData.layerName || 'Default';
      const weightVal = m.userData.cogWeight || '';
      const thkVal = m.userData.cogThickness || '';
      const descVal = m.userData.cogDesc || '';
      const color = (m.material && m.material.color) ? m.material.color.getHex() : 0x3b82f6;
      const trueOrigHex = (m.userData && typeof m.userData.trueOriginalColor === 'number')
        ? (m.userData.trueOriginalColor & 0xffffff)
        : color;
      const isHidden = Boolean(m.userData && m.userData._userHidden);

      const extraTags = [];
      if (thkVal) extraTags.push(`THK:${thkVal}`);
      if (trueOrigHex !== color) extraTags.push(`ORIG:${trueOrigHex.toString(16).padStart(6, '0')}`);
      if (isFirstPacked && serializedViewState) extraTags.push(`VSTATE:${serializedViewState}`);

      let metaStr = panelVal;
      if (weightVal || descVal || extraTags.length > 0) {
        metaStr = `${panelVal}|${weightVal}|${descVal}`;
        if (extraTags.length > 0) metaStr += '|' + extraTags.join('|');
      }
      const metaBytes = encoder.encode(metaStr);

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
        isHidden,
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

      const flags =
        (p.dedup.isLineSegments ? 1 : 0) |
        (p.dedup.useUint32Indices ? 2 : 0) |
        (p.isHidden ? 4 : 0);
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

  function unpackMetaString(rawMeta) {
    const segments = rawMeta.split('|');
    const layer = segments[0] || 'Default';
    const cogWeight = segments[1] || '';
    let cogThickness = '';
    let trueOriginalColor = null;
    let viewState = null;
    const descParts = [];

    for (let s = 2; s < segments.length; s++) {
      const seg = segments[s];
      if (seg.startsWith('THK:')) {
        cogThickness = seg.slice(4);
      } else if (seg.startsWith('ORIG:')) {
        const parsedHex = parseInt(seg.slice(5), 16);
        if (!isNaN(parsedHex)) trueOriginalColor = parsedHex & 0xffffff;
      } else if (seg.startsWith('VSTATE:')) {
        try {
          viewState = JSON.parse(seg.slice(7));
        } catch (e) {}
      } else if (seg !== '') {
        descParts.push(seg);
      }
    }
    return {
      layer,
      cogWeight,
      cogThickness,
      cogDesc: descParts.join('|'),
      trueOriginalColor,
      viewState
    };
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

      const meta = unpackMetaString(rawLayer);
      const color = view.getUint32(offset, true); offset += 4;
      const floatCount = view.getUint32(offset, true); offset += 4;
      const floatData = new Float32Array(buffer.slice(offset, offset + floatCount * 4));
      offset += floatCount * 4;

      items.push({
        name,
        layer: meta.layer,
        cogWeight: meta.cogWeight,
        cogThickness: meta.cogThickness,
        cogDesc: meta.cogDesc,
        color,
        trueOriginalColor: meta.trueOriginalColor !== null ? meta.trueOriginalColor : color,
        isHidden: false,
        viewState: meta.viewState || null,
        floatData,
        isLineSegments: false
      });
    }
    items.viewState = null;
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
    let embeddedViewState = null;

    for (let i = 0; i < partCount; i++) {
      const nameLen = pView.getUint32(offset, true); offset += 4;
      const name = decoder.decode(new Uint8Array(pBuf, offset, nameLen));
      offset += nameLen + pad4(nameLen);

      const metaLen = pView.getUint32(offset, true); offset += 4;
      const rawMeta = decoder.decode(new Uint8Array(pBuf, offset, metaLen));
      offset += metaLen + pad4(metaLen);

      const meta = unpackMetaString(rawMeta);
      if (!embeddedViewState && meta.viewState) embeddedViewState = meta.viewState;

      const color = pView.getUint32(offset, true); offset += 4;
      const flags = pView.getUint32(offset, true); offset += 4;
      const uniqueVertCount = pView.getUint32(offset, true); offset += 4;
      const indexCount = pView.getUint32(offset, true); offset += 4;

      const isLineSegments = (flags & 1) !== 0;
      const useUint32Indices = (flags & 2) !== 0;
      const isHidden = (flags & 4) !== 0;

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

      items.push({
        name,
        layer: meta.layer,
        cogWeight: meta.cogWeight,
        cogThickness: meta.cogThickness,
        cogDesc: meta.cogDesc,
        color,
        trueOriginalColor: meta.trueOriginalColor !== null ? meta.trueOriginalColor : color,
        isHidden,
        viewState: meta.viewState || null,
        floatData,
        isLineSegments
      });
    }

    items.viewState = embeddedViewState;
    return items;
  }

  function decode(buffer) {
    verifyCaller();
    const u8 = new Uint8Array(buffer);
    if (isSecureVTS2(u8)) return decodeSecureVTS2(buffer);
    if (isLegacyVTS1(u8)) return decodeLegacyVTS1(buffer);
    throw new Error('Invalid or unrecognized .vts file signature.');
  }

  // ═══════════════════════════════════════════════════════════
  // CADMATIC .3DD PARSER ENGINE
  // ═══════════════════════════════════════════════════════════
  function parse3ddText(textData, aciColors) {
    verifyCaller();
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
      if (aciColors && cIdx > 0 && cIdx < aciColors.length) return aciColors[cIdx];
      if (cIdx >= 160 && cIdx <= 255) {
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
        const cogThickness = meta['NCH_NCH_THICKNESS'] || meta['NCH_THICKNESS'] || meta['thk'] || '';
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
            cogThickness,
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

    return {
      rawObjects,
      useOriginalColors: uniqueFileColors.size > 1
    };
  }

  // ═══════════════════════════════════════════════════════════
  // UNIVERSAL AUTO-COLOR ENGINE (SUPPORTS .3DD, .3DM, .STP, .DXF)
  // ═══════════════════════════════════════════════════════════
  function applyAutoColor(meshList, enable) {
    verifyCaller();
    const isEnabled = Boolean(enable);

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
      '', 'default', 'layer 0', '0', 'step_body', 'iges_surface', 'dxf_default'
    ]);

    const distinctPanels = new Set();
    meshList.forEach((m) => {
      const lyr = (m.userData.layerName || '').trim();
      if (!genericLayers.has(lyr.toLowerCase())) {
        distinctPanels.add(lyr.toLowerCase());
      }
    });
    const hasRichPanels = distinctPanels.size > 1;

    const tempBox = new THREE.Box3();
    const tempSize = new THREE.Vector3();
    const tempCenter = new THREE.Vector3();

    meshList.forEach((m, idx) => {
      if (!m.material || !m.material.color) return;

      if (m.userData.trueOriginalColor === undefined) {
        m.userData.trueOriginalColor = m.userData.originalColor ?? m.material.color.getHex();
      }

      if (!isEnabled) {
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

      if (/\bfb\b|\bfb[\d_-]|flat\s*bar/.test(combined)) {
        targetHex = COLOR_FB;
      } else if (/\bbp\b|\bbp[\d_-]|\bhp\s*\d|bulb/.test(combined)) {
        targetHex = COLOR_BP;
      } else if (/\bstiff|stiffener|\bstf\b|bracket|\bbkt\b|profile|\bangle\b|\bt-bar\b|\bl-bar\b/.test(combined)) {
        targetHex = COLOR_STIFF;
      } else {
        const cleanLayer = layer.trim();
        if (hasRichPanels && !genericLayers.has(cleanLayer.toLowerCase())) {
          targetHex = getSectionColor(`PANEL_${cleanLayer}`);
        } else {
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

            if (dMax / Math.max(dMid, 1) > 4.5 && dMid < 350) {
              targetHex = COLOR_STIFF;
            } else if (dims[2].axis === 'z') {
              targetHex = getSectionColor(`DECK_Z_${Math.round(tempCenter.z / 300)}_${idx % 4}`);
            } else if (dims[2].axis === 'x') {
              targetHex = getSectionColor(`FRAME_BHD_X_${Math.round(tempCenter.x / 350)}_${idx % 4}`);
            } else {
              targetHex = getSectionColor(`GIRDER_SHELL_Y_${Math.round(tempCenter.y / 350)}_${idx % 4}`);
            }
          } else {
            targetHex = getSectionColor(`PART_IDX_${idx}`);
          }
        }
      }

      m.material.color.setHex(targetHex);
      m.material.needsUpdate = true;
    });

    return isEnabled;
  }

  // ═══════════════════════════════════════════════════════════
  // CADMATIC COG EXCEL PARSER (INCLUDES THICKNESS DETECTION)
  // ═══════════════════════════════════════════════════════════
  function parseCogExcelRows(rows) {
    verifyCaller();
    let colMap = { part: 0, panel: 1, cogL: 3, cogB: 4, cogH: 5, weight: 6, desc: 7, thk: -1 };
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
          else if (h === 'thk' || h === 't' || h.includes('thick') || h.includes('thk')) colMap.thk = idx;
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
      const thkVal = (colMap.thk !== -1) ? parseFloat(row[colMap.thk]) : NaN;

      if (!isNaN(cogL) && !isNaN(cogB) && !isNaN(cogH)) {
        cogRecords.push({
          partRaw,
          panel: panelRaw,
          desc: descRaw,
          cogL,
          cogB,
          cogH,
          weight: isNaN(weightVal) ? '' : `${weightVal} KG`,
          thickness: (!isNaN(thkVal) && thkVal > 0) ? String(thkVal) : '',
          used: false
        });
      }
    });

    if (cogRecords.length === 0) {
      throw new Error('No valid COG rows found in this Excel sheet.');
    }
    return cogRecords;
  }

  // ═══════════════════════════════════════════════════════════
  // CURVED SURFACE GIRTH SOLVER (SHARED MESH + MULTI-PLANE + RAY-SWEEP BACKUP)
  // ═══════════════════════════════════════════════════════════
  function computeSectionGirth({ p1, p2, mesh1, mesh2, n1, n2, camera, modelBBox, meshList }) {
    verifyCaller();
    const chordVec = new THREE.Vector3().subVectors(p2, p1);
    const chordDist = chordVec.length();

    if (chordDist < 1e-6) {
      return { chordDist, finalArc: chordDist, pathPoints: [p1.clone(), p2.clone()], isFallback: false };
    }

    const modelDiag = (modelBBox && !modelBBox.isEmpty())
      ? modelBBox.getSize(new THREE.Vector3()).length()
      : Math.max(chordDist * 5, 1000);

    const isSmallUnit = modelDiag < 50;
    const weldTol = isSmallUnit
      ? Math.max(1e-4, Math.min(0.01, chordDist * 0.0012))
      : Math.max(0.5, Math.min(3.0, chordDist * 0.0012));
    const planeCullEps = weldTol * 0.6;
    const sliceEps = weldTol * 0.15;
    const maxAttachDist = Math.max(chordDist * 0.06, modelDiag * 0.005, weldTol * 4);
    const maxBridgeDist = Math.max(chordDist * 0.09, modelDiag * 0.008, weldTol * 8);

    const chordDir = chordVec.clone().divideScalar(chordDist);
    const midPt = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
    const toCam = new THREE.Vector3().subVectors(camera.position, midPt).normalize();
    const viewDir = toCam.clone().negate();

    const _ab = new THREE.Vector3(), _ac = new THREE.Vector3(), _ap = new THREE.Vector3();
    const _bp = new THREE.Vector3(), _cp = new THREE.Vector3(), _closest = new THREE.Vector3();
    function pointToTriDistSq(p, a, b, c) {
      _ab.subVectors(b, a);
      _ac.subVectors(c, a);
      _ap.subVectors(p, a);
      const d1 = _ab.dot(_ap), d2 = _ac.dot(_ap);
      if (d1 <= 0 && d2 <= 0) return p.distanceToSquared(a);

      _bp.subVectors(p, b);
      const d3 = _ab.dot(_bp), d4 = _ac.dot(_bp);
      if (d3 >= 0 && d4 <= d3) return p.distanceToSquared(b);

      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        _closest.copy(a).addScaledVector(_ab, d1 / (d1 - d3));
        return p.distanceToSquared(_closest);
      }

      _cp.subVectors(p, c);
      const d5 = _ab.dot(_cp), d6 = _ac.dot(_cp);
      if (d6 >= 0 && d5 <= d6) return p.distanceToSquared(c);

      const vb = d5 * d2 - d1 * d6;
      if (vb <= 0 && d2 >= 0 && d6 <= 0) {
        _closest.copy(a).addScaledVector(_ac, d2 / (d2 - d6));
        return p.distanceToSquared(_closest);
      }

      const va = d3 * d6 - d5 * d4;
      if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
        const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
        _closest.subVectors(c, b).multiplyScalar(w).add(b);
        return p.distanceToSquared(_closest);
      }

      const denom = 1 / (va + vb + vc);
      _closest.copy(a).addScaledVector(_ab, vb * denom).addScaledVector(_ac, vc * denom);
      return p.distanceToSquared(_closest);
    }

    const allVisibleMeshes = Array.isArray(meshList)
      ? meshList.filter(m => m && m.visible && m.isMesh && m.geometry && m.geometry.attributes && m.geometry.attributes.position)
      : [mesh2, mesh1].filter((m, idx, arr) => m && m.isMesh && m.geometry && arr.indexOf(m) === idx);

    if (allVisibleMeshes.length === 0) {
      return { chordDist, finalArc: chordDist, pathPoints: [p1.clone(), p2.clone()], isFallback: false };
    }

    const touchTol = Math.max(weldTol * 6, chordDist * 0.025, isSmallUnit ? 0.01 : 8.0);
    const touchTolSq = touchTol * touchTol;
    const regionBox = new THREE.Box3().expandByPoint(p1).expandByPoint(p2).expandByScalar(Math.max(chordDist * 0.65, touchTol * 4));
    const meshBox = new THREE.Box3();
    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), triNormal = new THREE.Vector3();

    const sharedBothMeshes = [];
    const regionMeshes = [];

    for (let mIdx = 0; mIdx < allVisibleMeshes.length; mIdx++) {
      const m = allVisibleMeshes[mIdx];
      m.updateMatrixWorld(true);
      meshBox.setFromObject(m);
      if (meshBox.isEmpty() || !meshBox.intersectsBox(regionBox)) continue;
      regionMeshes.push(m);

      if (meshBox.distanceToPoint(p1) > touchTol || meshBox.distanceToPoint(p2) > touchTol) continue;

      const pos = m.geometry.attributes.position;
      const idx = m.geometry.index;
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      let d1MinSq = Infinity, d2MinSq = Infinity;

      for (let i = 0; i < triCount; i++) {
        const i0 = idx ? idx.getX(i * 3) : i * 3;
        const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
        const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
        vA.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);

        const d1Sq = pointToTriDistSq(p1, vA, vB, vC);
        if (d1Sq < d1MinSq) d1MinSq = d1Sq;
        const d2Sq = pointToTriDistSq(p2, vA, vB, vC);
        if (d2Sq < d2MinSq) d2MinSq = d2Sq;
        if (d1MinSq <= touchTolSq * 0.04 && d2MinSq <= touchTolSq * 0.04) break;
      }

      if (d1MinSq <= touchTolSq && d2MinSq <= touchTolSq) {
        const clickedBonus = (m === mesh1 || m === mesh2) ? -0.5 : 0;
        sharedBothMeshes.push({ mesh: m, score: d1MinSq + d2MinSq + clickedBonus });
      }
    }

    sharedBothMeshes.sort((a, b) => a.score - b.score);

    const meshGroupCandidates = [];
    if (sharedBothMeshes.length > 0) {
      sharedBothMeshes.slice(0, 3).forEach(item => meshGroupCandidates.push([item.mesh]));
    }
    const clickedPair = [];
    if (mesh2 && mesh2.isMesh) clickedPair.push(mesh2);
    if (mesh1 && mesh1.isMesh && mesh1 !== mesh2) clickedPair.push(mesh1);
    if (clickedPair.length > 0) meshGroupCandidates.push(clickedPair);
    if (regionMeshes.length > 1) meshGroupCandidates.push(regionMeshes);

    function estimateSurfaceNormal(targetMeshes) {
      const sumN = new THREE.Vector3();
      const endRadSq = Math.pow(Math.max(chordDist * 0.35, touchTol * 4), 2);
      const tCtr = new THREE.Vector3();

      for (let mIdx = 0; mIdx < targetMeshes.length; mIdx++) {
        const m = targetMeshes[mIdx];
        const pos = m.geometry.attributes.position;
        const idx = m.geometry.index;
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
        const step = Math.max(1, Math.floor(triCount / 500));

        for (let i = 0; i < triCount; i += step) {
          const i0 = idx ? idx.getX(i * 3) : i * 3;
          const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
          const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
          vA.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
          vB.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
          vC.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);

          tCtr.addVectors(vA, vB).add(vC).multiplyScalar(1 / 3);
          if (tCtr.distanceToSquared(p1) > endRadSq && tCtr.distanceToSquared(p2) > endRadSq) continue;

          e1.subVectors(vB, vA);
          e2.subVectors(vC, vA);
          triNormal.crossVectors(e1, e2);
          if (triNormal.lengthSq() < 1e-12) continue;
          if (triNormal.dot(toCam) < 0) triNormal.negate();
          sumN.add(triNormal);
        }
      }
      return sumN.lengthSq() > 1e-10 ? sumN.normalize() : null;
    }

    function buildCandidatePlanes(targetMeshes) {
      const planes = [];
      const addUniquePlane = (nVec) => {
        if (!nVec || nVec.lengthSq() < 1e-10) return;
        const pn = nVec.clone().normalize();
        for (let i = 0; i < planes.length; i++) {
          if (Math.abs(planes[i].dot(pn)) > 0.992) return;
        }
        planes.push(pn);
      };

      const axisTol = Math.max(chordDist * 0.015, isSmallUnit ? 0.005 : 2.5);
      if (Math.abs(chordVec.x) <= axisTol) addUniquePlane(new THREE.Vector3(1, 0, 0));
      if (Math.abs(chordVec.y) <= axisTol) addUniquePlane(new THREE.Vector3(0, 1, 0));
      if (Math.abs(chordVec.z) <= axisTol) addUniquePlane(new THREE.Vector3(0, 0, 1));

      const surfN = estimateSurfaceNormal(targetMeshes);
      if (surfN) addUniquePlane(new THREE.Vector3().crossVectors(chordVec, surfN));

      if (n1 || n2) {
        const refN = new THREE.Vector3();
        if (n1) { const t1 = n1.clone(); if (t1.dot(toCam) < 0) t1.negate(); refN.add(t1); }
        if (n2) { const t2 = n2.clone(); if (t2.dot(toCam) < 0) t2.negate(); refN.add(t2); }
        if (refN.lengthSq() > 1e-6) addUniquePlane(new THREE.Vector3().crossVectors(chordVec, refN));
      }

      const camPlane = new THREE.Vector3().crossVectors(chordVec, viewDir);
      if (camPlane.lengthSq() < 1e-10) camPlane.crossVectors(chordVec, camera.up);
      if (camPlane.lengthSq() < 1e-10) camPlane.set(0, 0, 1);
      addUniquePlane(camPlane);

      return planes;
    }

    function solveForMeshGroupAndPlane(targetMeshes, planeNormal) {
      const planeConstant = -planeNormal.dot(p1);
      let refNormalDotCam = null;
      if (n1 && n2) {
        const avgN = new THREE.Vector3().addVectors(n1, n2);
        if (avgN.lengthSq() > 1e-6) refNormalDotCam = avgN.normalize().dot(toCam);
      } else if (n1 || n2) {
        refNormalDotCam = (n1 || n2).dot(toCam);
      }

      const candidateTris = [];
      let fallbackNormalDotCam = 0;
      let minRefDistSq = Infinity;
      const triCenter = new THREE.Vector3();

      targetMeshes.forEach((m) => {
        if (!m || !m.isMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) return;
        const pos = m.geometry.attributes.position;
        const idx = m.geometry.index;
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

        for (let i = 0; i < triCount; i++) {
          const i0 = idx ? idx.getX(i * 3) : i * 3;
          const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
          const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;

          vA.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
          vB.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
          vC.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);

          const dA0 = planeNormal.dot(vA) + planeConstant;
          const dB0 = planeNormal.dot(vB) + planeConstant;
          const dC0 = planeNormal.dot(vC) + planeConstant;
          if ((dA0 > planeCullEps && dB0 > planeCullEps && dC0 > planeCullEps) ||
              (dA0 < -planeCullEps && dB0 < -planeCullEps && dC0 < -planeCullEps)) {
            continue;
          }

          e1.subVectors(vB, vA);
          e2.subVectors(vC, vA);
          triNormal.crossVectors(e1, e2);
          const areaSq = triNormal.lengthSq();
          if (areaSq < 1e-12) continue;
          triNormal.divideScalar(Math.sqrt(areaSq));

          const nDotCam = triNormal.dot(toCam);
          if (refNormalDotCam === null) {
            triCenter.addVectors(vA, vB).add(vC).multiplyScalar(1 / 3);
            const minD = Math.min(triCenter.distanceToSquared(p1), triCenter.distanceToSquared(p2));
            if (minD < minRefDistSq) {
              minRefDistSq = minD;
              fallbackNormalDotCam = nDotCam;
            }
          }

          candidateTris.push({
            a: vA.clone(), b: vB.clone(), c: vC.clone(),
            dA: dA0, dB: dB0, dC: dC0, nDotCam
          });
        }
      });

      if (candidateTris.length === 0) return null;
      if (refNormalDotCam === null) refNormalDotCam = fallbackNormalDotCam;
      const normalSign = refNormalDotCam >= 0 ? 1 : -1;

      function sliceTriangles(sameSideOnly) {
        const segments = [];
        const minSegLenSq = (sliceEps * 0.5) * (sliceEps * 0.5);

        for (let i = 0; i < candidateTris.length; i++) {
          const tri = candidateTris[i];
          if (sameSideOnly && (tri.nDotCam * normalSign) < -0.05) continue;

          const dA = tri.dA, dB = tri.dB, dC = tri.dC;
          if ((dA > sliceEps && dB > sliceEps && dC > sliceEps) ||
              (dA < -sliceEps && dB < -sliceEps && dC < -sliceEps)) {
            continue;
          }

          const pts = [];
          const addUnique = (pt) => {
            for (let k = 0; k < pts.length; k++) {
              if (pts[k].distanceToSquared(pt) <= minSegLenSq) return;
            }
            pts.push(pt);
          };

          if (Math.abs(dA) <= sliceEps) addUnique(tri.a.clone());
          if (Math.abs(dB) <= sliceEps) addUnique(tri.b.clone());
          if (Math.abs(dC) <= sliceEps) addUnique(tri.c.clone());

          if (dA * dB < 0) addUnique(new THREE.Vector3().lerpVectors(tri.a, tri.b, dA / (dA - dB)));
          if (dB * dC < 0) addUnique(new THREE.Vector3().lerpVectors(tri.b, tri.c, dB / (dB - dC)));
          if (dC * dA < 0) addUnique(new THREE.Vector3().lerpVectors(tri.c, tri.a, dC / (dC - dA)));

          if (pts.length === 2) {
            if (pts[0].distanceToSquared(pts[1]) > minSegLenSq) segments.push([pts[0], pts[1]]);
          } else if (pts.length === 3) {
            segments.push([pts[0], pts[1]], [pts[1], pts[2]], [pts[2], pts[0]]);
          }
        }
        return segments;
      }

      function solveShortestSectionPath(segments, allowGapBridging) {
        if (!segments || segments.length === 0) return null;

        const nodes = [];
        const cellMap = new Map();
        const adj = [];
        const weldTolSq = weldTol * weldTol;

        function getOrCreateNode(pt) {
          const gx = Math.round(pt.x / weldTol);
          const gy = Math.round(pt.y / weldTol);
          const gz = Math.round(pt.z / weldTol);

          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              for (let dz = -1; dz <= 1; dz++) {
                const bucket = cellMap.get(`${gx + dx}_${gy + dy}_${gz + dz}`);
                if (bucket) {
                  for (let i = 0; i < bucket.length; i++) {
                    const idx = bucket[i];
                    if (nodes[idx].distanceToSquared(pt) <= weldTolSq) return idx;
                  }
                }
              }
            }
          }

          const newIdx = nodes.length;
          nodes.push(pt.clone());
          adj.push([]);
          const key = `${gx}_${gy}_${gz}`;
          if (!cellMap.has(key)) cellMap.set(key, []);
          cellMap.get(key).push(newIdx);
          return newIdx;
        }

        function addEdge(u, v) {
          if (u === v) return;
          const w = nodes[u].distanceTo(nodes[v]);
          if (w < 1e-8) return;
          adj[u].push({ to: v, w });
          adj[v].push({ to: u, w });
        }

        const segNodePairs = [];
        segments.forEach(([s0, s1]) => {
          const u = getOrCreateNode(s0);
          const v = getOrCreateNode(s1);
          if (u !== v) {
            addEdge(u, v);
            segNodePairs.push([u, v]);
          }
        });

        if (segNodePairs.length === 0) return null;

        const attachPairs = [];
        const maxAttachSq = maxAttachDist * maxAttachDist;

        function attachEndpointToGraph(targetPt) {
          let bestDistSq = Infinity, bestProj = null, bestPair = null;
          const ab = new THREE.Vector3(), ap = new THREE.Vector3(), proj = new THREE.Vector3();
          for (let i = 0; i < segNodePairs.length; i++) {
            const [u, v] = segNodePairs[i];
            const a = nodes[u], b = nodes[v];
            ab.subVectors(b, a);
            const lenSq = ab.lengthSq();
            if (lenSq < 1e-12) continue;
            ap.subVectors(targetPt, a);
            const t = THREE.MathUtils.clamp(ap.dot(ab) / lenSq, 0, 1);
            proj.copy(a).addScaledVector(ab, t);
            const dSq = proj.distanceToSquared(targetPt);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestProj = proj.clone();
              bestPair = [u, v];
            }
          }

          if (!bestPair || bestDistSq > maxAttachSq) {
            attachPairs.push(null);
            return -1;
          }

          attachPairs.push(bestPair);
          const projNode = getOrCreateNode(bestProj);
          addEdge(projNode, bestPair[0]);
          addEdge(projNode, bestPair[1]);

          if (bestDistSq > weldTolSq) {
            const exactNode = getOrCreateNode(targetPt);
            addEdge(exactNode, projNode);
            return exactNode;
          }
          return projNode;
        }

        const startNode = attachEndpointToGraph(p1);
        const endNode = attachEndpointToGraph(p2);
        if (startNode === -1 || endNode === -1) return null;

        const pairA = attachPairs[0], pairB = attachPairs[1];
        if (pairA && pairB &&
            ((pairA[0] === pairB[0] && pairA[1] === pairB[1]) ||
             (pairA[0] === pairB[1] && pairA[1] === pairB[0]))) {
          addEdge(startNode, endNode);
        }

        if (allowGapBridging) {
          const openEnds = [];
          for (let i = 0; i < nodes.length; i++) {
            if (adj[i].length === 1 && i !== startNode && i !== endNode) openEnds.push(i);
          }
          for (let i = 0; i < openEnds.length; i++) {
            for (let j = i + 1; j < openEnds.length; j++) {
              const u = openEnds[i], v = openEnds[j];
              const d = nodes[u].distanceTo(nodes[v]);
              if (d > weldTol && d <= maxBridgeDist) addEdge(u, v);
            }
          }
        }

        const n = nodes.length;
        const dist = new Float64Array(n).fill(Infinity);
        const prev = new Int32Array(n).fill(-1);
        const hd = [], hn = [];

        const pushHeap = (d, node) => {
          hd.push(d); hn.push(node);
          let i = hd.length - 1;
          while (i > 0) {
            const p = (i - 1) >> 1;
            if (hd[p] <= hd[i]) break;
            [hd[p], hd[i]] = [hd[i], hd[p]];
            [hn[p], hn[i]] = [hn[i], hn[p]];
            i = p;
          }
        };

        const popHeap = () => {
          const topD = hd[0], topN = hn[0];
          const lastD = hd.pop(), lastN = hn.pop();
          if (hd.length > 0) {
            hd[0] = lastD; hn[0] = lastN;
            let i = 0, len = hd.length;
            while (true) {
              const l = (i << 1) + 1, r = l + 1;
              let m = i;
              if (l < len && hd[l] < hd[m]) m = l;
              if (r < len && hd[r] < hd[m]) m = r;
              if (m === i) break;
              [hd[m], hd[i]] = [hd[i], hd[m]];
              [hn[m], hn[i]] = [hn[i], hn[m]];
              i = m;
            }
          }
          return [topD, topN];
        };

        dist[startNode] = 0;
        pushHeap(0, startNode);

        while (hd.length > 0) {
          const [d, u] = popHeap();
          if (d > dist[u]) continue;
          if (u === endNode) break;
          const neighbors = adj[u];
          for (let k = 0; k < neighbors.length; k++) {
            const edge = neighbors[k];
            const nd = d + edge.w;
            if (nd < dist[edge.to]) {
              dist[edge.to] = nd;
              prev[edge.to] = u;
              pushHeap(nd, edge.to);
            }
          }
        }

        if (!isFinite(dist[endNode])) return null;

        const pathPoints = [];
        let curr = endNode;
        while (curr !== -1) { pathPoints.push(nodes[curr]); curr = prev[curr]; }
        pathPoints.reverse();

        let totalLen = 0;
        for (let i = 0; i < pathPoints.length - 1; i++) {
          totalLen += pathPoints[i].distanceTo(pathPoints[i + 1]);
        }
        return { pathPoints, totalLen, isFallback: allowGapBridging };
      }

      const sameSideSegs = sliceTriangles(true);
      let res = solveShortestSectionPath(sameSideSegs, false);
      if (!res) {
        const allSegs = sliceTriangles(false);
        res = solveShortestSectionPath(allSegs, false) || solveShortestSectionPath(allSegs, true);
      }
      return res;
    }

    function solveRaySweepBackup(targetMeshes, planeNormal) {
      const sweepDir = new THREE.Vector3().crossVectors(planeNormal, chordDir);
      if (sweepDir.lengthSq() < 1e-10) return null;
      sweepDir.normalize();
      if (sweepDir.dot(toCam) < 0) sweepDir.negate();

      const steps = 40;
      const span = Math.max(chordDist * 0.75, touchTol * 6);
      const raycaster = new THREE.Raycaster();
      const negSweep = sweepDir.clone().negate();
      const origin = new THREE.Vector3();
      const basePt = new THREE.Vector3();
      const pts = [p1.clone()];
      let hitCount = 0;

      for (let s = 1; s < steps; s++) {
        basePt.lerpVectors(p1, p2, s / steps);
        origin.copy(basePt).addScaledVector(sweepDir, span);
        raycaster.set(origin, negSweep);
        raycaster.far = span * 2;
        const hits = raycaster.intersectObjects(targetMeshes, false);
        if (hits.length > 0) {
          const prevPt = pts[pts.length - 1];
          let bestHit = hits[0].point;
          let bestDistSq = bestHit.distanceToSquared(prevPt);
          for (let h = 1; h < hits.length; h++) {
            const dSq = hits[h].point.distanceToSquared(prevPt);
            if (dSq < bestDistSq) { bestDistSq = dSq; bestHit = hits[h].point; }
          }
          if (bestHit.distanceTo(basePt) <= span * 0.85) {
            pts.push(bestHit.clone());
            hitCount++;
          }
        }
      }

      if (hitCount < 4) return null;
      pts.push(p2.clone());
      let totalLen = 0;
      for (let i = 0; i < pts.length - 1; i++) totalLen += pts[i].distanceTo(pts[i + 1]);
      return { pathPoints: pts, totalLen: Math.max(totalLen, chordDist), isFallback: true };
    }

    let bestFallback = null;
    for (let g = 0; g < meshGroupCandidates.length; g++) {
      const grp = meshGroupCandidates[g];
      const planes = buildCandidatePlanes(grp);
      for (let p = 0; p < planes.length; p++) {
        const solved = solveForMeshGroupAndPlane(grp, planes[p]);
        if (solved) {
          if (!solved.isFallback) {
            return {
              chordDist,
              finalArc: Math.max(solved.totalLen, chordDist),
              pathPoints: solved.pathPoints,
              isFallback: false
            };
          }
          if (!bestFallback) bestFallback = solved;
        }
      }
      if (!bestFallback && planes.length > 0) {
        const rayRes = solveRaySweepBackup(grp, planes[0]);
        if (rayRes) bestFallback = rayRes;
      }
    }

    if (bestFallback) {
      return {
        chordDist,
        finalArc: Math.max(bestFallback.totalLen, chordDist),
        pathPoints: bestFallback.pathPoints,
        isFallback: bestFallback.isFallback
      };
    }

    return {
      chordDist,
      finalArc: chordDist,
      pathPoints: [p1.clone(), p2.clone()],
      isFallback: true
    };
  }

  // ═══════════════════════════════════════════════════════════
  // COMPLETE OUTER HULL SHELL & TOP DECK CLASSIFIER
  // ═══════════════════════════════════════════════════════════
  function classifyHullParts(meshList, modelBBox) {
    verifyCaller();
    const unitBox = (modelBBox && !modelBBox.isEmpty())
      ? modelBBox.clone()
      : new THREE.Box3();

    if (unitBox.isEmpty()) {
      meshList.forEach((m) => {
        if (m && m.isMesh) unitBox.expandByObject(m);
      });
    }

    const uSize = unitBox.getSize(new THREE.Vector3());
    const uMax = Math.max(uSize.x, uSize.y, uSize.z, 1);
    const sx = Math.max(uSize.x, 1);
    const sy = Math.max(uSize.y, 1);
    const sz = Math.max(uSize.z, 1);

    const shellMeshes = [];
    const structureMeshes = [];
    const candidates = [];

    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nVec = new THREE.Vector3();

    meshList.forEach((m) => {
      if (!m || !m.geometry) return;
      if (m.isLineSegments) {
        structureMeshes.push(m);
        return;
      }

      const name = (m.userData.name || '').toLowerCase();
      const layer = (m.userData.layerName || '').toLowerCase();
      const desc = (m.userData.cogDesc || '').toLowerCase();
      const pType = (m.userData.partType || '').toLowerCase();
      const combined = `${pType} ${desc} ${name} ${layer}`;

      const pBox = new THREE.Box3().setFromObject(m);
      if (pBox.isEmpty()) {
        structureMeshes.push(m);
        return;
      }
      const pSize = pBox.getSize(new THREE.Vector3());
      const dims = [pSize.x, pSize.y, pSize.z].sort((a, b) => b - a);
      const L = dims[0];
      const B = dims[1];

      const isInternalStructKeyword =
        /\bbhd\b|bulkhead|\bbp\b|\bbp[\d_-]|bulb|\bhp\s*\d|\bfb\b|\bfb[\d_-]|flat\s*bar|\bstf\b|stiff|bracket|\bbkt\b|profile|\bangle\b|\bt-bar\b|\bl-bar\b|\bframe\b|\bfr[\s._-]*\d|\bweb\b|\bfloor\b|\bgirder\b|stringer|transverse|collar|chock|rib|pillar|carling|coaming|seat|foundation/.test(combined);

      if (isInternalStructKeyword) {
        structureMeshes.push(m);
        return;
      }

      const isSlenderProfile = (L / Math.max(B, 1) > 3.6) && (B < Math.max(sy, sz) * 0.25);
      const isSmallBracket = (L < uMax * 0.20) && (B < Math.max(sy, sz) * 0.18);
      if (isSlenderProfile || isSmallBracket) {
        structureMeshes.push(m);
        return;
      }

      const isExplicitOuterShell =
        /\bshell\b|\bhull\b|strake|\bbilge\b|\bkeel\b|\bsheer\b|garboard|outer\s*plate|side\s*plate|bottom\s*plate|transom|bulwark|upper\s*deck|main\s*deck|weather\s*deck|top\s*deck/.test(combined);

      if (isExplicitOuterShell) {
        shellMeshes.push(m);
        return;
      }

      let sumNx = 0, sumNy = 0, sumNz = 0;
      let isCurvedPlate = false;
      const pos = m.geometry.attributes.position;

      if (pos && pos.count >= 9) {
        const idx = m.geometry.index;
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
        const step = Math.max(1, Math.floor(triCount / 120));
        let refNormal = null;
        let curvedCount = 0;

        for (let i = 0; i < triCount; i += step) {
          const i0 = idx ? idx.getX(i * 3) : i * 3;
          const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
          const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;

          vA.fromBufferAttribute(pos, i0);
          vB.fromBufferAttribute(pos, i1);
          vC.fromBufferAttribute(pos, i2);
          e1.subVectors(vB, vA);
          e2.subVectors(vC, vA);
          nVec.crossVectors(e1, e2);
          const area = nVec.length();
          if (area < 1e-6) continue;

          sumNx += Math.abs(nVec.x);
          sumNy += Math.abs(nVec.y);
          sumNz += Math.abs(nVec.z);

          nVec.divideScalar(area);
          if (!refNormal) {
            refNormal = nVec.clone();
          } else {
            const absDot = Math.abs(refNormal.dot(nVec));
            if (absDot < 0.97 && absDot > 0.22) {
              curvedCount++;
              if (curvedCount >= 2) isCurvedPlate = true;
            }
          }
        }
      }

      const nMag = Math.hypot(sumNx, sumNy, sumNz) || 1;
      const avgNx = sumNx / nMag;
      const avgNy = sumNy / nMag;
      const avgNz = sumNz / nMag;

      if (!isCurvedPlate && avgNx > 0.72) {
        structureMeshes.push(m);
        return;
      }

      if (isCurvedPlate && L >= uMax * 0.16 && B >= Math.min(sy, sz) * 0.12) {
        shellMeshes.push(m);
        return;
      }

      candidates.push({ m, pBox, pSize, L, B, avgNx, avgNy, avgNz });
    });

    const NUM_BANDS = 4;
    const bandMinY = new Float64Array(NUM_BANDS).fill(Infinity);
    const bandMaxY = new Float64Array(NUM_BANDS).fill(-Infinity);

    candidates.forEach(({ pBox, L, B, avgNy }) => {
      if (avgNy > 0.45 && L >= uMax * 0.18 && B >= Math.min(sx, sz) * 0.14) {
        const zMid = (pBox.min.z + pBox.max.z) * 0.5;
        const bIdx = Math.min(NUM_BANDS - 1, Math.max(0, Math.floor(((zMid - unitBox.min.z) / sz) * NUM_BANDS)));
        if (pBox.min.y < bandMinY[bIdx]) bandMinY[bIdx] = pBox.min.y;
        if (pBox.max.y > bandMaxY[bIdx]) bandMaxY[bIdx] = pBox.max.y;
      }
    });

    const sideSkinTolY = Math.max(sy * 0.08, 180);
    const topDeckTolZ = Math.max(sz * 0.18, 220);
    const bottomShellTolZ = Math.max(sz * 0.18, 220);

    candidates.forEach(({ m, pBox, L, B, avgNy, avgNz }) => {
      const isLargePlate = (L >= uMax * 0.18) && (B >= Math.min(sx, sy, sz) * 0.14);
      if (!isLargePlate) {
        structureMeshes.push(m);
        return;
      }

      if (avgNz > 0.68 && pBox.max.z >= unitBox.max.z - topDeckTolZ) {
        shellMeshes.push(m);
        return;
      }

      if (avgNz > 0.62 && pBox.min.z <= unitBox.min.z + bottomShellTolZ) {
        shellMeshes.push(m);
        return;
      }

      if (avgNy > 0.48) {
        const zMid = (pBox.min.z + pBox.max.z) * 0.5;
        const bIdx = Math.min(NUM_BANDS - 1, Math.max(0, Math.floor(((zMid - unitBox.min.z) / sz) * NUM_BANDS)));
        const localMinY = isFinite(bandMinY[bIdx]) ? bandMinY[bIdx] : unitBox.min.y;
        const localMaxY = isFinite(bandMaxY[bIdx]) ? bandMaxY[bIdx] : unitBox.max.y;

        if (pBox.min.y <= localMinY + sideSkinTolY || pBox.max.y >= localMaxY - sideSkinTolY) {
          shellMeshes.push(m);
          return;
        }
      }

      structureMeshes.push(m);
    });

    return { shellMeshes, structureMeshes };
  }

  return {
    VERSION,
    authorize,
    encode,
    decode,
    isVTSBuffer,
    isLegacyVTS1,
    parse3ddText,
    applyAutoColor,
    parseCogExcelRows,
    computeSectionGirth,
    classifyHullParts
  };
})();
