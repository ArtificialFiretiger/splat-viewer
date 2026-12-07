import * as THREE from 'three';
import type { SplatCloudData, SplatTransform } from '../types/splat';

const SH_C0 = 0.28209479177387814;
const MAX_IMPORT_SPLATS = 550_000;

function sigmoid(x: number): number {
  if (!Number.isFinite(x)) return 0.5;
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

function safeFinite(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Computes robust percentile-based bounds (3rd to 97th percentile) so distant
 * sky/floater Gaussians in real 3DGS captures never distort framing or scale.
 */
export function computeSplatBounds(positions: Float32Array, count: number): SplatCloudData['bounds'] {
  if (count === 0) {
    return {
      min: [-1, 0, -1],
      max: [1, 2, 1],
      center: [0, 1, 0],
      radius: 1.5,
    };
  }

  // Sample up to 16,384 points for fast O(N log N) quantile estimation
  const sampleCount = Math.min(count, 16384);
  const step = count / sampleCount;
  const xs = new Float32Array(sampleCount);
  const ys = new Float32Array(sampleCount);
  const zs = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    const idx = Math.min(count - 1, Math.floor(i * step)) * 3;
    xs[i] = positions[idx];
    ys[i] = positions[idx + 1];
    zs[i] = positions[idx + 2];
  }

  xs.sort();
  ys.sort();
  zs.sort();

  const loIdx = Math.floor(sampleCount * 0.01);
  const hiIdx = Math.min(sampleCount - 1, Math.floor(sampleCount * 0.99));

  const minX = xs[loIdx];
  const maxX = xs[hiIdx];
  const minY = ys[loIdx];
  const maxY = ys[hiIdx];
  const minZ = zs[loIdx];
  const maxZ = zs[hiIdx];

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const dx = Math.max(0.1, maxX - minX);
  const dy = Math.max(0.1, maxY - minY);
  const dz = Math.max(0.1, maxZ - minZ);
  const radius = Math.max(0.6, Math.sqrt(dx * dx + dy * dy + dz * dz) * 0.5);

  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [cx, cy, cz],
    radius,
  };
}

/**
 * Normalizes any loaded splat cloud using robust quantile bounds so the main subject
 * sits grounded at y >= 0, centered on X/Z, and scaled comfortably to fit the studio stage.
 */
export function normalizeSplatCloud(cloud: SplatCloudData, targetExtent = 3.2): SplatCloudData {
  const { count, positions, scales, rotations, colors } = cloud;
  if (count === 0) return cloud;

  const coreBounds = computeSplatBounds(positions, count);
  const spanX = coreBounds.max[0] - coreBounds.min[0];
  const spanY = coreBounds.max[1] - coreBounds.min[1];
  const spanZ = coreBounds.max[2] - coreBounds.min[2];
  const maxSpan = Math.max(0.001, spanX, spanY, spanZ);
  const scaleFactor = targetExtent / maxSpan;

  const cx = coreBounds.center[0];
  const cyMin = coreBounds.min[1];
  const cz = coreBounds.center[2];

  const normPositions = new Float32Array(count * 3);
  const normScales = new Float32Array(count * 3);

  // Clamp giant sky/background splats so they don't swallow the scene after scaling
  const maxSplatScale = targetExtent * 0.22;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    normPositions[i3] = (positions[i3] - cx) * scaleFactor;
    normPositions[i3 + 1] = (positions[i3 + 1] - cyMin) * scaleFactor;
    normPositions[i3 + 2] = (positions[i3 + 2] - cz) * scaleFactor;

    normScales[i3] = Math.min(maxSplatScale, Math.max(0.0015, scales[i3] * scaleFactor));
    normScales[i3 + 1] = Math.min(maxSplatScale, Math.max(0.0015, scales[i3 + 1] * scaleFactor));
    normScales[i3 + 2] = Math.min(maxSplatScale, Math.max(0.0015, scales[i3 + 2] * scaleFactor));
  }

  return {
    ...cloud,
    positions: normPositions,
    scales: normScales,
    rotations: new Float32Array(rotations),
    colors: new Float32Array(colors),
    bounds: computeSplatBounds(normPositions, count),
  };
}

const _boundsEuler = new THREE.Euler();
const _boundsQuat = new THREE.Quaternion();
const _boundsCorner = new THREE.Vector3();

/**
 * Computes transformed world-space bounds when the user moves, rotates, or scales a splat around its center.
 */
export function transformSplatBounds(
  base: SplatCloudData['bounds'],
  transform: SplatTransform
): SplatCloudData['bounds'] {
  const [tx, ty, tz] = transform.position;
  const [rx, ry, rz] = transform.rotationDeg;
  const scale = transform.scale;

  if (
    tx === 0 &&
    ty === 0 &&
    tz === 0 &&
    rx === 0 &&
    ry === 0 &&
    rz === 0 &&
    scale === 1
  ) {
    return base;
  }

  _boundsEuler.set(
    THREE.MathUtils.degToRad(rx),
    THREE.MathUtils.degToRad(ry),
    THREE.MathUtils.degToRad(rz),
    'YXZ'
  );
  _boundsQuat.setFromEuler(_boundsEuler);

  const [cx, cy, cz] = base.center;
  const targetCx = cx + tx;
  const targetCy = cy + ty;
  const targetCz = cz + tz;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        _boundsCorner
          .set(
            (ix === 0 ? base.min[0] : base.max[0]) - cx,
            (iy === 0 ? base.min[1] : base.max[1]) - cy,
            (iz === 0 ? base.min[2] : base.max[2]) - cz
          )
          .multiplyScalar(scale)
          .applyQuaternion(_boundsQuat);
        const wx = _boundsCorner.x + targetCx;
        const wy = _boundsCorner.y + targetCy;
        const wz = _boundsCorner.z + targetCz;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
        if (wz > maxZ) maxZ = wz;
      }
    }
  }

  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [targetCx, targetCy, targetCz],
    radius: Math.max(0.6, base.radius * scale),
  };
}

const _rotQuat = new THREE.Quaternion();
const _srcQuat = new THREE.Quaternion();
const _vec3 = new THREE.Vector3();

/**
 * Reorients a splat cloud cleanly (useful when external tools export Y-up vs Y-down vs Z-up).
 */
export function rotateSplatCloud(
  cloud: SplatCloudData,
  axis: 'x90' | 'y90' | 'z90' | 'flip180'
): SplatCloudData {
  const { count, positions, scales, rotations, colors } = cloud;
  const nextPositions = new Float32Array(count * 3);
  const nextRotations = new Float32Array(count * 4);

  if (axis === 'x90') _rotQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5);
  else if (axis === 'y90') _rotQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.5);
  else if (axis === 'z90') _rotQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5);
  else _rotQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);

  const [cx, cy, cz] = cloud.bounds.center;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const i4 = i * 4;

    _vec3.set(positions[i3] - cx, positions[i3 + 1] - cy, positions[i3 + 2] - cz);
    _vec3.applyQuaternion(_rotQuat);
    nextPositions[i3] = _vec3.x + cx;
    nextPositions[i3 + 1] = _vec3.y + cy;
    nextPositions[i3 + 2] = _vec3.z + cz;

    _srcQuat.set(rotations[i4], rotations[i4 + 1], rotations[i4 + 2], rotations[i4 + 3]);
    _srcQuat.premultiply(_rotQuat).normalize();
    nextRotations[i4] = _srcQuat.x;
    nextRotations[i4 + 1] = _srcQuat.y;
    nextRotations[i4 + 2] = _srcQuat.z;
    nextRotations[i4 + 3] = _srcQuat.w;
  }

  // Re-ground Y min to 0 after rotation
  const rotatedBounds = computeSplatBounds(nextPositions, count);
  const shiftY = -rotatedBounds.min[1];
  const shiftX = -rotatedBounds.center[0];
  const shiftZ = -rotatedBounds.center[2];
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    nextPositions[i3] += shiftX;
    nextPositions[i3 + 1] += shiftY;
    nextPositions[i3 + 2] += shiftZ;
  }

  return {
    ...cloud,
    positions: nextPositions,
    scales: new Float32Array(scales),
    rotations: nextRotations,
    colors: new Float32Array(colors),
    bounds: computeSplatBounds(nextPositions, count),
  };
}

/**
 * Merges a newly added splat cloud alongside an existing splat cloud on the stage.
 */
export function mergeSplatClouds(
  existing: SplatCloudData,
  addition: SplatCloudData,
  offset: [number, number, number]
): SplatCloudData {
  const totalCount = existing.count + addition.count;
  const positions = new Float32Array(totalCount * 3);
  const scales = new Float32Array(totalCount * 3);
  const rotations = new Float32Array(totalCount * 4);
  const colors = new Float32Array(totalCount * 4);

  positions.set(existing.positions, 0);
  scales.set(existing.scales, 0);
  rotations.set(existing.rotations, 0);
  colors.set(existing.colors, 0);

  const posOffset = existing.count * 3;
  const rotOffset = existing.count * 4;

  for (let i = 0; i < addition.count; i++) {
    const i3 = i * 3;
    positions[posOffset + i3] = addition.positions[i3] + offset[0];
    positions[posOffset + i3 + 1] = addition.positions[i3 + 1] + offset[1];
    positions[posOffset + i3 + 2] = addition.positions[i3 + 2] + offset[2];
  }

  scales.set(addition.scales, posOffset);
  rotations.set(addition.rotations, rotOffset);
  colors.set(addition.colors, rotOffset);

  return {
    id: `${existing.id}+${addition.id}`,
    name: `${existing.name} + ${addition.name}`,
    sourceLabel: 'Composed Splat Scene',
    count: totalCount,
    positions,
    scales,
    rotations,
    colors,
    bounds: computeSplatBounds(positions, totalCount),
  };
}

/**
 * Parses standard .splat (32 bytes per Gaussian: 3x float32 pos, 3x float32 scale, 4x uint8 rgba, 4x uint8 quat)
 */
export function parseDotSplat(buffer: ArrayBuffer, fileName: string): SplatCloudData {
  const rowLength = 32;
  const totalRecords = Math.floor(buffer.byteLength / rowLength);
  if (totalRecords <= 0) {
    throw new Error('Invalid .splat file: file contains no Gaussian splat records.');
  }

  const targetCount = Math.min(totalRecords, MAX_IMPORT_SPLATS);
  const step = totalRecords / targetCount;

  const view = new DataView(buffer);
  const u8 = new Uint8Array(buffer);

  const positions = new Float32Array(targetCount * 3);
  const scales = new Float32Array(targetCount * 3);
  const rotations = new Float32Array(targetCount * 4);
  const colors = new Float32Array(targetCount * 4);

  let written = 0;
  for (let i = 0; i < targetCount; i++) {
    const srcIdx = Math.min(totalRecords - 1, Math.floor(i * step));
    const bBase = srcIdx * rowLength;

    const x = view.getFloat32(bBase, true);
    const y = view.getFloat32(bBase + 4, true);
    const z = view.getFloat32(bBase + 8, true);
    const sx = view.getFloat32(bBase + 12, true);
    const sy = view.getFloat32(bBase + 16, true);
    const sz = view.getFloat32(bBase + 20, true);

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;

    const alpha = u8[bBase + 27] / 255;
    if (alpha < 0.015 && totalRecords > MAX_IMPORT_SPLATS) continue;

    const i3 = written * 3;
    const i4 = written * 4;

    // 3DGS .splat standard uses OpenCV Y-down, +Z forward; flip Y & Z to Three.js Y-up
    positions[i3] = x;
    positions[i3 + 1] = -y;
    positions[i3 + 2] = -z;

    const scaleBoost = totalRecords > MAX_IMPORT_SPLATS
      ? Math.min(1.35, Math.sqrt(totalRecords / MAX_IMPORT_SPLATS))
      : 1;
    scales[i3] = Math.max(0.0005, safeFinite(sx, 0.01)) * scaleBoost;
    scales[i3 + 1] = Math.max(0.0005, safeFinite(sy, 0.01)) * scaleBoost;
    scales[i3 + 2] = Math.max(0.0005, safeFinite(sz, 0.01)) * scaleBoost;

    colors[i4] = u8[bBase + 24] / 255;
    colors[i4 + 1] = u8[bBase + 25] / 255;
    colors[i4 + 2] = u8[bBase + 26] / 255;
    colors[i4 + 3] = Math.max(0.02, alpha);

    // Rotations stored as uint8 mapped from [-1, 1] -> [0, 255] in w, x, y, z
    const rw = (u8[bBase + 28] - 128) / 128;
    const rx = (u8[bBase + 29] - 128) / 128;
    const ry = (u8[bBase + 30] - 128) / 128;
    const rz = (u8[bBase + 31] - 128) / 128;
    const len = Math.hypot(rx, ry, rz, rw) || 1;

    rotations[i4] = rx / len;
    rotations[i4 + 1] = -ry / len;
    rotations[i4 + 2] = -rz / len;
    rotations[i4 + 3] = rw / len;

    written++;
  }

  if (written === 0) {
    throw new Error('Could not read valid splats from this .splat file.');
  }

  const cleanName = fileName.replace(/\.(splat|ply)$/i, '');
  return normalizeSplatCloud({
    id: `import-${Date.now()}`,
    name: cleanName,
    sourceLabel: `.splat (${written.toLocaleString()} splats)`,
    count: written,
    positions: positions.subarray(0, written * 3),
    scales: scales.subarray(0, written * 3),
    rotations: rotations.subarray(0, written * 4),
    colors: colors.subarray(0, written * 4),
    bounds: computeSplatBounds(positions, written),
  });
}

interface PlyProperty {
  name: string;
  type: string;
  byteSize: number;
  offset: number;
  isList?: boolean;
  countType?: string;
}

interface PlyElement {
  name: string;
  count: number;
  properties: PlyProperty[];
  rowStride: number;
  hasList: boolean;
}

const PLY_TYPE_SIZES: Record<string, number> = {
  char: 1,
  int8: 1,
  uchar: 1,
  uint8: 1,
  short: 2,
  int16: 2,
  ushort: 2,
  uint16: 2,
  int: 4,
  int32: 4,
  uint: 4,
  uint32: 4,
  float: 4,
  float32: 4,
  double: 8,
  float64: 8,
};

function readPlyValue(view: DataView, byteOffset: number, type: string, littleEndian: boolean): number {
  switch (type) {
    case 'char':
    case 'int8':
      return view.getInt8(byteOffset);
    case 'uchar':
    case 'uint8':
      return view.getUint8(byteOffset);
    case 'short':
    case 'int16':
      return view.getInt16(byteOffset, littleEndian);
    case 'ushort':
    case 'uint16':
      return view.getUint16(byteOffset, littleEndian);
    case 'int':
    case 'int32':
      return view.getInt32(byteOffset, littleEndian);
    case 'uint':
    case 'uint32':
      return view.getUint32(byteOffset, littleEndian);
    case 'double':
    case 'float64':
      return view.getFloat64(byteOffset, littleEndian);
    case 'float':
    case 'float32':
    default:
      return view.getFloat32(byteOffset, littleEndian);
  }
}

/**
 * Byte-exact search for a standalone `end_header\n` or `end_header\r\n` line inside raw PLY bytes.
 */
function findPlyHeaderEnd(bytes: Uint8Array): { headerText: string; dataOffset: number } {
  const limit = Math.min(bytes.length, 65536);
  const needle = [101, 110, 100, 95, 104, 101, 97, 100, 101, 114]; // "end_header"
  for (let i = 0; i <= limit - needle.length; i++) {
    if (i > 0 && bytes[i - 1] !== 10 && bytes[i - 1] !== 13) continue;
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (bytes[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    let end = i + needle.length;
    while (end < limit && (bytes[end] === 32 || bytes[end] === 9)) end++;
    if (end < limit && bytes[end] !== 13 && bytes[end] !== 10) continue;
    if (bytes[end] === 13) end++;
    if (bytes[end] === 10) end++;
    const headerText = new TextDecoder('latin1').decode(bytes.subarray(0, i));
    return { headerText, dataOffset: end };
  }
  throw new Error('Invalid .ply file: missing end_header marker.');
}

function computeBinaryElementOffset(
  buffer: ArrayBuffer,
  dataOffset: number,
  elements: PlyElement[],
  targetName: string,
  littleEndian: boolean
): number {
  let offset = dataOffset;
  const view = new DataView(buffer);
  for (const elem of elements) {
    if (elem.name === targetName) return offset;
    if (!elem.hasList) {
      offset += elem.count * elem.rowStride;
      continue;
    }
    for (let r = 0; r < elem.count; r++) {
      for (const prop of elem.properties) {
        if (prop.isList) {
          const countSize = PLY_TYPE_SIZES[prop.countType ?? 'uchar'] ?? 1;
          const listCount = readPlyValue(view, offset, prop.countType ?? 'uchar', littleEndian);
          offset += countSize + Math.max(0, listCount) * prop.byteSize;
        } else {
          offset += prop.byteSize;
        }
      }
    }
  }
  return offset;
}

/**
 * Decodes PlayCanvas / SuperSplat compressed .ply (`element chunk` + `element vertex` packed_*).
 */
function parseCompressedPly(
  buffer: ArrayBuffer,
  dataOffset: number,
  littleEndian: boolean,
  elements: PlyElement[],
  chunkElem: PlyElement,
  vertexElem: PlyElement,
  fileName: string
): SplatCloudData {
  const chunkCount = chunkElem.count;
  const vertexCount = vertexElem.count;
  const chunkOffset = computeBinaryElementOffset(buffer, dataOffset, elements, 'chunk', littleEndian);
  const vertexOffset = computeBinaryElementOffset(buffer, dataOffset, elements, 'vertex', littleEndian);
  const chunkView = new DataView(buffer, chunkOffset);
  const vertView = new DataView(buffer, vertexOffset);

  const chunkMap = new Map<string, PlyProperty>();
  chunkElem.properties.forEach((p) => chunkMap.set(p.name, p));

  const vertMap = new Map<string, PlyProperty>();
  vertexElem.properties.forEach((p) => vertMap.set(p.name, p));

  const pPos = vertMap.get('packed_position')!;
  const pRot = vertMap.get('packed_rotation')!;
  const pScl = vertMap.get('packed_scale')!;
  const pCol = vertMap.get('packed_color')!;

  const targetCount = Math.min(vertexCount, MAX_IMPORT_SPLATS);
  const step = vertexCount / targetCount;

  const positions = new Float32Array(targetCount * 3);
  const scales = new Float32Array(targetCount * 3);
  const rotations = new Float32Array(targetCount * 4);
  const colors = new Float32Array(targetCount * 4);

  const unpack111011 = (v: number): [number, number, number] => [
    ((v >>> 21) & 0x7ff) / 2047,
    ((v >>> 11) & 0x3ff) / 1023,
    (v & 0x7ff) / 2047,
  ];

  const getChunkVal = (chunkIdx: number, name: string, fallback: number): number => {
    const prop = chunkMap.get(name);
    if (!prop) return fallback;
    return readPlyValue(chunkView, chunkIdx * chunkElem.rowStride + prop.offset, prop.type, littleEndian);
  };

  let written = 0;
  const normScale = 1 / Math.SQRT2;
  const scaleBoost = vertexCount > MAX_IMPORT_SPLATS
    ? Math.min(1.35, Math.sqrt(vertexCount / MAX_IMPORT_SPLATS))
    : 1;

  for (let i = 0; i < targetCount; i++) {
    const srcIdx = Math.min(vertexCount - 1, Math.floor(i * step));
    const vBase = srcIdx * vertexElem.rowStride;
    if (vBase + vertexElem.rowStride > vertView.byteLength) break;

    const chunkIdx = Math.min(chunkCount - 1, Math.floor(srcIdx / 256));

    const packedPos = vertView.getUint32(vBase + pPos.offset, littleEndian);
    const packedRot = vertView.getUint32(vBase + pRot.offset, littleEndian);
    const packedScl = vertView.getUint32(vBase + pScl.offset, littleEndian);
    const packedCol = vertView.getUint32(vBase + pCol.offset, littleEndian);

    const [px, py, pz] = unpack111011(packedPos);
    const minX = getChunkVal(chunkIdx, 'min_x', 0);
    const maxX = getChunkVal(chunkIdx, 'max_x', 1);
    const minY = getChunkVal(chunkIdx, 'min_y', 0);
    const maxY = getChunkVal(chunkIdx, 'max_y', 1);
    const minZ = getChunkVal(chunkIdx, 'min_z', 0);
    const maxZ = getChunkVal(chunkIdx, 'max_z', 1);

    const x = minX + px * (maxX - minX);
    const y = minY + py * (maxY - minY);
    const z = minZ + pz * (maxZ - minZ);

    const [sxN, syN, szN] = unpack111011(packedScl);
    const sx = Math.exp(getChunkVal(chunkIdx, 'min_scale_x', -4) + sxN * (getChunkVal(chunkIdx, 'max_scale_x', -1) - getChunkVal(chunkIdx, 'min_scale_x', -4)));
    const sy = Math.exp(getChunkVal(chunkIdx, 'min_scale_y', -4) + syN * (getChunkVal(chunkIdx, 'max_scale_y', -1) - getChunkVal(chunkIdx, 'min_scale_y', -4)));
    const sz = Math.exp(getChunkVal(chunkIdx, 'min_scale_z', -4) + szN * (getChunkVal(chunkIdx, 'max_scale_z', -1) - getChunkVal(chunkIdx, 'min_scale_z', -4)));

    const rN = ((packedCol >>> 24) & 0xff) / 255;
    const gN = ((packedCol >>> 16) & 0xff) / 255;
    const bN = ((packedCol >>> 8) & 0xff) / 255;
    const aN = (packedCol & 0xff) / 255;

    const minR = getChunkVal(chunkIdx, 'min_r', 0);
    const maxR = getChunkVal(chunkIdx, 'max_r', 1);
    const minG = getChunkVal(chunkIdx, 'min_g', 0);
    const maxG = getChunkVal(chunkIdx, 'max_g', 1);
    const minB = getChunkVal(chunkIdx, 'min_b', 0);
    const maxB = getChunkVal(chunkIdx, 'max_b', 1);

    // Smallest-three quaternion unpacking (2-bit largest component + 3x 10-bit signed)
    const which = packedRot >>> 30;
    const q0 = (((packedRot >>> 20) & 0x3ff) / 1023 - 0.5) * 2 * normScale;
    const q1 = (((packedRot >>> 10) & 0x3ff) / 1023 - 0.5) * 2 * normScale;
    const q2 = ((packedRot & 0x3ff) / 1023 - 0.5) * 2 * normScale;
    const m = Math.sqrt(Math.max(0, 1 - (q0 * q0 + q1 * q1 + q2 * q2)));

    let rw = 1, rx = 0, ry = 0, rz = 0;
    if (which === 0) { rw = m; rx = q0; ry = q1; rz = q2; }
    else if (which === 1) { rw = q0; rx = m; ry = q1; rz = q2; }
    else if (which === 2) { rw = q0; rx = q1; ry = m; rz = q2; }
    else { rw = q0; rx = q1; ry = q2; rz = m; }

    const i3 = written * 3;
    const i4 = written * 4;

    positions[i3] = x;
    positions[i3 + 1] = -y;
    positions[i3 + 2] = -z;

    scales[i3] = Math.max(0.0005, sx) * scaleBoost;
    scales[i3 + 1] = Math.max(0.0005, sy) * scaleBoost;
    scales[i3 + 2] = Math.max(0.0005, sz) * scaleBoost;

    colors[i4] = Math.min(1, Math.max(0, minR + rN * (maxR - minR)));
    colors[i4 + 1] = Math.min(1, Math.max(0, minG + gN * (maxG - minG)));
    colors[i4 + 2] = Math.min(1, Math.max(0, minB + bN * (maxB - minB)));
    colors[i4 + 3] = Math.max(0.02, aN);

    const len = Math.hypot(rx, ry, rz, rw) || 1;
    rotations[i4] = rx / len;
    rotations[i4 + 1] = -ry / len;
    rotations[i4 + 2] = -rz / len;
    rotations[i4 + 3] = rw / len;

    written++;
  }

  const cleanName = fileName.replace(/\.(splat|ply)$/i, '');
  return normalizeSplatCloud({
    id: `import-${Date.now()}`,
    name: cleanName,
    sourceLabel: `Compressed .ply (${written.toLocaleString()} splats)`,
    count: written,
    positions: positions.subarray(0, written * 3),
    scales: scales.subarray(0, written * 3),
    rotations: rotations.subarray(0, written * 4),
    colors: colors.subarray(0, written * 4),
    bounds: computeSplatBounds(positions, written),
  });
}

/**
 * Parses binary or ASCII .ply files (supports standard 3DGS PLY, SuperSplat compressed PLY, and RGB point clouds).
 */
export function parsePlySplat(buffer: ArrayBuffer, fileName: string): SplatCloudData {
  const rawBytes = new Uint8Array(buffer);
  const { headerText, dataOffset } = findPlyHeaderEnd(rawBytes);
  const headerLines = headerText.split(/\r?\n/);

  let format: 'ascii' | 'binary_little_endian' | 'binary_big_endian' = 'binary_little_endian';
  const elements: PlyElement[] = [];
  let currentElem: PlyElement | null = null;

  for (const rawLine of headerLines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('comment')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'format') {
      if (parts[1] === 'ascii') format = 'ascii';
      else if (parts[1] === 'binary_big_endian') format = 'binary_big_endian';
      else format = 'binary_little_endian';
    } else if (parts[0] === 'element') {
      currentElem = {
        name: parts[1],
        count: parseInt(parts[2], 10) || 0,
        properties: [],
        rowStride: 0,
        hasList: false,
      };
      elements.push(currentElem);
    } else if (parts[0] === 'property' && currentElem) {
      if (parts[1] === 'list') {
        currentElem.hasList = true;
        currentElem.properties.push({
          name: parts[4] ?? 'list',
          type: parts[3] ?? 'int',
          byteSize: PLY_TYPE_SIZES[parts[3] ?? 'int'] ?? 4,
          offset: currentElem.rowStride,
          isList: true,
          countType: parts[2] ?? 'uchar',
        });
      } else {
        const type = parts[1];
        const name = parts[2];
        const byteSize = PLY_TYPE_SIZES[type] ?? 4;
        currentElem.properties.push({ name, type, byteSize, offset: currentElem.rowStride });
        currentElem.rowStride += byteSize;
      }
    }
  }

  const vertexElem = elements.find((e) => e.name === 'vertex');
  if (!vertexElem || vertexElem.count <= 0) {
    throw new Error('Invalid .ply file: missing vertex element or zero vertices.');
  }

  const chunkElem = elements.find((e) => e.name === 'chunk');
  const vertPropNames = new Set(vertexElem.properties.map((p) => p.name));
  if (
    chunkElem &&
    format !== 'ascii' &&
    vertPropNames.has('packed_position') &&
    vertPropNames.has('packed_rotation') &&
    vertPropNames.has('packed_scale') &&
    vertPropNames.has('packed_color')
  ) {
    return parseCompressedPly(
      buffer,
      dataOffset,
      format === 'binary_little_endian',
      elements,
      chunkElem,
      vertexElem,
      fileName
    );
  }

  const vertexCount = vertexElem.count;
  const properties = vertexElem.properties;
  const rowStride = vertexElem.rowStride;

  const propMap = new Map<string, PlyProperty>();
  properties.forEach((p) => propMap.set(p.name, p));

  const propIndexMap = new Map<string, number>();
  properties.forEach((p, idx) => propIndexMap.set(p.name, idx));

  const has3dgsScales = propMap.has('scale_0') && propMap.has('scale_1') && propMap.has('scale_2');
  const has3dgsSh = propMap.has('f_dc_0') && propMap.has('f_dc_1') && propMap.has('f_dc_2');
  const redName = propMap.has('red') ? 'red' : propMap.has('r') ? 'r' : null;
  const greenName = propMap.has('green') ? 'green' : propMap.has('g') ? 'g' : null;
  const blueName = propMap.has('blue') ? 'blue' : propMap.has('b') ? 'b' : null;
  const hasRgb = Boolean(redName && greenName && blueName);
  const opacityName = propMap.has('opacity') ? 'opacity' : propMap.has('alpha') ? 'alpha' : null;
  const hasOpacity = Boolean(opacityName);
  const hasRot = propMap.has('rot_0') && propMap.has('rot_1') && propMap.has('rot_2') && propMap.has('rot_3');

  const targetCount = Math.min(vertexCount, MAX_IMPORT_SPLATS);
  const step = vertexCount / targetCount;

  const positions = new Float32Array(targetCount * 3);
  const scales = new Float32Array(targetCount * 3);
  const rotations = new Float32Array(targetCount * 4);
  const colors = new Float32Array(targetCount * 4);

  let written = 0;

  const scaleBoost = vertexCount > MAX_IMPORT_SPLATS
    ? Math.min(1.35, Math.sqrt(vertexCount / MAX_IMPORT_SPLATS))
    : 1;

  if (format === 'ascii') {
    const bodyText = new TextDecoder('utf-8').decode(rawBytes.subarray(dataOffset));
    const lines = bodyText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    const idxX = propIndexMap.get('x') ?? 0;
    const idxY = propIndexMap.get('y') ?? 1;
    const idxZ = propIndexMap.get('z') ?? 2;

    for (let i = 0; i < targetCount; i++) {
      const srcIdx = Math.min(lines.length - 1, Math.floor(i * step));
      const line = lines[srcIdx];
      if (!line) continue;
      const cols = line.split(/\s+/).map(Number);

      const x = cols[idxX];
      const y = cols[idxY];
      const z = cols[idxZ];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;

      const opacityProp = opacityName ? propMap.get(opacityName) : undefined;
      const rawAlpha = opacityName ? cols[propIndexMap.get(opacityName)!] ?? 2 : 2;
      const alpha = hasOpacity
        ? Math.max(
            0.01,
            opacityProp && (opacityProp.type === 'uchar' || opacityProp.type === 'uint8')
              ? rawAlpha / 255
              : sigmoid(rawAlpha)
          )
        : 0.92;
      if (alpha < 0.008 && vertexCount > MAX_IMPORT_SPLATS) continue;

      const i3 = written * 3;
      const i4 = written * 4;

      positions[i3] = x;
      positions[i3 + 1] = -y;
      positions[i3 + 2] = -z;

      if (has3dgsScales) {
        scales[i3] = Math.max(0.0005, Math.min(50, Math.exp(safeFinite(cols[propIndexMap.get('scale_0')!], -4)))) * scaleBoost;
        scales[i3 + 1] = Math.max(0.0005, Math.min(50, Math.exp(safeFinite(cols[propIndexMap.get('scale_1')!], -4)))) * scaleBoost;
        scales[i3 + 2] = Math.max(0.0005, Math.min(50, Math.exp(safeFinite(cols[propIndexMap.get('scale_2')!], -4)))) * scaleBoost;
      } else {
        scales[i3] = -1; // Sentinel: auto-size relative to cloud bounds after reading
        scales[i3 + 1] = -1;
        scales[i3 + 2] = -1;
      }

      if (has3dgsSh) {
        colors[i4] = Math.min(1, Math.max(0, 0.5 + SH_C0 * safeFinite(cols[propIndexMap.get('f_dc_0')!], 0)));
        colors[i4 + 1] = Math.min(1, Math.max(0, 0.5 + SH_C0 * safeFinite(cols[propIndexMap.get('f_dc_1')!], 0)));
        colors[i4 + 2] = Math.min(1, Math.max(0, 0.5 + SH_C0 * safeFinite(cols[propIndexMap.get('f_dc_2')!], 0)));
      } else if (hasRgb && redName && greenName && blueName) {
        const r = safeFinite(cols[propIndexMap.get(redName)!], 200);
        const g = safeFinite(cols[propIndexMap.get(greenName)!], 200);
        const b = safeFinite(cols[propIndexMap.get(blueName)!], 200);
        const norm = r > 1 || g > 1 || b > 1 ? 255 : 1;
        colors[i4] = Math.min(1, Math.max(0, r / norm));
        colors[i4 + 1] = Math.min(1, Math.max(0, g / norm));
        colors[i4 + 2] = Math.min(1, Math.max(0, b / norm));
      } else {
        colors[i4] = 0.85;
        colors[i4 + 1] = 0.85;
        colors[i4 + 2] = 0.88;
      }

      colors[i4 + 3] = alpha;

      if (hasRot) {
        const rw = safeFinite(cols[propIndexMap.get('rot_0')!], 1);
        const rx = safeFinite(cols[propIndexMap.get('rot_1')!], 0);
        const ry = safeFinite(cols[propIndexMap.get('rot_2')!], 0);
        const rz = safeFinite(cols[propIndexMap.get('rot_3')!], 0);
        const len = Math.hypot(rx, ry, rz, rw) || 1;
        rotations[i4] = rx / len;
        rotations[i4 + 1] = -ry / len;
        rotations[i4 + 2] = -rz / len;
        rotations[i4 + 3] = rw / len;
      } else {
        rotations[i4] = 0;
        rotations[i4 + 1] = 0;
        rotations[i4 + 2] = 0;
        rotations[i4 + 3] = 1;
      }

      written++;
    }
  } else {
    const littleEndian = format === 'binary_little_endian';
    const vertexDataOffset = computeBinaryElementOffset(buffer, dataOffset, elements, 'vertex', littleEndian);
    const view = new DataView(buffer, vertexDataOffset);

    const pX = propMap.get('x');
    const pY = propMap.get('y');
    const pZ = propMap.get('z');
    const pS0 = propMap.get('scale_0');
    const pS1 = propMap.get('scale_1');
    const pS2 = propMap.get('scale_2');
    const pDc0 = propMap.get('f_dc_0');
    const pDc1 = propMap.get('f_dc_1');
    const pDc2 = propMap.get('f_dc_2');
    const pRed = redName ? propMap.get(redName) : undefined;
    const pGreen = greenName ? propMap.get(greenName) : undefined;
    const pBlue = blueName ? propMap.get(blueName) : undefined;
    const pOpacity = opacityName ? propMap.get(opacityName) : undefined;
    const pR0 = propMap.get('rot_0');
    const pR1 = propMap.get('rot_1');
    const pR2 = propMap.get('rot_2');
    const pR3 = propMap.get('rot_3');

    // Detect if non-standard PLY stored linear positive scales instead of log-scales
    let scalesAreLog = true;
    if (pS0) {
      let hasNeg = false;
      let maxSampledScale = -Infinity;
      const checkN = Math.min(vertexCount, 512);
      for (let k = 0; k < checkN; k++) {
        const b = Math.floor((k * vertexCount) / checkN) * rowStride;
        if (b + rowStride > view.byteLength) break;
        const sv = readPlyValue(view, b + pS0.offset, pS0.type, littleEndian);
        if (Number.isFinite(sv)) {
          if (sv < 0) {
            hasNeg = true;
            break;
          }
          if (sv > maxSampledScale) maxSampledScale = sv;
        }
      }
      if (!hasNeg && maxSampledScale > 0 && maxSampledScale < 1.5) {
        scalesAreLog = false;
      }
    }

    for (let i = 0; i < targetCount; i++) {
      const srcIdx = Math.min(vertexCount - 1, Math.floor(i * step));
      const base = srcIdx * rowStride;
      if (base + rowStride > view.byteLength) break;

      const x = pX ? readPlyValue(view, base + pX.offset, pX.type, littleEndian) : 0;
      const y = pY ? readPlyValue(view, base + pY.offset, pY.type, littleEndian) : 0;
      const z = pZ ? readPlyValue(view, base + pZ.offset, pZ.type, littleEndian) : 0;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;

      const rawAlpha = pOpacity ? readPlyValue(view, base + pOpacity.offset, pOpacity.type, littleEndian) : 2;
      const alpha = pOpacity
        ? Math.max(
            0.01,
            pOpacity.type === 'uchar' || pOpacity.type === 'uint8' ? rawAlpha / 255 : sigmoid(rawAlpha)
          )
        : 0.92;
      if (alpha < 0.008 && vertexCount > MAX_IMPORT_SPLATS) continue;

      const i3 = written * 3;
      const i4 = written * 4;

      positions[i3] = x;
      positions[i3 + 1] = -y;
      positions[i3 + 2] = -z;

      if (pS0 && pS1 && pS2) {
        const raw0 = safeFinite(readPlyValue(view, base + pS0.offset, pS0.type, littleEndian), -4);
        const raw1 = safeFinite(readPlyValue(view, base + pS1.offset, pS1.type, littleEndian), -4);
        const raw2 = safeFinite(readPlyValue(view, base + pS2.offset, pS2.type, littleEndian), -4);
        scales[i3] = Math.max(0.0005, Math.min(50, scalesAreLog ? Math.exp(raw0) : raw0)) * scaleBoost;
        scales[i3 + 1] = Math.max(0.0005, Math.min(50, scalesAreLog ? Math.exp(raw1) : raw1)) * scaleBoost;
        scales[i3 + 2] = Math.max(0.0005, Math.min(50, scalesAreLog ? Math.exp(raw2) : raw2)) * scaleBoost;
      } else {
        scales[i3] = -1;
        scales[i3 + 1] = -1;
        scales[i3 + 2] = -1;
      }

      if (pDc0 && pDc1 && pDc2) {
        colors[i4] = Math.min(1, Math.max(0, 0.5 + SH_C0 * safeFinite(readPlyValue(view, base + pDc0.offset, pDc0.type, littleEndian), 0)));
        colors[i4 + 1] = Math.min(1, Math.max(0, 0.5 + SH_C0 * safeFinite(readPlyValue(view, base + pDc1.offset, pDc1.type, littleEndian), 0)));
        colors[i4 + 2] = Math.min(1, Math.max(0, 0.5 + SH_C0 * safeFinite(readPlyValue(view, base + pDc2.offset, pDc2.type, littleEndian), 0)));
      } else if (pRed && pGreen && pBlue) {
        const r = safeFinite(readPlyValue(view, base + pRed.offset, pRed.type, littleEndian), 200);
        const g = safeFinite(readPlyValue(view, base + pGreen.offset, pGreen.type, littleEndian), 200);
        const b = safeFinite(readPlyValue(view, base + pBlue.offset, pBlue.type, littleEndian), 200);
        const norm = pRed.type === 'uchar' || pRed.type === 'uint8' || r > 1 || g > 1 || b > 1 ? 255 : 1;
        colors[i4] = Math.min(1, Math.max(0, r / norm));
        colors[i4 + 1] = Math.min(1, Math.max(0, g / norm));
        colors[i4 + 2] = Math.min(1, Math.max(0, b / norm));
      } else {
        colors[i4] = 0.85;
        colors[i4 + 1] = 0.85;
        colors[i4 + 2] = 0.88;
      }

      colors[i4 + 3] = alpha;

      if (pR0 && pR1 && pR2 && pR3) {
        const rw = safeFinite(readPlyValue(view, base + pR0.offset, pR0.type, littleEndian), 1);
        const rx = safeFinite(readPlyValue(view, base + pR1.offset, pR1.type, littleEndian), 0);
        const ry = safeFinite(readPlyValue(view, base + pR2.offset, pR2.type, littleEndian), 0);
        const rz = safeFinite(readPlyValue(view, base + pR3.offset, pR3.type, littleEndian), 0);
        const len = Math.hypot(rx, ry, rz, rw) || 1;
        rotations[i4] = rx / len;
        rotations[i4 + 1] = -ry / len;
        rotations[i4 + 2] = -rz / len;
        rotations[i4 + 3] = rw / len;
      } else {
        rotations[i4] = 0;
        rotations[i4 + 1] = 0;
        rotations[i4 + 2] = 0;
        rotations[i4 + 3] = 1;
      }

      written++;
    }
  }

  if (written === 0) {
    throw new Error('Could not read valid vertices from this .ply file.');
  }

  // Auto-calibrate scales for plain point clouds (without scale_0..2) relative to cloud span
  if (!has3dgsScales) {
    const rawBounds = computeSplatBounds(positions, written);
    const autoScale = Math.max(0.0005, rawBounds.radius * 0.012);
    for (let i = 0; i < written * 3; i++) {
      scales[i] = autoScale;
    }
  }

  const cleanName = fileName.replace(/\.(splat|ply)$/i, '');
  return normalizeSplatCloud({
    id: `import-${Date.now()}`,
    name: cleanName,
    sourceLabel: `.ply (${written.toLocaleString()} splats)`,
    count: written,
    positions: positions.subarray(0, written * 3),
    scales: scales.subarray(0, written * 3),
    rotations: rotations.subarray(0, written * 4),
    colors: colors.subarray(0, written * 4),
    bounds: computeSplatBounds(positions, written),
  });
}

export async function parseSplatFile(file: File): Promise<SplatCloudData> {
  const buffer = await file.arrayBuffer();
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.ply')) {
    return parsePlySplat(buffer, file.name);
  }
  if (lower.endsWith('.splat')) {
    return parseDotSplat(buffer, file.name);
  }
  const prefix = new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)));
  if (prefix.startsWith('ply')) {
    return parsePlySplat(buffer, file.name);
  }
  return parseDotSplat(buffer, file.name);
}
