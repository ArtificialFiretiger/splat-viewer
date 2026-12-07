import * as THREE from 'three';
import type { SplatCloudData } from '../types/splat';

const TEX_WIDTH = 2048;

const _viewDir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat3 = new THREE.Matrix3();
const _rotMat = new THREE.Matrix4();
const _modelViewMatrix = new THREE.Matrix4();

const SPLAT_VERTEX_SHADER = /* glsl */ `
  in float aSplatIndex;

  uniform highp sampler2D uTexCenter;
  uniform highp sampler2D uTexCovA;
  uniform highp sampler2D uTexCovB;
  uniform highp sampler2D uTexColor;

  uniform vec2 uViewport;
  uniform vec2 uFocal;
  uniform float uSplatScale;

  out vec4 vColor;
  out vec2 vPosition;

  void main() {
    int idx = int(aSplatIndex + 0.5);
    ivec2 texCoord = ivec2(idx & 2047, idx >> 11);

    vec3 aCenter = texelFetch(uTexCenter, texCoord, 0).xyz;
    vec3 aCovA = texelFetch(uTexCovA, texCoord, 0).xyz;
    vec3 aCovB = texelFetch(uTexCovB, texCoord, 0).xyz;
    vec4 aColor = texelFetch(uTexColor, texCoord, 0);

    vec4 camPos = modelViewMatrix * vec4(aCenter, 1.0);
    float z = camPos.z;

    // Cull splats behind camera or past near plane
    if (z > -0.06) {
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      vColor = vec4(0.0);
      vPosition = vec2(0.0);
      return;
    }

    float tz = -z;
    float tanFovX = 0.5 * uViewport.x / uFocal.x;
    float tanFovY = 0.5 * uViewport.y / uFocal.y;
    float limX = 1.35 * tanFovX;
    float limY = 1.35 * tanFovY;

    float txtz = clamp(camPos.x / tz, -limX, limX);
    float tytz = clamp(camPos.y / tz, -limY, limY);
    float tx = txtz * tz;
    float ty = tytz * tz;

    // Reconstruct symmetric 3D covariance matrix Vrk
    float s2 = uSplatScale * uSplatScale;
    mat3 Vrk = mat3(
      aCovA.x * s2, aCovA.y * s2, aCovA.z * s2,
      aCovA.y * s2, aCovB.x * s2, aCovB.y * s2,
      aCovA.z * s2, aCovB.y * s2, aCovB.z * s2
    );

    // Jacobian of perspective projection (column-major in GLSL)
    mat3 J = mat3(
      uFocal.x / tz, 0.0, 0.0,
      0.0, uFocal.y / tz, 0.0,
      uFocal.x * tx / (tz * tz), uFocal.y * ty / (tz * tz), 0.0
    );

    mat3 W = mat3(modelViewMatrix);
    mat3 T = J * W;
    mat3 cov = T * Vrk * transpose(T);

    // Low-pass anti-aliasing filter (0.3 px^2)
    float a = cov[0][0] + 0.3;
    float b = cov[0][1];
    float c = cov[1][1] + 0.3;

    float det = a * c - b * b;
    if (det <= 0.0) {
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      vColor = vec4(0.0);
      vPosition = vec2(0.0);
      return;
    }

    float mid = 0.5 * (a + c);
    float disc = sqrt(max(0.0, mid * mid - det));
    float lambda1 = mid + disc;
    float lambda2 = max(0.1, mid - disc);

    vec2 eigvec1 = abs(b) > 1e-4
      ? (a >= c ? normalize(vec2(lambda1 - c, b)) : normalize(vec2(b, lambda1 - a)))
      : (a >= c ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
    vec2 eigvec2 = vec2(-eigvec1.y, eigvec1.x);

    // Exact 2.8 sigma quad radius in pixels
    float radius1 = min(2.8 * sqrt(lambda1), 640.0);
    float radius2 = min(2.8 * sqrt(lambda2), 640.0);

    vec4 clipCenter = projectionMatrix * camPos;
    vec2 ndcCenter = clipCenter.xy / clipCenter.w;

    vec2 pixelOffset = position.x * radius1 * eigvec1 + position.y * radius2 * eigvec2;
    vec2 ndcOffset = (pixelOffset * 2.0) / uViewport;

    gl_Position = vec4(ndcCenter + ndcOffset, clipCenter.z / clipCenter.w, 1.0);
    vPosition = position.xy * 2.8;
    vColor = aColor;
  }
`;

const SPLAT_FRAGMENT_SHADER = /* glsl */ `
  in vec4 vColor;
  in vec2 vPosition;

  out vec4 fragColor;

  void main() {
    float A = -dot(vPosition, vPosition);
    if (A < -7.84) discard;
    float alpha = exp(0.5 * A) * vColor.a;
    if (alpha < 0.008) discard;
    fragColor = vec4(vColor.rgb * alpha, alpha);
  }
`;

function createFloatTexture(data: Float32Array, width: number, height: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.flipY = false;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * True 3D Gaussian Splatting renderer using WebGL2 DataTextures +
 * exact 2-pass 16-bit IEEE-754 float radix sort back-to-front.
 */
export class GaussianSplatMesh {
  public readonly mesh: THREE.Mesh;
  private geometry: THREE.InstancedBufferGeometry;
  private material: THREE.ShaderMaterial;

  private count = 0;
  private srcCenters = new Float32Array(0);

  private texCenter: THREE.DataTexture | null = null;
  private texCovA: THREE.DataTexture | null = null;
  private texCovB: THREE.DataTexture | null = null;
  private texColor: THREE.DataTexture | null = null;

  private dstIndicesF32 = new Float32Array(0);
  private attrIndex!: THREE.InstancedBufferAttribute;

  // Pre-allocated radix sort buffers (zero-GC)
  private depthFloats = new Float32Array(0);
  private depthBits = new Uint32Array(0);
  private depthKeys = new Uint32Array(0);
  private orderA = new Uint32Array(0);
  private readonly bucketCounts = new Uint32Array(65536);

  private prevViewDir = new THREE.Vector3(0, 0, 1);
  private prevCamPos = new THREE.Vector3(9999, 9999, 9999);
  private prevMeshMatrix = new THREE.Matrix4();
  private forceSort = true;

  constructor() {
    this.geometry = new THREE.InstancedBufferGeometry();

    const quadPositions = new Float32Array([
      -1, -1, 0,
       1, -1, 0,
       1,  1, 0,
      -1,  1, 0,
    ]);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(quadPositions, 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uTexCenter: { value: null },
        uTexCovA: { value: null },
        uTexCovB: { value: null },
        uTexColor: { value: null },
        uViewport: { value: new THREE.Vector2(1280, 720) },
        uFocal: { value: new THREE.Vector2(900, 900) },
        uSplatScale: { value: 1.0 },
      },
      vertexShader: SPLAT_VERTEX_SHADER,
      fragmentShader: SPLAT_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  private disposeTextures(): void {
    this.texCenter?.dispose();
    this.texCovA?.dispose();
    this.texCovB?.dispose();
    this.texColor?.dispose();
    this.texCenter = null;
    this.texCovA = null;
    this.texCovB = null;
    this.texColor = null;
  }

  public setData(data: SplatCloudData): void {
    this.disposeTextures();

    const count = data.count;
    this.count = count;
    this.srcCenters = new Float32Array(data.positions);

    const texHeight = Math.max(1, Math.ceil(count / TEX_WIDTH));
    const texels = TEX_WIDTH * texHeight;

    const bufCenter = new Float32Array(texels * 4);
    const bufCovA = new Float32Array(texels * 4);
    const bufCovB = new Float32Array(texels * 4);
    const bufColor = new Float32Array(texels * 4);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const i4 = i * 4;

      bufCenter[i4] = data.positions[i3];
      bufCenter[i4 + 1] = data.positions[i3 + 1];
      bufCenter[i4 + 2] = data.positions[i3 + 2];
      bufCenter[i4 + 3] = 1.0;

      const sx = data.scales[i3];
      const sy = data.scales[i3 + 1];
      const sz = data.scales[i3 + 2];

      _quat.set(
        data.rotations[i4],
        data.rotations[i4 + 1],
        data.rotations[i4 + 2],
        data.rotations[i4 + 3]
      );
      _mat3.setFromMatrix4(_rotMat.makeRotationFromQuaternion(_quat));
      const e = _mat3.elements;

      // M = R * diag(sx, sy, sz) (column-major)
      const m00 = e[0] * sx, m01 = e[3] * sy, m02 = e[6] * sz;
      const m10 = e[1] * sx, m11 = e[4] * sy, m12 = e[7] * sz;
      const m20 = e[2] * sx, m21 = e[5] * sy, m22 = e[8] * sz;

      bufCovA[i4]     = m00 * m00 + m01 * m01 + m02 * m02; // S00
      bufCovA[i4 + 1] = m00 * m10 + m01 * m11 + m02 * m12; // S01
      bufCovA[i4 + 2] = m00 * m20 + m01 * m21 + m02 * m22; // S02

      bufCovB[i4]     = m10 * m10 + m11 * m11 + m12 * m12; // S11
      bufCovB[i4 + 1] = m10 * m20 + m11 * m21 + m12 * m22; // S12
      bufCovB[i4 + 2] = m20 * m20 + m21 * m21 + m22 * m22; // S22

      bufColor[i4] = data.colors[i4];
      bufColor[i4 + 1] = data.colors[i4 + 1];
      bufColor[i4 + 2] = data.colors[i4 + 2];
      bufColor[i4 + 3] = data.colors[i4 + 3];
    }

    this.texCenter = createFloatTexture(bufCenter, TEX_WIDTH, texHeight);
    this.texCovA = createFloatTexture(bufCovA, TEX_WIDTH, texHeight);
    this.texCovB = createFloatTexture(bufCovB, TEX_WIDTH, texHeight);
    this.texColor = createFloatTexture(bufColor, TEX_WIDTH, texHeight);

    this.material.uniforms.uTexCenter.value = this.texCenter;
    this.material.uniforms.uTexCovA.value = this.texCovA;
    this.material.uniforms.uTexCovB.value = this.texCovB;
    this.material.uniforms.uTexColor.value = this.texColor;

    this.dstIndicesF32 = new Float32Array(count);
    for (let i = 0; i < count; i++) this.dstIndicesF32[i] = i;

    this.depthFloats = new Float32Array(count);
    this.depthBits = new Uint32Array(this.depthFloats.buffer);
    this.depthKeys = new Uint32Array(count);
    this.orderA = new Uint32Array(count);

    this.attrIndex = new THREE.InstancedBufferAttribute(this.dstIndicesF32, 1);
    this.attrIndex.setUsage(THREE.DynamicDrawUsage);

    // Must allocate a fresh InstancedBufferGeometry when splat count changes because
    // Three.js caches `geometry._maxInstanceCount` and VAO state from the first render.
    const oldGeo = this.geometry;
    const nextGeo = new THREE.InstancedBufferGeometry();
    const quadPositions = new Float32Array([
      -1, -1, 0,
       1, -1, 0,
       1,  1, 0,
      -1,  1, 0,
    ]);
    nextGeo.setAttribute('position', new THREE.BufferAttribute(quadPositions, 3));
    nextGeo.setIndex([0, 1, 2, 0, 2, 3]);
    nextGeo.setAttribute('aSplatIndex', this.attrIndex);
    nextGeo.instanceCount = count;

    this.geometry = nextGeo;
    this.mesh.geometry = nextGeo;
    oldGeo.dispose();

    this.forceSort = true;
  }

  public setSplatScale(scale: number): void {
    this.material.uniforms.uSplatScale.value = scale;
  }

  public forceNextSort(): void {
    this.forceSort = true;
  }

  public update(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    if (this.count === 0) return;

    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    this.mesh.updateMatrixWorld(true);

    const uViewport = this.material.uniforms.uViewport.value as THREE.Vector2;
    const uFocal = this.material.uniforms.uFocal.value as THREE.Vector2;
    uViewport.set(width, height);

    const tanHalfFovY = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const fy = (height * 0.5) / tanHalfFovY;
    uFocal.set(fy, fy);

    camera.getWorldDirection(_viewDir);
    const angleDelta = _viewDir.dot(this.prevViewDir);
    const posDeltaSq = camera.position.distanceToSquared(this.prevCamPos);
    const meshMoved = !this.mesh.matrixWorld.equals(this.prevMeshMatrix);

    if (!this.forceSort && !meshMoved && angleDelta > 0.9997 && posDeltaSq < 0.0008) {
      return;
    }

    this.forceSort = false;
    this.prevViewDir.copy(_viewDir);
    this.prevCamPos.copy(camera.position);
    this.prevMeshMatrix.copy(this.mesh.matrixWorld);

    this.sortBackToFront(camera);
  }

  /**
   * Exact 2-pass 16-bit IEEE-754 float radix sort back-to-front.
   * Zero quantization buckets, completely immune to distant sky/background splats.
   */
  private sortBackToFront(camera: THREE.Camera): void {
    const count = this.count;
    _modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, this.mesh.matrixWorld);
    const mv = _modelViewMatrix.elements;
    const m2 = mv[2];
    const m6 = mv[6];
    const m10 = mv[10];
    const m14 = mv[14];

    const centers = this.srcCenters;
    const depthFloats = this.depthFloats;
    const depthBits = this.depthBits;
    const depthKeys = this.depthKeys;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      depthFloats[i] = m2 * centers[i3] + m6 * centers[i3 + 1] + m10 * centers[i3 + 2] + m14;
    }

    // Convert IEEE-754 float bits to monotonically increasing uint32 keys
    for (let i = 0; i < count; i++) {
      const b = depthBits[i];
      const mask = (b & 0x80000000) !== 0 ? 0xffffffff : 0x80000000;
      depthKeys[i] = (b ^ mask) >>> 0;
    }

    const counts = this.bucketCounts;
    const orderA = this.orderA;
    const dst = this.dstIndicesF32;

    // Pass 1: Low 16 bits
    counts.fill(0);
    for (let i = 0; i < count; i++) {
      counts[depthKeys[i] & 0xffff]++;
    }
    let offset = 0;
    for (let b = 0; b < 65536; b++) {
      const c = counts[b];
      counts[b] = offset;
      offset += c;
    }
    for (let i = 0; i < count; i++) {
      const key = depthKeys[i] & 0xffff;
      orderA[counts[key]++] = i;
    }

    // Pass 2: High 16 bits (ascending float32 = farthest negative Z first, nearest last)
    counts.fill(0);
    for (let i = 0; i < count; i++) {
      counts[depthKeys[i] >>> 16]++;
    }
    offset = 0;
    for (let b = 0; b < 65536; b++) {
      const c = counts[b];
      counts[b] = offset;
      offset += c;
    }
    for (let i = 0; i < count; i++) {
      const idx = orderA[i];
      const key = depthKeys[idx] >>> 16;
      dst[counts[key]++] = idx;
    }

    this.attrIndex.needsUpdate = true;
  }

  public dispose(): void {
    this.disposeTextures();
    this.geometry.dispose();
    this.material.dispose();
  }
}
