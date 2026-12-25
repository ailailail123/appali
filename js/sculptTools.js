/**
 * أدوات النحت الإجرائي وخامات Cel-Shading وتنفيذ أوامر المجسمات.
 */
import * as THREE from '../vendor/three/build/three.module.js';
import { MarchingCubes } from '../vendor/three/examples/jsm/objects/MarchingCubes.js';
import { clamp, sanitizeHex, sanitizeVec3, sanitizeId, degToRad, MATERIAL_PRESETS } from './config.js';

let toonGradient;

function getToonGradient() {
  if (toonGradient) return toonGradient;
  toonGradient = new THREE.DataTexture(
    new Uint8Array([105, 105, 105, 255, 185, 185, 185, 255, 255, 255, 255, 255]),
    3,
    1,
    THREE.RGBAFormat
  );
  toonGradient.minFilter = THREE.NearestFilter;
  toonGradient.magFilter = THREE.NearestFilter;
  toonGradient.generateMipmaps = false;
  toonGradient.needsUpdate = true;
  return toonGradient;
}

export function createMaterial(preset = 'anime_toon', hexColor = '#94a3b8', shadingMode = 'anime') {
  const color = sanitizeHex(hexColor);
  const safePreset = MATERIAL_PRESETS.includes(preset) ? preset : 'anime_toon';
  if (safePreset === 'emissive') {
    return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.25, metalness: 0.05 });
  }
  if (safePreset === 'glass') {
    return new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.2 });
  }
  if (safePreset === 'metal') return new THREE.MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.85 });
  if (shadingMode === 'anime' && ['anime_toon', 'anime_skin', 'anime_hair'].includes(safePreset)) {
    return new THREE.MeshToonMaterial({ color, gradientMap: getToonGradient() });
  }
  const roughness = { anime_skin: 0.72, anime_hair: 0.48, anime_toon: 0.62, matte: 0.9, wood: 0.78, stone: 0.92 };
  return new THREE.MeshStandardMaterial({ color, roughness: roughness[safePreset] ?? 0.68, metalness: 0.06 });
}

function attachOutline(mesh, showOutline = true, thickness = 1.032) {
  if (!mesh?.geometry || !mesh.userData?.allowOutline) return null;
  const outline = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: 0x18131d, side: THREE.BackSide }));
  outline.scale.setScalar(thickness);
  outline.name = `${mesh.name}_outline`;
  outline.userData.isOutline = true;
  outline.userData.ignoreAudit = true;
  outline.visible = showOutline;
  mesh.add(outline);
  return outline;
}

export function buildTaperedCurveGeometry({ points, radiusStart = 0.08, radiusEnd = 0.01, flatRatio = 0.5, segments = 16, radialSegments = 8 }) {
  const vecs = (points || []).map((p) => {
    const v = sanitizeVec3(p, [0, 0, 0], -15, 15);
    return new THREE.Vector3(...v);
  });
  if (vecs.length < 2) vecs.push(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.4, 0));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.45);
  const segs = clamp(Math.round(segments), 4, 48);
  const radial = clamp(Math.round(radialSegments), 5, 20);
  const frames = curve.computeFrenetFrames(segs, false);
  const start = clamp(radiusStart, 0.005, 1.5);
  const end = clamp(radiusEnd, 0.002, 1.5);
  const flat = clamp(flatRatio, 0.15, 1);
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    const r = start + (end - start) * Math.pow(t, 0.85);
    for (let j = 0; j <= radial; j++) {
      const theta = (j / radial) * Math.PI * 2;
      const ca = Math.cos(theta);
      const sa = Math.sin(theta);
      const n = frames.normals[i];
      const b = frames.binormals[i];
      positions.push(p.x + n.x * ca * r + b.x * sa * r * flat,
        p.y + n.y * ca * r + b.y * sa * r * flat,
        p.z + n.z * ca * r + b.z * sa * r * flat);
      uvs.push(j / radial, t);
    }
  }
  const stride = radial + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, d, b, d, c, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildGableRoof(width = 2.4, height = 0.9, depth = 2.2) {
  const hw = clamp(width, 0.2, 16) / 2;
  const h = clamp(height, 0.15, 12);
  const d = clamp(depth, 0.2, 16);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(0, h);
  shape.lineTo(hw, 0);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  geom.translate(0, 0, -d / 2);
  geom.computeVertexNormals();
  return geom;
}

function buildArch(width = 0.9, height = 1.4, thickness = 0.22) {
  const hw = clamp(width, 0.2, 10) / 2;
  const totalH = clamp(height, 0.4, 12);
  const radius = hw;
  const wallH = Math.max(0.1, totalH - radius);
  const frame = Math.min(0.14, hw * 0.35);
  const outer = new THREE.Shape();
  outer.moveTo(-hw - frame, 0);
  outer.lineTo(-hw - frame, wallH);
  outer.absarc(0, wallH, radius + frame, Math.PI, 0, true);
  outer.lineTo(hw + frame, 0);
  outer.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-hw, 0);
  hole.lineTo(-hw, wallH);
  hole.absarc(0, wallH, radius, Math.PI, 0, true);
  hole.lineTo(hw, 0);
  hole.closePath();
  outer.holes.push(hole);
  const depth = clamp(thickness, 0.04, 3);
  const geom = new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  geom.translate(0, 0, -depth / 2);
  geom.computeVertexNormals();
  return geom;
}

function buildRoundedBox(w = 1, h = 1, d = 1, bevel = 0.06) {
  const sw = clamp(w, 0.05, 16);
  const sh = clamp(h, 0.05, 16);
  const sd = clamp(d, 0.05, 16);
  const r = Math.min(clamp(bevel, 0.01, 0.4), sw * 0.25, sh * 0.25);
  const shape = new THREE.Shape();
  const x = -sw / 2 + r;
  const y = -sh / 2 + r;
  const rw = sw - 2 * r;
  const rh = sh - 2 * r;
  shape.moveTo(x, y - r);
  shape.lineTo(x + rw, y - r);
  shape.quadraticCurveTo(x + rw + r, y - r, x + rw + r, y);
  shape.lineTo(x + rw + r, y + rh);
  shape.quadraticCurveTo(x + rw + r, y + rh + r, x + rw, y + rh + r);
  shape.lineTo(x, y + rh + r);
  shape.quadraticCurveTo(x - r, y + rh + r, x - r, y + rh);
  shape.lineTo(x - r, y);
  shape.quadraticCurveTo(x - r, y - r, x, y - r);
  const depth = Math.max(0.02, sd - 2 * r);
  const geom = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: r, bevelSize: 0, bevelSegments: 3 });
  geom.translate(0, 0, -depth / 2);
  geom.computeVertexNormals();
  return geom;
}

function buildMetaball(blobs = [], resolution = 28, isolation = 80, subtract = 12) {
  const material = new THREE.MeshBasicMaterial();
  const mc = new MarchingCubes(clamp(Math.round(resolution), 16, 44), material, false, false, 45000);
  mc.isolation = clamp(isolation, 20, 200);
  mc.reset();
  const inputs = Array.isArray(blobs) && blobs.length ? blobs.slice(0, 24) : [{ pos: [0, 0, 0], radius: 0.45, weight: 1 }];
  for (const blob of inputs) {
    const p = sanitizeVec3(blob.pos, [0, 0, 0], -0.9, 0.9);
    const xyz = p.map((v) => clamp(v * 0.5 + 0.5, 0.08, 0.92));
    const r = clamp((Number(blob.radius) || 0.35) * 0.5, 0.06, 0.38);
    mc.addBall(xyz[0], xyz[1], xyz[2], (mc.isolation + subtract) * r * r * clamp(blob.weight ?? 1, 0.4, 2.2), subtract);
  }
  mc.update();
  let geom = typeof mc.generateBufferGeometry === 'function' ? mc.generateBufferGeometry() : mc.geometry?.clone();
  material.dispose();
  if (mc.geometry) mc.geometry.dispose();
  if (!geom?.getAttribute('position')?.count) {
    geom?.dispose();
    return new THREE.SphereGeometry(0.45, 24, 18);
  }
  geom.computeVertexNormals();
  return geom;
}

function faceTexture({ irisColor = '#4f46e5', hairColor = '#1f2937', expression = 'smile' }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const drawEye = (cx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(cx, 232, 56, 62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, 235, 40, 50, 0, 0, Math.PI * 2);
    ctx.clip();
    const gradient = ctx.createLinearGradient(0, 185, 0, 285);
    gradient.addColorStop(0, '#0f172a');
    gradient.addColorStop(0.32, sanitizeHex(irisColor));
    gradient.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = gradient;
    ctx.fillRect(cx - 45, 180, 90, 110);
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(cx, 237, 17, 23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx - 14, 210, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = sanitizeHex(hairColor, '#18181b');
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 58, 222);
    ctx.quadraticCurveTo(cx, 164, cx + 60, 218);
    ctx.stroke();
  };
  drawEye(160);
  drawEye(352);
  ctx.strokeStyle = '#7c2d3b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (expression === 'calm') {
    ctx.moveTo(230, 388);
    ctx.quadraticCurveTo(256, 398, 282, 388);
  } else {
    ctx.moveTo(218, 382);
    ctx.quadraticCurveTo(256, 418, 294, 382);
  }
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function applyTransform(obj, op) {
  if (Array.isArray(op.pos)) obj.position.fromArray(sanitizeVec3(op.pos, [0, 0, 0], -20, 20));
  if (Array.isArray(op.rot)) obj.rotation.set(...sanitizeVec3(op.rot, [0, 0, 0], -360, 360).map(degToRad));
  if (Array.isArray(op.scale)) obj.scale.fromArray(sanitizeVec3(op.scale, [1, 1, 1], 0.02, 20));
}

export function disposeObject(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    child.geometry?.dispose();
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (mat.map && !mat.userData?.shared) mat.map.dispose();
        mat.dispose();
      }
    }
  });
}

export function clearGroup(group) {
  while (group.children.length) {
    const child = group.children[0];
    group.remove(child);
    disposeObject(child);
  }
}

export function executeSculptOperations(rootGroup, operations = [], options = {}) {
  const { shadingMode = 'anime', showOutlines = true } = options;
  const applied = [];
  const errors = [];
  const removeById = (id) => {
    const item = rootGroup.getObjectByName(id);
    if (item && item.parent === rootGroup) {
      rootGroup.remove(item);
      disposeObject(item);
      return true;
    }
    return false;
  };

  for (const raw of (Array.isArray(operations) ? operations.slice(0, 120) : [])) {
    try {
      if (!raw || typeof raw !== 'object') continue;
      const requestedType = String(raw.op || '').trim();
      const type = requestedType === 'add_part' ? 'add_primitive' : requestedType;
      if (type === 'clear_scene') {
        clearGroup(rootGroup);
        applied.push({ op: type, id: 'scene' });
        continue;
      }
      if (type === 'delete_part') {
        const id = sanitizeId(raw.id);
        if (removeById(id)) applied.push({ op: type, id });
        continue;
      }
      if (type === 'update_part') {
        const id = sanitizeId(raw.id);
        const obj = rootGroup.getObjectByName(id);
        if (!obj) {
          errors.push(`لم يُعثر على الجزء "${id}" للتعديل.`);
          continue;
        }
        applyTransform(obj, raw);
        if ((raw.color || raw.material) && obj.isMesh && !obj.userData.isDecal) {
          const color = raw.color ? sanitizeHex(raw.color) : obj.userData.color;
          const preset = raw.material || obj.userData.materialPreset || 'anime_toon';
          obj.userData.color = color;
          obj.userData.materialPreset = preset;
          obj.material.dispose();
          obj.material = createMaterial(preset, color, shadingMode);
        }
        applied.push({ op: type, id });
        continue;
      }
      if (type === 'mirror_part') {
        const sourceId = sanitizeId(raw.sourceId);
        const targetId = sanitizeId(raw.targetId || sourceId.replace(/_L$/, '_R'));
        const source = rootGroup.getObjectByName(sourceId);
        if (!source) {
          errors.push(`تعذر عكس "${sourceId}" لأنه غير موجود.`);
          continue;
        }
        removeById(targetId);
        const clone = source.clone(true);
        clone.name = targetId;
        clone.position.x = -source.position.x;
        clone.scale.x *= -1;
        clone.rotation.set(source.rotation.x, -source.rotation.y, -source.rotation.z);
        clone.userData = { ...source.userData, mirroredFrom: sourceId };
        if (source.isMesh && source.material) clone.material = source.material.clone();
        rootGroup.add(clone);
        applied.push({ op: type, id: targetId });
        continue;
      }

      const id = sanitizeId(raw.id, 'part');
      removeById(id);
      let geometry;
      let shape = raw.shape || '';
      const p = raw.params || {};
      if (type === 'add_primitive') {
        switch (String(shape).toLowerCase()) {
          case 'sphere':
          case 'ellipsoid':
            geometry = new THREE.SphereGeometry(clamp(p.radius ?? 0.5, 0.05, 8), 24, 18);
            break;
          case 'cylinder':
            geometry = new THREE.CylinderGeometry(clamp(p.radiusTop ?? p.radius ?? 0.4, 0.01, 8), clamp(p.radiusBottom ?? p.radius ?? 0.4, 0.01, 8), clamp(p.height ?? 1, 0.05, 16), 20);
            break;
          case 'cone':
            geometry = new THREE.ConeGeometry(clamp(p.radius ?? 0.5, 0.02, 8), clamp(p.height ?? 1, 0.05, 16), 20);
            break;
          case 'pyramid':
            geometry = new THREE.ConeGeometry(clamp(p.radius ?? 0.7, 0.05, 10), clamp(p.height ?? 1, 0.05, 14), 4);
            geometry.rotateY(Math.PI / 4);
            break;
          case 'torus':
            geometry = new THREE.TorusGeometry(clamp(p.radius ?? 0.4, 0.04, 8), clamp(p.tube ?? 0.1, 0.01, 3), 12, 28);
            break;
          case 'capsule':
            geometry = new THREE.CapsuleGeometry(clamp(p.radius ?? 0.25, 0.03, 5), clamp(p.height ?? 0.6, 0.05, 12), 10, 18);
            break;
          case 'rounded_box':
            geometry = buildRoundedBox(p.width ?? 1, p.height ?? 1, p.depth ?? 1, p.bevel ?? 0.06);
            break;
          case 'gable_roof':
            geometry = buildGableRoof(p.roofWidth ?? p.width ?? 2.4, p.roofHeight ?? p.height ?? 0.9, p.roofDepth ?? p.depth ?? 2.2);
            break;
          case 'arch':
            geometry = buildArch(p.archWidth ?? p.width ?? 0.9, p.archHeight ?? p.height ?? 1.4, p.thickness ?? p.depth ?? 0.22);
            break;
          case 'box':
          default:
            geometry = new THREE.BoxGeometry(clamp(p.width ?? 1, 0.02, 16), clamp(p.height ?? 1, 0.02, 16), clamp(p.depth ?? 1, 0.02, 16));
        }
      } else if (type === 'add_curve_tube') {
        geometry = buildTaperedCurveGeometry(raw);
      } else if (type === 'add_lathe') {
        const profile = (Array.isArray(raw.profile) ? raw.profile : [[0.01, 0], [0.4, 0.5], [0.01, 1]])
          .slice(0, 32).map((pt) => new THREE.Vector2(clamp(pt[0], 0.004, 10), clamp(pt[1], -10, 12)));
        geometry = new THREE.LatheGeometry(profile, clamp(Math.round(raw.segments || 22), 8, 40));
      } else if (type === 'add_extrude') {
        const points = Array.isArray(raw.outline) && raw.outline.length >= 3 ? raw.outline.slice(0, 36) : [[-0.2, 0], [0.2, 0], [0, 0.8]];
        const outline = new THREE.Shape();
        outline.moveTo(clamp(points[0][0], -10, 10), clamp(points[0][1], -10, 10));
        for (const point of points.slice(1)) outline.lineTo(clamp(point[0], -10, 10), clamp(point[1], -10, 10));
        outline.closePath();
        const depth = clamp(raw.depth ?? 0.08, 0.01, 4);
        const bevel = clamp(raw.bevel ?? 0.015, 0, 0.15);
        geometry = new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
        geometry.translate(0, 0, -depth / 2);
      } else if (type === 'add_metaball_sculpt') {
        geometry = buildMetaball(raw.blobs, raw.resolution ?? 28, raw.isolation ?? 80, raw.subtract ?? 12);
      } else if (type === 'add_anime_face_decal') {
        const radius = clamp(raw.radius ?? 0.305, 0.08, 2);
        geometry = new THREE.SphereGeometry(radius, 24, 24, Math.PI / 2 - clamp(raw.spanH ?? 1.25, 0.5, 2) / 2, clamp(raw.spanH ?? 1.25, 0.5, 2), Math.PI / 2 - clamp(raw.spanV ?? 1.05, 0.5, 1.8) / 2, clamp(raw.spanV ?? 1.05, 0.5, 1.8));
      } else {
        errors.push(`عملية غير معروفة: ${type}`);
        continue;
      }

      const color = sanitizeHex(raw.color, '#94a3b8');
      const preset = raw.material || (type === 'add_anime_face_decal' ? 'decal' : 'anime_toon');
      const isDecal = type === 'add_anime_face_decal';
      const material = isDecal
        ? new THREE.MeshBasicMaterial({ map: faceTexture(raw), transparent: true, depthWrite: false })
        : createMaterial(preset, color, shadingMode);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = id;
      mesh.castShadow = !isDecal && preset !== 'glass';
      mesh.receiveShadow = true;
      mesh.renderOrder = isDecal ? 2 : 0;
      mesh.userData = {
        sculptOp: type,
        shape,
        color,
        materialPreset: preset,
        isDecal,
        allowOutline: !isDecal && ['anime_toon', 'anime_skin', 'anime_hair'].includes(preset)
      };
      applyTransform(mesh, raw);
      if (!isDecal) attachOutline(mesh, showOutlines && shadingMode === 'anime', type === 'add_curve_tube' ? 1.045 : 1.03);
      rootGroup.add(mesh);
      applied.push({ op: type, id });
    } catch (err) {
      errors.push(`خطأ في عملية (${raw?.id || raw?.op}): ${err.message}`);
    }
  }
  return { applied, errors };
}

export async function executeSculptOperationsStepByStep(rootGroup, operations = [], options = {}) {
  const { onStep, stepDelayMs = 110, signal, ...executionOptions } = options;
  const list = Array.isArray(operations) ? operations.slice(0, 120) : [];
  const result = { applied: [], errors: [] };
  for (let index = 0; index < list.length; index++) {
    if (signal?.aborted) throw new DOMException('تم إيقاف بناء المجسم.', 'AbortError');
    const operation = list[index];
    const stepResult = executeSculptOperations(rootGroup, [operation], executionOptions);
    result.applied.push(...stepResult.applied);
    result.errors.push(...stepResult.errors);
    if (onStep) {
      await onStep({
        index: index + 1,
        total: list.length,
        operation,
        applied: stepResult.applied,
        errors: stepResult.errors
      });
    }
    if (index < list.length - 1 && stepDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, stepDelayMs));
    }
  }
  return result;
}

export function updateSceneShading(rootGroup, shadingMode = 'anime', showOutlines = true) {
  if (!rootGroup) return;
  rootGroup.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.userData?.isOutline) {
      obj.visible = showOutlines && shadingMode === 'anime';
      return;
    }
    if (obj.userData?.isDecal || obj.userData?.ignoreShading) return;
    const { materialPreset, color, originalMaterial } = obj.userData || {};
    if (materialPreset && color) {
      obj.material.dispose();
      obj.material = createMaterial(materialPreset, color, shadingMode);
    } else if (shadingMode === 'anime' && obj.material?.color && !obj.material.isMeshToonMaterial) {
      const old = obj.material;
      const toon = new THREE.MeshToonMaterial({
        color: old.color.clone(),
        map: old.map || null,
        transparent: old.transparent,
        opacity: old.opacity,
        gradientMap: getToonGradient()
      });
      if (old.map) toon.userData.shared = true;
      obj.userData.originalMaterial = originalMaterial || old;
      obj.material = toon;
    } else if (shadingMode === 'standard' && originalMaterial) {
      const toon = obj.material;
      obj.material = originalMaterial;
      delete obj.userData.originalMaterial;
      if (toon !== obj.material) toon.dispose();
    }
  });
}
