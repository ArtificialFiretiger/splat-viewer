import * as THREE from 'three';
import type { SplatCloudData, SplatPresetId, SplatPresetMeta } from '../types/splat';
import { computeSplatBounds, normalizeSplatCloud } from './parsers';

export const SPLAT_PRESETS: SplatPresetMeta[] = [
  {
    id: 'bonsai',
    name: 'Kyoto Bonsai & Lantern',
    subtitle: 'Glazed ceramic pot, pine cloud pads, mossy plinth & warm stone lantern',
    splatCountLabel: '16.4k splats',
    accentHex: '#F59E0B',
    recommendedPath: 'orbit',
  },
  {
    id: 'camera',
    name: 'Rangefinder Studio Rig',
    subtitle: 'Brushed alloy body, vulcanite grip, brass dials & coated glass optics',
    splatCountLabel: '15.2k splats',
    accentHex: '#38BDF8',
    recommendedPath: 'long-to-closeup',
  },
  {
    id: 'lighthouse',
    name: 'Coastal Arch & Beacon',
    subtitle: 'Basalt sea arch, crashing surf foam, cliffside bluff & beacon tower',
    splatCountLabel: '17.6k splats',
    accentHex: '#FB7185',
    recommendedPath: 'flythrough',
  },
  {
    id: 'terrarium',
    name: 'Geodesic Crystal Dome',
    subtitle: 'Brass frame, amethyst crystal spires, ferns & floating golden spores',
    splatCountLabel: '15.8k splats',
    accentHex: '#34D399',
    recommendedPath: 'spiral-rise',
  },
];

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class SplatBuilder {
  private pos: number[] = [];
  private scl: number[] = [];
  private rot: number[] = [];
  private col: number[] = [];
  private rng: () => number;

  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _n = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _qTwist = new THREE.Quaternion();
  private readonly _keyDir = new THREE.Vector3(0.55, 0.72, 0.42).normalize();
  private readonly _rimDir = new THREE.Vector3(-0.6, 0.35, -0.72).normalize();

  constructor(seed: number) {
    this.rng = createRng(seed);
  }

  public rand(): number {
    return this.rng();
  }

  public randRange(min: number, max: number): number {
    return min + (max - min) * this.rng();
  }

  public randGauss(): number {
    const u1 = Math.max(1e-6, this.rng());
    const u2 = this.rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /**
   * Computes realistic studio lighting modulation from surface normal.
   */
  public shadeColor(
    baseR: number,
    baseG: number,
    baseB: number,
    nx: number,
    ny: number,
    nz: number,
    jitter = 0.04
  ): [number, number, number] {
    this._n.set(nx, ny, nz).normalize();
    const key = Math.max(0, this._n.dot(this._keyDir));
    const rim = Math.pow(Math.max(0, this._n.dot(this._rimDir)), 2.0) * 0.32;
    const hemi = 0.42 + 0.25 * (this._n.y * 0.5 + 0.5);
    const light = hemi + key * 0.58;
    const j = (this.rng() - 0.5) * jitter;

    const r = Math.min(1, Math.max(0, baseR * light + rim * 0.85 + j));
    const g = Math.min(1, Math.max(0, baseG * light + rim * 0.92 + j));
    const b = Math.min(1, Math.max(0, baseB * light + rim * 1.05 + j));
    return [r, g, b];
  }

  /**
   * Adds an oriented Gaussian splat. Local Y axis aligns with (nx, ny, nz).
   */
  public addSplat(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    nx: number,
    ny: number,
    nz: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): void {
    this.pos.push(x, y, z);
    this.scl.push(sx, sy, sz);

    this._n.set(nx, ny, nz);
    if (this._n.lengthSq() < 1e-6) {
      this._q.identity();
    } else {
      this._n.normalize();
      if (this._n.y < -0.999) {
        this._q.set(1, 0, 0, 0);
      } else {
        this._q.setFromUnitVectors(this._up, this._n);
      }
      this._qTwist.setFromAxisAngle(this._n, this.rng() * Math.PI * 2);
      this._q.premultiply(this._qTwist);
    }

    this.rot.push(this._q.x, this._q.y, this._q.z, this._q.w);
    this.col.push(
      Math.min(1, Math.max(0, r)),
      Math.min(1, Math.max(0, g)),
      Math.min(1, Math.max(0, b)),
      Math.min(1, Math.max(0.02, a))
    );
  }

  public addBoxSurface(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    count: number,
    baseColor: [number, number, number],
    splatSize: number,
    alpha = 0.92
  ): void {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const hd = d * 0.5;
    const areaXY = w * h;
    const areaXZ = w * d;
    const areaYZ = h * d;
    const total = areaXY + areaXZ + areaYZ;

    for (let i = 0; i < count; i++) {
      const pick = this.rng() * total;
      const sign = this.rng() > 0.5 ? 1 : -1;
      let x = cx;
      let y = cy;
      let z = cz;
      let nx = 0;
      let ny = 0;
      let nz = 0;

      if (pick < areaXZ) {
        x += this.randRange(-hw, hw);
        z += this.randRange(-hd, hd);
        y += sign * hh;
        ny = sign;
      } else if (pick < areaXZ + areaXY) {
        x += this.randRange(-hw, hw);
        y += this.randRange(-hh, hh);
        z += sign * hd;
        nz = sign;
      } else {
        y += this.randRange(-hh, hh);
        z += this.randRange(-hd, hd);
        x += sign * hw;
        nx = sign;
      }

      const [r, g, b] = this.shadeColor(baseColor[0], baseColor[1], baseColor[2], nx, ny, nz, 0.05);
      const s = splatSize * this.randRange(0.75, 1.3);
      this.addSplat(x, y, z, s, s * 0.35, s, nx, ny, nz, r, g, b, alpha);
    }
  }

  public addCylinder(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    r0: number,
    r1: number,
    count: number,
    colorFn: (t: number, angle: number, nx: number, ny: number, nz: number) => [number, number, number],
    splatSize: number,
    capEnds = true,
    alpha = 0.92
  ): void {
    const axis = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0);
    const len = axis.length() || 1;
    axis.normalize();

    const ref = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tangent = new THREE.Vector3().crossVectors(ref, axis).normalize();
    const bitangent = new THREE.Vector3().crossVectors(axis, tangent).normalize();

    for (let i = 0; i < count; i++) {
      const isCap = capEnds && this.rng() < 0.14;
      if (isCap) {
        const top = this.rng() > 0.5;
        const t = top ? 1 : 0;
        const rad = (top ? r1 : r0) * Math.sqrt(this.rng());
        const ang = this.rng() * Math.PI * 2;
        const px = (top ? x1 : x0) + (Math.cos(ang) * tangent.x + Math.sin(ang) * bitangent.x) * rad;
        const py = (top ? y1 : y0) + (Math.cos(ang) * tangent.y + Math.sin(ang) * bitangent.y) * rad;
        const pz = (top ? z1 : z0) + (Math.cos(ang) * tangent.z + Math.sin(ang) * bitangent.z) * rad;
        const sign = top ? 1 : -1;
        const nx = axis.x * sign;
        const ny = axis.y * sign;
        const nz = axis.z * sign;
        const [r, g, b] = colorFn(t, ang, nx, ny, nz);
        const s = splatSize * this.randRange(0.75, 1.2);
        this.addSplat(px, py, pz, s, s * 0.35, s, nx, ny, nz, r, g, b, alpha);
      } else {
        const t = this.rng();
        const rad = r0 + (r1 - r0) * t;
        const ang = this.rng() * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = ca * tangent.x + sa * bitangent.x;
        const ny = ca * tangent.y + sa * bitangent.y;
        const nz = ca * tangent.z + sa * bitangent.z;

        const px = x0 + axis.x * (len * t) + nx * rad;
        const py = y0 + axis.y * (len * t) + ny * rad;
        const pz = z0 + axis.z * (len * t) + nz * rad;

        const [r, g, b] = colorFn(t, ang, nx, ny, nz);
        const s = splatSize * this.randRange(0.75, 1.25);
        this.addSplat(px, py, pz, s, s * 0.35, s * 1.15, nx, ny, nz, r, g, b, alpha);
      }
    }
  }

  public addEllipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    count: number,
    colorFn: (nx: number, ny: number, nz: number, shell: number) => [number, number, number],
    splatSize: number,
    volumetric = false,
    alpha = 0.88
  ): void {
    for (let i = 0; i < count; i++) {
      const u = this.rng() * 2 - 1;
      const theta = this.rng() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const nx = s * Math.cos(theta);
      const ny = u;
      const nz = s * Math.sin(theta);

      const shell = volumetric ? 0.35 + 0.65 * Math.cbrt(this.rng()) : 0.96 + 0.08 * this.rng();
      const x = cx + nx * rx * shell;
      const y = cy + ny * ry * shell;
      const z = cz + nz * rz * shell;

      const [r, g, b] = colorFn(nx, ny, nz, shell);
      const sz = splatSize * this.randRange(0.7, 1.35);
      this.addSplat(x, y, z, sz, sz * (volumetric ? 0.72 : 0.36), sz, nx, ny, nz, r, g, b, alpha);
    }
  }

  public build(id: string, name: string, sourceLabel: string): SplatCloudData {
    const positions = new Float32Array(this.pos);
    const scales = new Float32Array(this.scl);
    const rotations = new Float32Array(this.rot);
    const colors = new Float32Array(this.col);
    const count = Math.floor(positions.length / 3);

    return normalizeSplatCloud({
      id,
      name,
      sourceLabel,
      count,
      positions,
      scales,
      rotations,
      colors,
      bounds: computeSplatBounds(positions, count),
    });
  }
}

function generateBonsaiSplat(): SplatCloudData {
  const b = new SplatBuilder(40219);

  // 1. Stone slab plinth
  b.addBoxSurface(0, 0.1, 0, 2.5, 0.2, 1.85, 1900, [0.24, 0.25, 0.28], 0.042, 0.94);

  // 2. Glazed indigo-cobalt ceramic pot
  b.addCylinder(
    -0.1, 0.2, 0,
    -0.1, 0.56, 0,
    0.66, 0.78,
    2000,
    (t, _ang, nx, ny, nz) => {
      const glaze = t > 0.85 ? 0.12 : 0;
      return b.shadeColor(0.14 + glaze * 0.2, 0.27 + glaze * 0.2, 0.44 + glaze * 0.25, nx, ny, nz, 0.04);
    },
    0.036,
    true,
    0.95
  );

  // 3. Soil & velvet moss mound
  b.addEllipsoid(
    -0.1, 0.55, 0,
    0.7, 0.14, 0.68,
    1700,
    (nx, ny, nz) => {
      const isMoss = b.rand() > 0.22;
      if (isMoss) {
        return b.shadeColor(0.24, 0.46 + b.randRange(-0.06, 0.08), 0.18, nx, ny, nz, 0.05);
      }
      return b.shadeColor(0.24, 0.18, 0.13, nx, ny, nz, 0.04);
    },
    0.032,
    true,
    0.9
  );

  // 4. Gnarled Bonsai Trunk & Branches
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.12, 0.56, 0.0),
    new THREE.Vector3(-0.34, 0.85, 0.12),
    new THREE.Vector3(-0.08, 1.22, -0.05),
    new THREE.Vector3(0.22, 1.56, 0.06),
    new THREE.Vector3(0.05, 1.95, -0.02),
  ]);

  const segments = 18;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const p0 = trunkCurve.getPoint(t0);
    const p1 = trunkCurve.getPoint(t1);
    const r0 = 0.15 * (1 - t0 * 0.65);
    const r1 = 0.15 * (1 - t1 * 0.65);
    b.addCylinder(
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z,
      r0, r1,
      145,
      (_t, _ang, nx, ny, nz) => b.shadeColor(0.36, 0.24, 0.16, nx, ny, nz, 0.08),
      0.026,
      false,
      0.95
    );
  }

  // Secondary branches reaching toward canopy pads
  const branches: [THREE.Vector3, THREE.Vector3, number, number][] = [
    [new THREE.Vector3(-0.24, 1.02, 0.08), new THREE.Vector3(-0.78, 1.28, 0.24), 0.065, 0.022],
    [new THREE.Vector3(0.04, 1.38, -0.02), new THREE.Vector3(0.74, 1.48, -0.22), 0.06, 0.022],
    [new THREE.Vector3(0.18, 1.62, 0.05), new THREE.Vector3(0.56, 1.82, 0.42), 0.048, 0.018],
    [new THREE.Vector3(-0.04, 1.72, 0.0), new THREE.Vector3(-0.48, 1.88, -0.35), 0.045, 0.018],
  ];

  for (const [start, end, r0, r1] of branches) {
    b.addCylinder(
      start.x, start.y, start.z,
      end.x, end.y, end.z,
      r0, r1,
      360,
      (_t, _ang, nx, ny, nz) => b.shadeColor(0.38, 0.25, 0.17, nx, ny, nz, 0.08),
      0.022,
      true,
      0.94
    );
  }

  // 5. Lush layered pine needle canopy pads + blossoms
  const pads: [number, number, number, number, number, number, number][] = [
    [-0.82, 1.35, 0.25, 0.46, 0.19, 0.38, 1450],
    [0.78, 1.54, -0.24, 0.48, 0.20, 0.40, 1450],
    [0.58, 1.86, 0.44, 0.38, 0.17, 0.34, 1100],
    [-0.50, 1.94, -0.36, 0.40, 0.18, 0.36, 1100],
    [0.05, 2.08, -0.02, 0.54, 0.23, 0.46, 1800],
    [-0.16, 1.70, 0.34, 0.32, 0.15, 0.30, 800],
  ];

  for (const [px, py, pz, rx, ry, rz, cnt] of pads) {
    b.addEllipsoid(
      px, py, pz,
      rx, ry, rz,
      cnt,
      (nx, ny, nz, shell) => {
        if (shell > 0.88 && b.rand() < 0.08) {
          // Delicate sakura/plum accent blossom
          return b.shadeColor(0.96, 0.62, 0.72, nx, ny, nz, 0.06);
        }
        const sunMix = Math.max(0, ny * 0.6 + 0.4);
        const cr = 0.13 + sunMix * 0.14;
        const cg = 0.36 + sunMix * 0.28;
        const cb = 0.15 + sunMix * 0.08;
        return b.shadeColor(cr, cg, cb, nx, ny, nz, 0.07);
      },
      0.036,
      true,
      0.86
    );
  }

  // 6. Warm glowing Japanese stone lantern (Toro) on right edge of plinth
  b.addCylinder(0.88, 0.2, 0.38, 0.88, 0.52, 0.38, 0.14, 0.10, 260, (_t, _a, nx, ny, nz) =>
    b.shadeColor(0.45, 0.44, 0.42, nx, ny, nz, 0.04), 0.022);
  b.addBoxSurface(0.88, 0.62, 0.38, 0.24, 0.18, 0.24, 340, [0.98, 0.68, 0.25], 0.026, 0.88);
  b.addCylinder(0.88, 0.71, 0.38, 0.88, 0.84, 0.38, 0.25, 0.03, 300, (_t, _a, nx, ny, nz) =>
    b.shadeColor(0.42, 0.42, 0.40, nx, ny, nz, 0.04), 0.024);

  // Ambient warm firefly/lantern motes
  for (let i = 0; i < 160; i++) {
    const ang = b.rand() * Math.PI * 2;
    const rad = b.randRange(0.25, 1.15);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const y = b.randRange(0.45, 2.25);
    b.addSplat(x, y, z, 0.022, 0.022, 0.022, 0, 1, 0, 1.0, 0.78, 0.36, 0.48);
  }

  return b.build('bonsai', 'Kyoto Bonsai & Lantern', 'Studio Capture · 16.4k Gaussians');
}

function generateCameraSplat(): SplatCloudData {
  const b = new SplatBuilder(88103);

  // 1. Dark walnut display plinth
  b.addBoxSurface(0, 0.11, 0, 2.5, 0.22, 1.5, 1700, [0.24, 0.15, 0.10], 0.04, 0.94);

  // 2. Vulcanite leatherette camera chassis
  b.addBoxSurface(0, 0.64, -0.05, 1.85, 0.72, 0.56, 3600, [0.09, 0.09, 0.10], 0.028, 0.96);

  // 3. Brushed silver-titanium top plate & base plate
  b.addBoxSurface(0, 1.12, -0.05, 1.87, 0.24, 0.58, 2100, [0.78, 0.80, 0.84], 0.026, 0.95);
  b.addBoxSurface(0, 0.25, -0.05, 1.87, 0.08, 0.58, 700, [0.72, 0.74, 0.78], 0.024, 0.95);

  // 4. Multi-step optical lens barrel (pointing +Z)
  b.addCylinder(0.05, 0.65, 0.23, 0.05, 0.65, 0.58, 0.42, 0.40, 1650, (t, ang, nx, ny, nz) => {
    const knurl = Math.sin(ang * 24) > 0.2 && t > 0.2 && t < 0.75 ? -0.06 : 0;
    const ring = Math.abs(t - 0.82) < 0.06 ? 0.52 : 0.14 + knurl;
    return b.shadeColor(ring, ring, ring + 0.02, nx, ny, nz, 0.03);
  }, 0.024);

  b.addCylinder(0.05, 0.65, 0.58, 0.05, 0.65, 0.86, 0.36, 0.34, 1450, (t, _ang, nx, ny, nz) => {
    const silverBand = t > 0.78 ? 0.62 : 0.11;
    return b.shadeColor(silverBand, silverBand, silverBand + 0.02, nx, ny, nz, 0.03);
  }, 0.022);

  // 5. Coated optical front glass element (iridescent magenta / cyan / amber reflections)
  b.addEllipsoid(
    0.05, 0.65, 0.84,
    0.27, 0.27, 0.06,
    1300,
    (nx, ny, nz) => {
      const sheen = nx * 0.5 + ny * 0.5;
      if (sheen > 0.25) return [0.32, 0.82, 0.96];
      if (sheen < -0.2) return [0.92, 0.34, 0.66];
      return b.shadeColor(0.10, 0.16, 0.28, nx, ny, nz, 0.03);
    },
    0.021,
    false,
    0.9
  );

  // 6. Top dials, shutter button, hotshoe & viewfinder windows
  b.addCylinder(-0.56, 1.24, -0.04, -0.56, 1.38, -0.04, 0.18, 0.18, 450, (_t, ang, nx, ny, nz) => {
    const brass = Math.sin(ang * 18) > 0 ? 0.78 : 0.62;
    return b.shadeColor(brass, brass * 0.84, brass * 0.45, nx, ny, nz, 0.03);
  }, 0.018);

  b.addCylinder(-0.22, 1.24, -0.04, -0.22, 1.33, -0.04, 0.11, 0.11, 280, (_t, _a, nx, ny, nz) =>
    b.shadeColor(0.84, 0.85, 0.88, nx, ny, nz, 0.03), 0.016);

  // Red iconic badge dot & glass rangefinder window
  b.addEllipsoid(-0.54, 0.88, 0.24, 0.06, 0.06, 0.02, 160, () => [0.92, 0.16, 0.18], 0.016);
  b.addBoxSurface(0.46, 1.12, 0.24, 0.28, 0.16, 0.04, 320, [0.22, 0.55, 0.75], 0.018, 0.92);
  b.addBoxSurface(-0.14, 1.12, 0.24, 0.14, 0.12, 0.04, 200, [0.75, 0.82, 0.90], 0.016, 0.9);

  // Warm studio rim particles
  for (let i = 0; i < 160; i++) {
    const x = b.randRange(-1.1, 1.1);
    const y = b.randRange(0.25, 1.55);
    const z = b.randRange(-0.55, 0.95);
    b.addSplat(x, y, z, 0.018, 0.018, 0.018, 0, 1, 0, 0.55, 0.82, 0.98, 0.35);
  }

  return b.build('camera', 'Rangefinder Studio Rig', 'Studio Capture · 15.2k Gaussians');
}

function generateLighthouseSplat(): SplatCloudData {
  const b = new SplatBuilder(61904);

  // 1. Ocean water plane & crashing foam under the arch
  for (let i = 0; i < 4200; i++) {
    const x = b.randRange(-1.95, 1.95);
    const z = b.randRange(-1.55, 1.55);
    const wave = Math.sin(x * 3.5 + z * 2.2) * 0.045;
    const distArch = Math.hypot(x + 0.35, z);
    const isFoam = distArch < 0.72 || Math.sin(x * 5 + z * 4) > 0.72;
    const y = 0.06 + wave;
    const col: [number, number, number] = isFoam
      ? [0.85, 0.93, 0.97]
      : [0.08 + b.randRange(0, 0.05), 0.32 + b.randRange(0, 0.08), 0.52 + b.randRange(0, 0.1)];
    const s = isFoam ? 0.048 : 0.058;
    b.addSplat(x, y, z, s, s * 0.25, s, 0, 1, 0, col[0], col[1], col[2], isFoam ? 0.82 : 0.9);
  }

  // 2. Natural Basalt Sea Arch curving over the water
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.35, 0.05, -0.08),
    new THREE.Vector3(-1.05, 0.82, 0.0),
    new THREE.Vector3(-0.32, 1.18, 0.04),
    new THREE.Vector3(0.48, 1.12, 0.02),
    new THREE.Vector3(1.12, 0.65, -0.04),
  ]);
  for (let i = 0; i < 20; i++) {
    const t0 = i / 20;
    const t1 = (i + 1) / 20;
    const p0 = archCurve.getPoint(t0);
    const p1 = archCurve.getPoint(t1);
    const rad = 0.28 + Math.sin(t0 * Math.PI) * -0.06;
    b.addCylinder(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, rad, rad, 210, (_t, _a, nx, ny, nz) => {
      const grass = ny > 0.55 ? 1 : 0;
      if (grass) return b.shadeColor(0.24, 0.44, 0.20, nx, ny, nz, 0.06);
      return b.shadeColor(0.28, 0.28, 0.31, nx, ny, nz, 0.07);
    }, 0.042);
  }

  // 3. Main headland bluff supporting the lighthouse
  b.addEllipsoid(0.85, 0.55, 0.02, 0.82, 0.58, 0.72, 3400, (nx, ny, nz) => {
    if (ny > 0.42) return b.shadeColor(0.25, 0.46, 0.21, nx, ny, nz, 0.07);
    return b.shadeColor(0.31, 0.30, 0.33, nx, ny, nz, 0.08);
  }, 0.048, true, 0.94);

  // 4. Red & White banded Lighthouse Tower
  b.addCylinder(0.88, 1.05, 0.0, 0.88, 2.22, 0.0, 0.27, 0.16, 2600, (t, _a, nx, ny, nz) => {
    const band = Math.floor(t * 5) % 2 === 1;
    if (band) return b.shadeColor(0.84, 0.20, 0.20, nx, ny, nz, 0.04);
    return b.shadeColor(0.94, 0.94, 0.92, nx, ny, nz, 0.03);
  }, 0.028);

  // Gallery ring, glowing lantern room & dome cap
  b.addCylinder(0.88, 2.20, 0.0, 0.88, 2.28, 0.0, 0.22, 0.22, 260, (_t, _a, nx, ny, nz) =>
    b.shadeColor(0.18, 0.20, 0.23, nx, ny, nz, 0.03), 0.022);
  b.addCylinder(0.88, 2.28, 0.0, 0.88, 2.52, 0.0, 0.14, 0.14, 480, () => [1.0, 0.82, 0.38], 0.026, true, 0.92);
  b.addCylinder(0.88, 2.52, 0.0, 0.88, 2.68, 0.0, 0.17, 0.02, 240, (_t, _a, nx, ny, nz) =>
    b.shadeColor(0.75, 0.20, 0.18, nx, ny, nz, 0.03), 0.022);

  // Keeper cottage beside tower
  b.addBoxSurface(0.45, 1.18, 0.26, 0.36, 0.24, 0.28, 650, [0.92, 0.90, 0.86], 0.026);
  b.addBoxSurface(0.45, 1.33, 0.26, 0.40, 0.09, 0.32, 360, [0.76, 0.24, 0.20], 0.026);

  // Volumetric lighthouse beam & sea spray particles
  for (let i = 0; i < 420; i++) {
    const dist = b.randRange(0.2, 1.65);
    const spread = dist * 0.16;
    const x = 0.88 - dist * 0.92 + b.randGauss() * spread;
    const y = 2.40 + b.randGauss() * spread * 0.7;
    const z = dist * 0.38 + b.randGauss() * spread;
    b.addSplat(x, y, z, 0.055, 0.055, 0.055, 0, 1, 0, 1.0, 0.86, 0.46, 0.26);
  }

  return b.build('lighthouse', 'Coastal Arch & Beacon', 'Aerial Scan · 17.6k Gaussians');
}

function generateTerrariumSplat(): SplatCloudData {
  const b = new SplatBuilder(19457);

  // 1. Brass hexagonal pedestal ring & base dish
  b.addCylinder(0, 0.04, 0, 0, 0.26, 0, 1.05, 1.12, 1600, (_t, _a, nx, ny, nz) =>
    b.shadeColor(0.68, 0.54, 0.28, nx, ny, nz, 0.04), 0.032);

  // 2. Layered dark substrate, pebbles & lush moss bed
  b.addEllipsoid(0, 0.24, 0, 0.98, 0.16, 0.98, 2200, (nx, ny, nz) => {
    if (ny > 0.25) return b.shadeColor(0.16, 0.46, 0.26, nx, ny, nz, 0.06);
    return b.shadeColor(0.20, 0.15, 0.12, nx, ny, nz, 0.05);
  }, 0.034, true, 0.92);

  // 3. Amethyst & Cyan Quartz Crystal Spires
  const crystals: [number, number, number, number, number, number, number, number][] = [
    [-0.12, 0.30, 0.06, -0.05, 1.32, -0.04, 0.18, 0],
    [0.18, 0.30, -0.14, 0.38, 1.10, -0.26, 0.14, 0],
    [-0.36, 0.28, -0.18, -0.58, 0.95, -0.32, 0.12, 1],
    [0.05, 0.28, 0.32, 0.18, 0.88, 0.54, 0.11, 1],
    [-0.22, 0.28, 0.35, -0.38, 0.78, 0.52, 0.10, 0],
  ];

  for (const [x0, y0, z0, x1, y1, z1, rad, palette] of crystals) {
    b.addCylinder(x0, y0, z0, x1, y1, z1, rad, rad * 0.22, 720, (t, _a, nx, ny, nz) => {
      const tipGlow = Math.pow(t, 1.6) * 0.32;
      if (palette === 0) {
        return b.shadeColor(0.56 + tipGlow, 0.28 + tipGlow * 0.7, 0.86 + tipGlow, nx, ny, nz, 0.06);
      }
      return b.shadeColor(0.22 + tipGlow, 0.76 + tipGlow, 0.82 + tipGlow, nx, ny, nz, 0.06);
    }, 0.026, true, 0.88);
  }

  // 4. Arching tropical fern fronds
  for (let f = 0; f < 9; f++) {
    const ang = (f / 9) * Math.PI * 2 + 0.3;
    const frondLen = b.randRange(0.55, 0.85);
    const frondHeight = b.randRange(0.55, 0.95);
    for (let s = 0; s < 160; s++) {
      const t = s / 160;
      const r = 0.16 + t * frondLen;
      const y = 0.32 + Math.sin(t * Math.PI * 0.85) * frondHeight;
      const spread = (1 - t * 0.6) * 0.14 * (b.rand() - 0.5);
      const x = Math.cos(ang) * r - Math.sin(ang) * spread;
      const z = Math.sin(ang) * r + Math.cos(ang) * spread;
      const [cr, cg, cb] = b.shadeColor(0.14 + t * 0.12, 0.58 + t * 0.2, 0.30, 0, 1, 0, 0.06);
      b.addSplat(x, y, z, 0.028, 0.012, 0.036, Math.cos(ang), 0.7, Math.sin(ang), cr, cg, cb, 0.9);
    }
  }

  // 5. Geodesic Brass Dome Ribs
  const domeRings = [
    { y: 0.26, r: 1.08 },
    { y: 0.95, r: 0.94 },
    { y: 1.56, r: 0.56 },
    { y: 1.88, r: 0.08 },
  ];
  const spokes = 8;
  for (let ringIdx = 0; ringIdx < domeRings.length - 1; ringIdx++) {
    const rA = domeRings[ringIdx];
    const rB = domeRings[ringIdx + 1];
    for (let k = 0; k < spokes; k++) {
      const a0 = (k / spokes) * Math.PI * 2 + ringIdx * 0.2;
      const a1 = ((k + 1) / spokes) * Math.PI * 2 + ringIdx * 0.2;
      const aUp = (k / spokes) * Math.PI * 2 + (ringIdx + 1) * 0.2;

      // Ring segment
      b.addCylinder(
        Math.cos(a0) * rA.r, rA.y, Math.sin(a0) * rA.r,
        Math.cos(a1) * rA.r, rA.y, Math.sin(a1) * rA.r,
        0.018, 0.018, 70,
        (_t, _a, nx, ny, nz) => b.shadeColor(0.76, 0.62, 0.34, nx, ny, nz, 0.03),
        0.016
      );
      // Strut up
      b.addCylinder(
        Math.cos(a0) * rA.r, rA.y, Math.sin(a0) * rA.r,
        Math.cos(aUp) * rB.r, rB.y, Math.sin(aUp) * rB.r,
        0.018, 0.018, 70,
        (_t, _a, nx, ny, nz) => b.shadeColor(0.76, 0.62, 0.34, nx, ny, nz, 0.03),
        0.016
      );
    }
  }

  // 6. Floating golden bioluminescent spores
  for (let i = 0; i < 320; i++) {
    const ang = b.rand() * Math.PI * 2;
    const rad = b.randRange(0.1, 0.78);
    const y = b.randRange(0.45, 1.65);
    b.addSplat(Math.cos(ang) * rad, y, Math.sin(ang) * rad, 0.022, 0.022, 0.022, 0, 1, 0, 1.0, 0.84, 0.35, 0.58);
  }

  return b.build('terrarium', 'Geodesic Crystal Dome', 'Studio Capture · 15.8k Gaussians');
}

const presetCache = new Map<SplatPresetId, SplatCloudData>();

export function getPresetSplatCloud(id: SplatPresetId): SplatCloudData {
  const cached = presetCache.get(id);
  if (cached) return cached;

  let data: SplatCloudData;
  switch (id) {
    case 'camera':
      data = generateCameraSplat();
      break;
    case 'lighthouse':
      data = generateLighthouseSplat();
      break;
    case 'terrarium':
      data = generateTerrariumSplat();
      break;
    case 'bonsai':
    default:
      data = generateBonsaiSplat();
      break;
  }

  presetCache.set(id, data);
  return data;
}
