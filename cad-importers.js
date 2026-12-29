'use strict';

window.CSL_CAD_IMPORTERS = (() => {
  const scriptPromises = {};
  let rhinoModule = null, rhinoInitPromise = null;
  let occtEngine = null, occtInitPromise = null;

  const ACI_COLORS = [
    0x000000,0xff0000,0xffff00,0x00ff00,0x00ffff,0x0000ff,0xff00ff,0xffffff,0x808080,0xc0c0c0,
    0xff0000,0xff7f7f,0xcc0000,0xcc6666,0x990000,0x994c4c,0x660000,0x663333,0x330000,0x331919,
    0xff3f00,0xff9f7f,0xcc3300,0xcc7f66,0x992600,0x995f4c,0x661900,0x663f33,0x330c00,0x331f19,
    0xff7f00,0xffbf7f,0xcc6600,0xcc9966,0x994c00,0x99734c,0x663300,0x664c33,0x331900,0x332619,
    0xffbf00,0xffdf7f,0xcc9900,0xccb366,0x997300,0x99864c,0x664c00,0x665933,0x332600,0x332c19,
    0xffff00,0xffff7f,0xcccc00,0xcccc66,0x999900,0x99994c,0x666600,0x666633,0x333300,0x333319,
    0xbfff00,0xdfff7f,0x99cc00,0xb3cc66,0x739900,0x86994c,0x4c6600,0x596633,0x263300,0x2c3319,
    0x7fff00,0xbfff7f,0x66cc00,0x99cc66,0x4c9900,0x73994c,0x336600,0x4c6633,0x193300,0x263319,
    0x3fff00,0x9fff7f,0x33cc00,0x7fcc66,0x269900,0x5f994c,0x196600,0x3f6633,0x00ff00,0x7fff7f,
    0x00cc00,0x66cc66,0x009900,0x4c994c,0x006600,0x336633,0x00ff3f,0x7fff9f,0x00cc33,0x66cc7f,
    0x009926,0x4c995f,0x006619,0x33663f,0x00ff7f,0x7fffbf,0x00cc66,0x66cc99,0x00994c,0x4c9973,
    0x006633,0x33664c,0x00ffbf,0x7fffdf,0x00cc99,0x66ccb3,0x009973,0x4c9986,0x00664c,0x336659,
    0x00ffff,0x7fffff,0x00cccc,0x66cccc,0x009999,0x4c9999,0x006666,0x336666,0x00bfff,0x7fdfff,
    0x0099cc,0x66b3cc,0x007399,0x4c8699,0x004c66,0x335966,0x007fff,0x7fbfff,0x0066cc,0x6699cc,
    0x004c99,0x4c7399,0x003366,0x334c66,0x003fff,0x7f9fff,0x0033cc,0x667fcc,0x002699,0x4c5f99,
    0x001966,0x333f66,0x0000ff,0x7f7fff,0x0000cc,0x6666cc,0x000099,0x4c4c99,0x000066,0x333366
  ];

  function loadScriptOnce(src) {
    if (scriptPromises[src]) return scriptPromises[src];
    scriptPromises[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => {
        delete scriptPromises[src];
        reject(new Error(`Failed to load ${src}`));
      };
      document.head.appendChild(s);
    });
    return scriptPromises[src];
  }

  async function ensureRhino() {
    if (rhinoModule) return rhinoModule;
    if (!rhinoInitPromise) {
      rhinoInitPromise = (async () => {
        if (typeof rhino3dm === 'undefined') await loadScriptOnce('./rhino3dm.min.js');
        if (typeof rhino3dm === 'undefined') throw new Error('rhino3dm.min.js not available.');
        try {
          rhinoModule = await rhino3dm({ locateFile: (p) => p.endsWith('.wasm') ? './rhino3dm.wasm' : p });
        } catch (e) {
          rhinoModule = await rhino3dm();
        }
        return rhinoModule;
      })().catch((err) => {
        rhinoInitPromise = null;
        throw err;
      });
    }
    return rhinoInitPromise;
  }

  async function ensureOCCT() {
    if (occtEngine) return occtEngine;
    if (!occtInitPromise) {
      occtInitPromise = (async () => {
        if (typeof occtimportjs === 'undefined') await loadScriptOnce('./occt-import-js.js');
        if (typeof occtimportjs === 'undefined') throw new Error('occt-import-js.js not available.');
        occtEngine = await occtimportjs({ locateFile: (name) => './' + name });
        return occtEngine;
      })().catch((err) => {
        occtInitPromise = null;
        throw err;
      });
    }
    return occtInitPromise;
  }

  async function ensureDxfParser() {
    if (typeof DxfParser === 'undefined') await loadScriptOnce('./dxf-parser.js');
    if (typeof DxfParser === 'undefined') throw new Error('dxf-parser.js library missing.');
  }

  async function ensureXlsx() {
    if (typeof XLSX === 'undefined') await loadScriptOnce('./xlsx.full.min.js');
    if (typeof XLSX === 'undefined') throw new Error('Excel library (xlsx.full.min.js) not loaded.');
  }

  function resolveAciColor(colorVal, defaultHex = 0x38bdf8) {
    if (colorVal === undefined || colorVal === null || colorVal === 256 || colorVal === 0) return defaultHex;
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

  function nextFrameDelay(ms = 40) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function load3ddBuffer(ctx, textData, fileName) {
    ctx.showLoader(`Parsing CADMATIC .3DD: ${fileName}...`);
    ctx.clearModelScene();
    await nextFrameDelay(40);

    try {
      const { rawObjects, useOriginalColors } = ctx.getVtsCore().parse3ddText(textData, ACI_COLORS);

      rawObjects.forEach((obj) => {
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.Float32BufferAttribute(obj.positions, 3));
        geom.computeVertexNormals();

        const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
          color: obj.originalHex, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide,
          polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
        }));
        mesh.userData = {
          name: obj.partName, layerName: obj.panelName, cogWeight: obj.cogWeight,
          cogThickness: obj.cogThickness || '', cogDesc: obj.cogDesc, partType: obj.partType,
          originalColor: obj.originalHex, trueOriginalColor: obj.originalHex, _userHidden: false
        };

        ctx.modelRoot.add(mesh);
        ctx.meshList.push(mesh);
      });

      ctx.finalizeLoadedModel(null, false);
      ctx.applyAutoColorState(!useOriginalColors, false);
      ctx.persistCurrentModelToVts(200);
    } catch (err) {
      alert('CADMATIC .3DD Read Error:\n' + err.message);
    } finally {
      ctx.hideLoader();
    }
  }

  async function loadDxfBuffer(ctx, textData, fileName) {
    ctx.showLoader('Loading DXF Engine...');
    try {
      await ensureDxfParser();
      ctx.showLoader('Reconstructing CAD Members with Original Colors...');
      ctx.clearModelScene();
      await nextFrameDelay(50);

      const dxf = new DxfParser().parseSync(textData);
      if (!dxf) throw new Error('Corrupted or unreadable DXF structure.');

      const layerColorMap = {};
      const layerTable = (dxf.tables && dxf.tables.layer && dxf.tables.layer.layers)
        ? dxf.tables.layer.layers
        : (dxf.tables && dxf.tables.layers) ? dxf.tables.layers : {};

      Object.keys(layerTable).forEach((k) => {
        const lyr = layerTable[k];
        if (lyr) {
          if (lyr.color !== undefined) layerColorMap[k] = resolveAciColor(lyr.color, 0x38bdf8);
          else if (lyr.colorIndex !== undefined) layerColorMap[k] = resolveAciColor(lyr.colorIndex, 0x38bdf8);
        }
      });

      const expandedEntities = [];

      function getEntityExplicitColor(ent) {
        if (!ent) return null;
        if (ent.trueColor !== undefined && ent.trueColor > 0) return ent.trueColor & 0xffffff;
        if (ent.color !== undefined && ent.color !== 0 && ent.color !== 256) return resolveAciColor(ent.color);
        if (ent.colorIndex !== undefined && ent.colorIndex !== 0 && ent.colorIndex !== 256) return resolveAciColor(ent.colorIndex);
        return null;
      }

      function processEntity(ent, transformMatrix, parentColor, parentBlock) {
        if (ent.type === 'INSERT') {
          const blkName = ent.name;
          if (dxf.blocks && dxf.blocks[blkName] && dxf.blocks[blkName].entities) {
            const blk = dxf.blocks[blkName];
            const m = new THREE.Matrix4().compose(
              new THREE.Vector3(ent.position ? ent.position.x : 0, ent.position ? ent.position.y : 0, ent.position ? (ent.position.z || 0) : 0),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(ent.rotation || 0)),
              new THREE.Vector3(ent.xScale || 1, ent.yScale || 1, ent.zScale || 1)
            );

            const combinedMatrix = transformMatrix ? new THREE.Matrix4().multiplyMatrices(transformMatrix, m) : m;
            const explicitInsertCol = getEntityExplicitColor(ent);
            const currentInsertColor = (explicitInsertCol !== null)
              ? explicitInsertCol
              : (ent.layer && layerColorMap[ent.layer] !== undefined ? layerColorMap[ent.layer] : parentColor);

            blk.entities.forEach((bEnt) => {
              const cloneEnt = JSON.parse(JSON.stringify(bEnt));
              if (!cloneEnt.layer || cloneEnt.layer === '0') cloneEnt.layer = ent.layer || 'Default';
              processEntity(cloneEnt, combinedMatrix, currentInsertColor, blkName);
            });
          }
        } else {
          if (transformMatrix) {
            const vTemp = new THREE.Vector3();
            if (ent.vertices) {
              ent.vertices.forEach((v) => {
                vTemp.set(v.x, v.y, v.z || 0).applyMatrix4(transformMatrix);
                v.x = vTemp.x; v.y = vTemp.y; v.z = vTemp.z;
              });
            }
            if (ent.controlPoints) {
              ent.controlPoints.forEach((v) => {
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

      (dxf.entities || []).forEach((ent) => processEntity(ent, null, null, null));
      if (expandedEntities.length === 0) throw new Error('No renderable 3D entities found in this DXF.');

      const partBuckets = {};

      expandedEntities.forEach((ent) => {
        const lName = ent.layer || 'Default';
        const explicitCol = getEntityExplicitColor(ent);
        let resolvedColor = 0x38bdf8;

        if (explicitCol !== null) resolvedColor = explicitCol;
        else if (ent._inheritedColor !== null && ent._inheritedColor !== undefined) resolvedColor = ent._inheritedColor;
        else if (layerColorMap[lName] !== undefined) resolvedColor = layerColorMap[lName];

        const partKey = ent._blockRefName
          ? `BLK_${ent._blockRefName}_${resolvedColor.toString(16)}`
          : `LYR_${lName}_${resolvedColor.toString(16)}`;
        const partDisplayName = ent._blockRefName || `${lName}_Member`;

        if (!partBuckets[partKey]) {
          partBuckets[partKey] = { name: partDisplayName, layer: lName, color: resolvedColor, faceCoords: [], lineCoords: [] };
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

      const hasAnySolidFaces = Object.values(partBuckets).some((b) => b.faceCoords.length > 0);
      let loadedCount = 0;

      Object.keys(partBuckets).forEach((k) => {
        const item = partBuckets[k];
        if (item.faceCoords.length > 0) {
          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.Float32BufferAttribute(item.faceCoords, 3));
          geom.computeVertexNormals();

          const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
            color: item.color, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
          }));
          mesh.userData = { name: item.name, layerName: item.layer, originalColor: item.color, trueOriginalColor: item.color, _userHidden: false };
          ctx.modelRoot.add(mesh);
          ctx.meshList.push(mesh);
          loadedCount++;
        }

        if (!hasAnySolidFaces && item.lineCoords.length > 0) {
          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.Float32BufferAttribute(item.lineCoords, 3));
          const lineSegments = new THREE.LineSegments(geom, new THREE.LineBasicMaterial({ color: item.color, linewidth: 1 }));
          lineSegments.userData = { name: `${item.name}_Frame`, layerName: item.layer, originalColor: item.color, trueOriginalColor: item.color, _userHidden: false };
          ctx.modelRoot.add(lineSegments);
          ctx.meshList.push(lineSegments);
          loadedCount++;
        }
      });

      if (loadedCount === 0) throw new Error('DXF did not contain 3D Face or Frame geometry.');

      ctx.finalizeLoadedModel(null, false);
      ctx.persistCurrentModelToVts(200);
    } catch (err) {
      alert('Shipbuilding DXF Read Error:\n' + err.message);
    } finally {
      ctx.hideLoader();
    }
  }

  async function loadStepOrIgesBuffer(ctx, buffer, fileName) {
    ctx.showLoader('Initializing STEP/IGES CAD Engine...');
    try {
      const engine = await ensureOCCT();
      ctx.showLoader(`Converting CAD: ${fileName}...`);
      ctx.clearModelScene();
      await nextFrameDelay(30);

      const fileBytes = new Uint8Array(buffer);
      const lowerName = fileName.toLowerCase();
      const isStep = lowerName.endsWith('.step') || lowerName.endsWith('.stp');
      const result = isStep ? engine.ReadStepFile(fileBytes, null) : engine.ReadIgesFile(fileBytes, null);

      if (!result || !result.success || !result.meshes || result.meshes.length === 0) {
        throw new Error('Failed to parse CAD file structure or no geometry found.');
      }

      result.meshes.forEach((m, idx) => {
        if (!m.attributes || !m.attributes.position || !m.attributes.position.array) return;

        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m.attributes.position.array), 3));

        if (m.attributes.normal && m.attributes.normal.array) {
          geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m.attributes.normal.array), 3));
        }
        if (m.index && m.index.array && m.index.array.length > 0) {
          geom.setIndex(new THREE.BufferAttribute(new Uint32Array(m.index.array), 1));
        }
        if (!geom.attributes.normal) geom.computeVertexNormals();

        const col = (m.color && m.color.length >= 3)
          ? new THREE.Color(m.color[0], m.color[1], m.color[2])
          : new THREE.Color(0x38bdf8);

        const hexVal = col.getHex();
        const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
          color: col, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide,
          polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
        }));
        mesh.userData = {
          name: m.name || `CAD_Part_${idx + 1}`,
          layerName: isStep ? 'STEP_Body' : 'IGES_Surface',
          originalColor: hexVal, trueOriginalColor: hexVal, _userHidden: false
        };

        ctx.modelRoot.add(mesh);
        ctx.meshList.push(mesh);
      });

      if (ctx.meshList.length === 0) throw new Error('No renderable solid bodies found in this CAD file.');

      ctx.finalizeLoadedModel(null, false);
      ctx.persistCurrentModelToVts(200);
    } catch (err) {
      alert('CAD Read Error:\n' + err.message);
    } finally {
      ctx.hideLoader();
    }
  }

  function convertRhinoMeshToThree(rMesh) {
    const geom = new THREE.BufferGeometry();
    const vertices = rMesh.vertices();
    const faces = rMesh.faces();
    const positions = [];
    for (let i = 0; i < faces.count; i++) {
      const face = faces.get(i);
      const pA = vertices.get(face[0]), pB = vertices.get(face[1]), pC = vertices.get(face[2]);
      positions.push(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], pC[0], pC[1], pC[2]);
      if (face[2] !== face[3]) {
        const pD = vertices.get(face[3]);
        positions.push(pA[0], pA[1], pA[2], pC[0], pC[1], pC[2], pD[0], pD[1], pD[2]);
      }
    }
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return geom;
  }

  async function loadRhinoBuffer(ctx, buffer, originalFileName) {
    ctx.showLoader('Initializing Rhino .3DM Engine...');
    try {
      const rhino = await ensureRhino();
      ctx.showLoader(`Parsing 3DM: ${originalFileName}...`);
      await nextFrameDelay(30);

      const doc = rhino.File3dm.fromByteArray(new Uint8Array(buffer));
      if (!doc) throw new Error('Unable to parse 3DM format.');

      ctx.clearModelScene();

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

          if (geom instanceof rhino.Mesh) mesh = geom;
          else if (geom instanceof rhino.Brep) {
            mesh = new rhino.Mesh();
            const faces = geom.faces();
            if (faces && faces.count) {
              for (let f = 0; f < faces.count; f++) {
                const faceMesh = faces.get(f).getMesh(rhino.MeshType.Render);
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

            const threeMesh = new THREE.Mesh(threeGeom, new THREE.MeshStandardMaterial({
              color: resolvedColor, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide,
              polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
            }));

            const hexVal = resolvedColor.getHex();
            threeMesh.userData = {
              name: attr ? (attr.name || `Unit_Part_${i + 1}`) : `Unit_Part_${i + 1}`,
              layerName: (attr && attr.layerIndex !== undefined) ? (layerNameMap[attr.layerIndex] || `Layer ${attr.layerIndex}`) : 'Default',
              originalColor: hexVal, trueOriginalColor: hexVal, _userHidden: false
            };

            ctx.modelRoot.add(threeMesh);
            ctx.meshList.push(threeMesh);
          }
        } catch (objErr) {}
      }

      if (ctx.meshList.length === 0) {
        alert('No renderable meshes found in this file.');
        return;
      }

      ctx.finalizeLoadedModel(null, false);

      const cogBanner = document.getElementById('cog-prompt-banner');
      if (cogBanner) cogBanner.style.display = 'block';

      if (originalFileName) ctx.persistCurrentModelToVts(200);
    } catch (err) {
      alert('3DM Read Error:\n' + err.message);
    } finally {
      ctx.hideLoader();
    }
  }

  function computeMeshCentroid(mesh) {
    const pos = mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position;
    if (!pos || pos.count === 0) return null;

    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
    const cb = new THREE.Vector3(), ab = new THREE.Vector3(), centroid = new THREE.Vector3();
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

  async function handleCogExcelUpload(ctx, evt) {
    const file = evt.target.files && evt.target.files[0];
    if (!file) return;

    ctx.showLoader('Loading Excel Engine...');
    try {
      await ensureXlsx();
      ctx.showLoader('Matching 3D parts with CADMATIC COG Report...');

      const buf = await file.arrayBuffer();
      const workbook = XLSX.read(new Uint8Array(buf), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: '' });
      const cogRecords = ctx.getVtsCore().parseCogExcelRows(rows);

      const meshCentroids = ctx.meshList.map((mesh) => {
        mesh.updateMatrixWorld(true);
        return computeMeshCentroid(mesh);
      });

      let avgMeshY = 0, validMeshCount = 0;
      meshCentroids.forEach((c) => { if (c) { avgMeshY += c.y; validMeshCount++; } });
      avgMeshY = validMeshCount ? avgMeshY / validMeshCount : 0;

      let avgExcelB = 0;
      cogRecords.forEach((r) => { avgExcelB += r.cogB; });
      avgExcelB = avgExcelB / cogRecords.length;

      const ySign = (avgMeshY * avgExcelB < 0) ? -1 : 1;
      const pairs = [];

      meshCentroids.forEach((c, mIdx) => {
        if (!c) return;
        const cy = c.y * ySign;
        cogRecords.forEach((rec, rIdx) => {
          const dist = Math.hypot(c.x - rec.cogL, cy - rec.cogB, c.z - rec.cogH);
          if (dist <= 2000.0) pairs.push({ mIdx, rIdx, dist });
        });
      });

      pairs.sort((a, b) => a.dist - b.dist);

      const assignedMeshes = new Set();
      let matchedCount = 0;

      pairs.forEach(({ mIdx, rIdx }) => {
        if (assignedMeshes.has(mIdx) || cogRecords[rIdx].used) return;
        assignedMeshes.add(mIdx);
        cogRecords[rIdx].used = true;

        const mesh = ctx.meshList[mIdx];
        const rec = cogRecords[rIdx];
        mesh.userData.name = rec.partRaw;
        mesh.userData.layerName = rec.panel || 'Default';
        mesh.userData.cogWeight = rec.weight;
        if (rec.thickness) mesh.userData.cogThickness = rec.thickness;
        mesh.userData.cogDesc = rec.desc;
        matchedCount++;
      });

      if (ctx.getIsAutoColorEnabled()) ctx.applyAutoColorState(true, false);
      if (ctx.getXrayStage() > 0) ctx.applyXrayStage(ctx.getXrayStage());

      const fname = ctx.getCurrentLoadedFileName();
      if (fname) {
        const vtsBuf = ctx.encodeModelToBinaryVTS();
        if (vtsBuf) await ctx.saveModelToStorage(fname, vtsBuf);
      }

      const sel = ctx.getSelectedObject();
      if (sel) ctx.handleInspectClick({ object: sel });

      const banner = document.getElementById('cog-prompt-banner');
      if (banner) banner.style.display = 'none';

      alert(`✅ COG Sync Complete!\nExcel Rows: ${cogRecords.length}\nMatched: ${matchedCount} of ${ctx.meshList.length} parts`);
    } catch (err) {
      alert('COG Excel Sync Error:\n' + err.message);
    } finally {
      evt.target.value = '';
      ctx.hideLoader();
    }
  }

  return {
    load3ddBuffer,
    loadDxfBuffer,
    loadStepOrIgesBuffer,
    loadRhinoBuffer,
    handleCogExcelUpload
  };
})();
