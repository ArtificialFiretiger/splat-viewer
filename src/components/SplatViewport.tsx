import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { evaluateCameraPath, samplePathCurvePoints } from '../camera/cameraPaths';
import { GaussianSplatMesh } from '../splat/GaussianSplatMesh';
import type {
  CameraPathId,
  CameraPose,
  CameraWaypoint,
  SplatCloudData,
  SplatTransform,
  TransformGizmoMode,
} from '../types/splat';

export interface SplatViewportHandle {
  getCurrentPose: () => CameraPose;
  flyToPose: (pose: CameraPose) => void;
  resetCamera: () => void;
  beginExportSession: (width: number, height: number, includeGuides: boolean) => () => void;
  renderExportFrame: (pose: CameraPose, width: number, height: number) => HTMLCanvasElement | null;
}

interface SplatViewportProps {
  splatCloud: SplatCloudData;
  effectiveBounds: SplatCloudData['bounds'];
  splatTransform: SplatTransform;
  transformMode: TransformGizmoMode;
  activePath: CameraPathId;
  isPlaying: boolean;
  progress: number;
  duration: number;
  speed: number;
  loopPath: boolean;
  showGuides: boolean;
  splatScale: number;
  waypoints: CameraWaypoint[];
  selectedWaypointId: string | null;
  onProgressChange: (nextProgress: number) => void;
  onUserInterrupt: () => void;
  onSelectWaypoint: (id: string) => void;
  onSplatTransformChange: (next: SplatTransform) => void;
  onDropSplatFile: (file: File) => void;
  onFovChange?: (fov: number) => void;
}

// Module-scoped scratch helpers (zero GC in animation loop)
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _targetUp = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createStudioFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Radial studio gradient
  const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, size * 0.48);
  grad.addColorStop(0, 'rgba(32, 37, 48, 0.55)');
  grad.addColorStop(0.55, 'rgba(18, 21, 28, 0.28)');
  grad.addColorStop(1, 'rgba(9, 10, 13, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Concentric technical rings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.075)';
  ctx.lineWidth = 1.25;
  for (const r of [60, 120, 180, 236]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle crosshairs
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 236, cy);
  ctx.lineTo(cx + 236, cy);
  ctx.moveTo(cx, cy - 236);
  ctx.lineTo(cx, cy + 236);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildWaypointMarker(
  wp: CameraWaypoint,
  index: number,
  isSelected: boolean
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(...wp.position);
  group.lookAt(...wp.target);

  const colorHex = isSelected ? 0xf59e0b : 0x38bdf8;

  // Node diamond
  const coreGeo = new THREE.OctahedronGeometry(isSelected ? 0.085 : 0.065, 0);
  const coreMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: isSelected ? 0.65 : 0.3,
    roughness: 0.25,
    metalness: 0.5,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.layers.set(1);
  coreMesh.userData.waypointId = wp.id;
  group.add(coreMesh);

  // Camera frustum pyramid pointing toward +Z (lookAt forward in local space after lookAt? Wait: Object3D.lookAt points +Z for non-camera Object3D!)
  // Note: For non-Camera Object3D, Three.js lookAt aligns +Z toward target.
  const frustumDepth = 0.22;
  const frustumW = 0.13;
  const frustumH = 0.085;
  const linePts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-frustumW, frustumH, frustumDepth),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(frustumW, frustumH, frustumDepth),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(frustumW, -frustumH, frustumDepth),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-frustumW, -frustumH, frustumDepth),
    // Rectangle frame
    new THREE.Vector3(-frustumW, frustumH, frustumDepth),
    new THREE.Vector3(frustumW, frustumH, frustumDepth),
    new THREE.Vector3(frustumW, frustumH, frustumDepth),
    new THREE.Vector3(frustumW, -frustumH, frustumDepth),
    new THREE.Vector3(frustumW, -frustumH, frustumDepth),
    new THREE.Vector3(-frustumW, -frustumH, frustumDepth),
    new THREE.Vector3(-frustumW, -frustumH, frustumDepth),
    new THREE.Vector3(-frustumW, frustumH, frustumDepth),
  ];

  const frustumGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const frustumMat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isSelected ? 0.95 : 0.6,
  });
  const frustumLines = new THREE.LineSegments(frustumGeo, frustumMat);
  group.add(frustumLines);

  // Invisible hit proxy sphere for easy clicking
  const hitGeo = new THREE.SphereGeometry(0.18, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.layers.set(1);
  hitMesh.userData.waypointId = wp.id;
  hitMesh.userData.waypointIndex = index;
  group.add(hitMesh);

  return group;
}

export const SplatViewport = forwardRef<SplatViewportHandle, SplatViewportProps>(
  function SplatViewport(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [isDraggingFile, setIsDraggingFile] = useState(false);

    // Keep latest props in a mutable ref so WebGL loop never tears down
    const propsRef = useRef(props);
    propsRef.current = props;

    const isExportingRef = useRef(false);
    const isGizmoDraggingRef = useRef(false);

    const sceneStateRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      transformControls: TransformControls;
      splatPivotGroup: THREE.Group;
      splatMesh: GaussianSplatMesh;
      pathLine: THREE.Line;
      waypointsGroup: THREE.Group;
      flyTransition: { active: boolean; target: CameraPose } | null;
      requestRender: () => void;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      getCurrentPose: (): CameraPose => {
        const s = sceneStateRef.current;
        if (!s) {
          return {
            position: [2.8, 1.6, 2.8],
            target: [0, 0.9, 0],
            up: [0, 1, 0],
            fov: 45,
          };
        }
        return {
          position: [s.camera.position.x, s.camera.position.y, s.camera.position.z],
          target: [s.controls.target.x, s.controls.target.y, s.controls.target.z],
          up: [s.camera.up.x, s.camera.up.y, s.camera.up.z],
          fov: Math.round(s.camera.fov),
        };
      },
      flyToPose: (pose: CameraPose) => {
        const s = sceneStateRef.current;
        if (!s) return;
        s.flyTransition = { active: true, target: pose };
        s.requestRender();
      },
      resetCamera: () => {
        const s = sceneStateRef.current;
        if (!s) return;
        const b = propsRef.current.effectiveBounds;
        const r = Math.max(1.2, b.radius);
        s.flyTransition = {
          active: true,
          target: {
            position: [b.center[0] + r * 1.9, b.center[1] + r * 0.65, b.center[2] + r * 1.9],
            target: [...b.center],
            up: [0, 1, 0],
            fov: 45,
          },
        };
        s.requestRender();
      },
      beginExportSession: (width: number, height: number, includeGuides: boolean) => {
        const s = sceneStateRef.current;
        const container = mountRef.current;
        if (!s || !container) return () => {};

        isExportingRef.current = true;
        s.flyTransition = null;

        const prevPixelRatio = s.renderer.getPixelRatio();
        const prevAspect = s.camera.aspect;
        const prevFov = s.camera.fov;
        const prevPos = s.camera.position.clone();
        const prevUp = s.camera.up.clone();
        const prevTarget = s.controls.target.clone();
        const prevControlsEnabled = s.controls.enabled;
        const prevPathVisible = s.pathLine.visible;
        const prevWpVisible = s.waypointsGroup.visible;

        s.controls.enabled = false;
        s.transformControls.detach();
        s.pathLine.visible = includeGuides && propsRef.current.showGuides;
        s.waypointsGroup.visible = includeGuides && propsRef.current.showGuides;
        s.renderer.setPixelRatio(1);
        s.renderer.setSize(width, height, false);

        return () => {
          isExportingRef.current = false;
          const cw = container.clientWidth || window.innerWidth;
          const ch = container.clientHeight || window.innerHeight;
          s.renderer.setPixelRatio(prevPixelRatio);
          s.renderer.setSize(cw, ch, false);

          s.camera.aspect = prevAspect;
          s.camera.fov = prevFov;
          s.camera.position.copy(prevPos);
          s.camera.up.copy(prevUp);
          s.controls.target.copy(prevTarget);
          s.camera.updateProjectionMatrix();
          s.controls.enabled = prevControlsEnabled;
          s.controls.update();

          const mode = propsRef.current.transformMode;
          if (mode !== 'off') {
            s.transformControls.setMode(mode);
            s.transformControls.attach(s.splatPivotGroup);
          }

          s.pathLine.visible = prevPathVisible;
          s.waypointsGroup.visible = prevWpVisible;
          s.splatMesh.forceNextSort();
          s.requestRender();
        };
      },
      renderExportFrame: (pose: CameraPose, width: number, height: number) => {
        const s = sceneStateRef.current;
        if (!s) return null;

        s.camera.aspect = width / height;
        s.camera.fov = pose.fov;
        s.camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
        s.camera.up.set(pose.up[0], pose.up[1], pose.up[2]).normalize();
        s.camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
        s.camera.updateProjectionMatrix();

        s.splatMesh.forceNextSort();
        s.splatMesh.update(s.camera, width, height);
        s.renderer.render(s.scene, s.camera);
        return s.renderer.domElement;
      },
    }));

    // 1. Initialize WebGLRenderer & Scene ONCE
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x090a0d);
      scene.fog = new THREE.FogExp2(0x090a0d, 0.042);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 1000);
      const initialBounds = propsRef.current.effectiveBounds;
      const rInit = Math.max(1.2, initialBounds.radius);
      camera.position.set(
        initialBounds.center[0] + rInit * 1.9,
        initialBounds.center[1] + rInit * 0.65,
        initialBounds.center[2] + rInit * 1.9
      );

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(...initialBounds.center);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.minDistance = 0.35;
      controls.maxDistance = 36;
      controls.maxPolarAngle = Math.PI * 0.92;
      controls.update();

      // Balanced studio lighting for 3D waypoint gizmos & floor
      const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
      scene.add(hemiLight);
      const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.35);
      keyLight.position.set(5, 8, 5);
      scene.add(keyLight);

      // Studio floor disc
      const floorTexture = createStudioFloorTexture();
      floorTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const floorGeo = new THREE.PlaneGeometry(14, 14);
      const floorMat = new THREE.MeshBasicMaterial({
        map: floorTexture,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -0.01;
      floorMesh.renderOrder = 0;
      scene.add(floorMesh);

      // Gaussian Splat Cloud wrapped in center-pivoted Transform Group
      const splatPivotGroup = new THREE.Group();
      splatPivotGroup.rotation.order = 'YXZ';
      const baseCenter = propsRef.current.splatCloud.bounds.center;
      const initTf = propsRef.current.splatTransform;
      splatPivotGroup.position.set(
        baseCenter[0] + initTf.position[0],
        baseCenter[1] + initTf.position[1],
        baseCenter[2] + initTf.position[2]
      );
      splatPivotGroup.rotation.set(
        THREE.MathUtils.degToRad(initTf.rotationDeg[0]),
        THREE.MathUtils.degToRad(initTf.rotationDeg[1]),
        THREE.MathUtils.degToRad(initTf.rotationDeg[2]),
        'YXZ'
      );
      splatPivotGroup.scale.setScalar(initTf.scale);

      const splatMesh = new GaussianSplatMesh();
      splatMesh.setData(propsRef.current.splatCloud);
      splatMesh.setSplatScale(propsRef.current.splatScale);
      splatMesh.mesh.position.set(-baseCenter[0], -baseCenter[1], -baseCenter[2]);
      splatPivotGroup.add(splatMesh.mesh);
      scene.add(splatPivotGroup);

      // Interactive 3D Transform Gizmo (move / rotate / scale)
      const transformControls = new TransformControls(camera, renderer.domElement);
      transformControls.setSpace('world');
      transformControls.setSize(0.85);
      const gizmoHelper = transformControls.getHelper();
      scene.add(gizmoHelper);
      if (propsRef.current.transformMode !== 'off') {
        transformControls.setMode(propsRef.current.transformMode);
        transformControls.attach(splatPivotGroup);
      }

      // Active Camera Path Curve Line
      const pathLineGeo = new THREE.BufferGeometry();
      const pathLineMat = new THREE.LineBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.45,
      });
      const pathLine = new THREE.Line(pathLineGeo, pathLineMat);
      pathLine.renderOrder = 1;
      scene.add(pathLine);

      // Waypoints 3D Gizmos Group
      const waypointsGroup = new THREE.Group();
      scene.add(waypointsGroup);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Context loss handlers
      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      // Pause automated path when user manually moves camera
      const handleControlsStart = () => {
        if (sceneStateRef.current?.flyTransition) {
          sceneStateRef.current.flyTransition = null;
        }
        if (propsRef.current.isPlaying) {
          propsRef.current.onUserInterrupt();
        }
      };
      controls.addEventListener('start', handleControlsStart);

      const handleGizmoDraggingChanged = (event: { value: unknown }) => {
        const dragging = Boolean(event.value);
        isGizmoDraggingRef.current = dragging;
        controls.enabled = !dragging;
      };
      const handleGizmoObjectChange = () => {
        const baseC = propsRef.current.splatCloud.bounds.center;
        const prevScale = propsRef.current.splatTransform.scale;

        let nextScale = prevScale;
        if (transformControls.getMode() === 'scale') {
          const sx = splatPivotGroup.scale.x;
          const sy = splatPivotGroup.scale.y;
          const sz = splatPivotGroup.scale.z;
          const dx = Math.abs(sx - prevScale);
          const dy = Math.abs(sy - prevScale);
          const dz = Math.abs(sz - prevScale);
          const dominant = dx >= dy && dx >= dz ? sx : dy >= dz ? sy : sz;
          nextScale = THREE.MathUtils.clamp(dominant, 0.15, 4.0);
          splatPivotGroup.scale.setScalar(nextScale);
        } else {
          nextScale = THREE.MathUtils.clamp(splatPivotGroup.scale.x, 0.15, 4.0);
        }

        const wrapDeg = (rad: number) => {
          let deg = Math.round(THREE.MathUtils.radToDeg(rad));
          while (deg > 180) deg -= 360;
          while (deg < -180) deg += 360;
          return deg;
        };

        splatMesh.forceNextSort();
        propsRef.current.onSplatTransformChange({
          position: [
            Number((splatPivotGroup.position.x - baseC[0]).toFixed(2)),
            Number((splatPivotGroup.position.y - baseC[1]).toFixed(2)),
            Number((splatPivotGroup.position.z - baseC[2]).toFixed(2)),
          ],
          rotationDeg: [
            wrapDeg(splatPivotGroup.rotation.x),
            wrapDeg(splatPivotGroup.rotation.y),
            wrapDeg(splatPivotGroup.rotation.z),
          ],
          scale: Number(nextScale.toFixed(2)),
        });
        sceneStateRef.current?.requestRender();
      };
      transformControls.addEventListener('dragging-changed', handleGizmoDraggingChanged);
      transformControls.addEventListener('objectChange', handleGizmoObjectChange);
      transformControls.addEventListener('change', () => {
        sceneStateRef.current?.requestRender();
      });

      // Click raycast for 3D waypoint selection
      let pointerDownPos = { x: 0, y: 0 };
      const handlePointerDown = (e: PointerEvent) => {
        pointerDownPos = { x: e.clientX, y: e.clientY };
      };
      const handlePointerUp = (e: PointerEvent) => {
        if (isGizmoDraggingRef.current || transformControls.axis !== null) return;
        const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (moved > 5 || !propsRef.current.showGuides) return;

        const rect = renderer.domElement.getBoundingClientRect();
        _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        _raycaster.layers.set(1);
        _raycaster.setFromCamera(_rayMouse, camera);
        const hits = _raycaster.intersectObjects(waypointsGroup.children, true);
        if (hits.length > 0) {
          const wpId = hits[0].object.userData.waypointId as string | undefined;
          if (wpId) {
            propsRef.current.onSelectWaypoint(wpId);
          }
        }
      };
      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);

      // Frame loop & on-demand pacing
      let frameId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();
      let lastFovReported = camera.fov;

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const drawFrame = (dt: number): boolean => {
        const p = propsRef.current;
        let needsAnotherFrame = false;

        if (p.isPlaying) {
          const step = (dt * p.speed) / Math.max(1, p.duration);
          let nextT = p.progress + step;
          if (nextT >= 1) {
            if (p.loopPath) {
              nextT = nextT % 1;
            } else {
              nextT = 1;
              p.onUserInterrupt(); // stops at end
            }
          }
          p.onProgressChange(nextT);

          const pose = evaluateCameraPath(
            p.activePath,
            nextT,
            p.effectiveBounds,
            p.waypoints,
            p.loopPath
          );
          _targetPos.set(...pose.position);
          _targetLook.set(...pose.target);
          _targetUp.set(...pose.up);

          // Smooth damping into path so path switches glide seamlessly
          const dampSpeed = 10;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, dampSpeed, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, dampSpeed, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, dampSpeed, dt);

          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, dampSpeed, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, dampSpeed, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, dampSpeed, dt);

          camera.up.x = THREE.MathUtils.damp(camera.up.x, _targetUp.x, dampSpeed, dt);
          camera.up.y = THREE.MathUtils.damp(camera.up.y, _targetUp.y, dampSpeed, dt);
          camera.up.z = THREE.MathUtils.damp(camera.up.z, _targetUp.z, dampSpeed, dt);
          camera.up.normalize();

          const nextFov = THREE.MathUtils.damp(camera.fov, pose.fov, 8, dt);
          if (Math.abs(nextFov - camera.fov) > 0.01) {
            camera.fov = nextFov;
            camera.updateProjectionMatrix();
          }

          controls.update();
          needsAnotherFrame = true;
        } else if (sceneStateRef.current?.flyTransition?.active) {
          const targetPose = sceneStateRef.current.flyTransition.target;
          _targetPos.set(...targetPose.position);
          _targetLook.set(...targetPose.target);
          _targetUp.set(...targetPose.up);

          const k = 7.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, k, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, k, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, k, dt);

          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, k, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, k, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, k, dt);

          camera.up.lerp(_targetUp, 1 - Math.exp(-k * dt)).normalize();

          const nextFov = THREE.MathUtils.damp(camera.fov, targetPose.fov, k, dt);
          if (Math.abs(nextFov - camera.fov) > 0.01) {
            camera.fov = nextFov;
            camera.updateProjectionMatrix();
          }

          controls.update();

          const posDist = camera.position.distanceTo(_targetPos);
          const lookDist = controls.target.distanceTo(_targetLook);
          if (posDist < 0.012 && lookDist < 0.012 && Math.abs(camera.fov - targetPose.fov) < 0.1) {
            camera.position.copy(_targetPos);
            controls.target.copy(_targetLook);
            camera.up.copy(_targetUp);
            camera.fov = targetPose.fov;
            camera.updateProjectionMatrix();
            sceneStateRef.current.flyTransition = null;
          } else {
            needsAnotherFrame = true;
          }
        } else {
          // Ensure upright recovery when returning from banked flythrough/zoomie
          if (Math.abs(camera.up.y - 1) > 0.002) {
            camera.up.x = THREE.MathUtils.damp(camera.up.x, 0, 6, dt);
            camera.up.y = THREE.MathUtils.damp(camera.up.y, 1, 6, dt);
            camera.up.z = THREE.MathUtils.damp(camera.up.z, 0, 6, dt);
            camera.up.normalize();
            needsAnotherFrame = true;
          }
          const dampingChanged = controls.update();
          if (dampingChanged && controls.enableDamping) {
            needsAnotherFrame = true;
          }
        }

        if (Math.abs(camera.fov - lastFovReported) > 0.4) {
          lastFovReported = camera.fov;
          p.onFovChange?.(Math.round(camera.fov));
        }

        const cw = container.clientWidth || window.innerWidth;
        const ch = container.clientHeight || window.innerHeight;
        splatMesh.update(camera, cw, ch);
        renderer.render(scene, camera);

        return needsAnotherFrame;
      };

      const requestRender = () => {
        if (disposed || isExportingRef.current) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((now) => {
          if (disposed || isExportingRef.current) {
            renderBusy = false;
            return;
          }
          renderDirty = false;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;

          const keepGoing = drawFrame(dt);

          const done = () => {
            renderBusy = false;
            if (disposed || isExportingRef.current) return;
            if (keepGoing || renderDirty || propsRef.current.isPlaying) {
              requestRender();
            }
          };

          if (isSoftwareGl) {
            afterDraw(done);
          } else {
            done();
          }
        });
      };

      controls.addEventListener('change', requestRender);

      const handleResize = () => {
        if (isExportingRef.current) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      };
      window.addEventListener('resize', handleResize);
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      sceneStateRef.current = {
        renderer,
        scene,
        camera,
        controls,
        transformControls,
        splatPivotGroup,
        splatMesh,
        pathLine,
        waypointsGroup,
        flyTransition: null,
        requestRender,
      };

      requestRender();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        window.removeEventListener('resize', handleResize);
        controls.removeEventListener('change', requestRender);
        controls.removeEventListener('start', handleControlsStart);
        transformControls.removeEventListener('dragging-changed', handleGizmoDraggingChanged);
        transformControls.removeEventListener('objectChange', handleGizmoObjectChange);
        transformControls.detach();
        transformControls.dispose();
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        controls.dispose();
        splatMesh.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        floorTexture.dispose();
        pathLineGeo.dispose();
        pathLineMat.dispose();
        envTexture.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        sceneStateRef.current = null;
      };
    }, []);

    // 2. Sync new splat cloud data
    useEffect(() => {
      const s = sceneStateRef.current;
      if (!s) return;
      s.splatMesh.setData(props.splatCloud);
      const baseC = props.splatCloud.bounds.center;
      s.splatMesh.mesh.position.set(-baseC[0], -baseC[1], -baseC[2]);
      const b = props.effectiveBounds;
      const r = Math.max(1.2, b.radius);
      s.flyTransition = {
        active: true,
        target: {
          position: [b.center[0] + r * 1.9, b.center[1] + r * 0.65, b.center[2] + r * 1.9],
          target: [...b.center],
          up: [0, 1, 0],
          fov: 45,
        },
      };
      s.requestRender();
    }, [props.splatCloud]);

    // 2b. Sync user splat transform (position / rotation / scale) & 3D gizmo mode
    useEffect(() => {
      const s = sceneStateRef.current;
      if (!s || isGizmoDraggingRef.current) return;
      const baseC = props.splatCloud.bounds.center;
      const tf = props.splatTransform;
      s.splatPivotGroup.position.set(
        baseC[0] + tf.position[0],
        baseC[1] + tf.position[1],
        baseC[2] + tf.position[2]
      );
      s.splatPivotGroup.rotation.set(
        THREE.MathUtils.degToRad(tf.rotationDeg[0]),
        THREE.MathUtils.degToRad(tf.rotationDeg[1]),
        THREE.MathUtils.degToRad(tf.rotationDeg[2]),
        'YXZ'
      );
      s.splatPivotGroup.scale.setScalar(tf.scale);
      s.splatMesh.forceNextSort();
      s.requestRender();
    }, [props.splatTransform, props.splatCloud]);

    useEffect(() => {
      const s = sceneStateRef.current;
      if (!s || isExportingRef.current) return;
      if (props.transformMode === 'off') {
        s.transformControls.detach();
      } else {
        s.transformControls.setMode(props.transformMode);
        s.transformControls.attach(s.splatPivotGroup);
      }
      s.requestRender();
    }, [props.transformMode]);

    // 3. Sync splat scale multiplier
    useEffect(() => {
      const s = sceneStateRef.current;
      if (!s) return;
      s.splatMesh.setSplatScale(props.splatScale);
      s.requestRender();
    }, [props.splatScale]);

    // 4. Sync playback start / scrub when paused
    useEffect(() => {
      const s = sceneStateRef.current;
      if (!s) return;
      if (!props.isPlaying) {
        // When user scrubs the timeline while paused, preview that exact pose
        // (handled only if scrub triggered via dedicated effect below)
      } else {
        s.flyTransition = null;
        s.requestRender();
      }
    }, [props.isPlaying]);

    // Scrub preview while paused
    const prevProgressRef = useRef(props.progress);
    useEffect(() => {
      const s = sceneStateRef.current;
      if (!s) return;
      if (!props.isPlaying && Math.abs(props.progress - prevProgressRef.current) > 0.0001) {
        const pose = evaluateCameraPath(
          props.activePath,
          props.progress,
          props.effectiveBounds,
          props.waypoints,
          props.loopPath
        );
        s.flyTransition = null;
        s.camera.position.set(...pose.position);
        s.controls.target.set(...pose.target);
        s.camera.up.set(...pose.up);
        s.camera.fov = pose.fov;
        s.camera.updateProjectionMatrix();
        s.controls.update();
        s.requestRender();
      }
      prevProgressRef.current = props.progress;
    }, [props.progress, props.isPlaying, props.activePath, props.effectiveBounds, props.waypoints, props.loopPath]);

    // 5. Sync 3D Waypoint Gizmos & Camera Path Ribbon
    useEffect(() => {
      const s = sceneStateRef.current;
      if (!s) return;

      // Update path curve line
      s.pathLine.visible = props.showGuides;
      if (props.showGuides) {
        const pts = samplePathCurvePoints(
          props.activePath,
          props.effectiveBounds,
          props.waypoints,
          props.loopPath,
          80
        );
        s.pathLine.geometry.dispose();
        s.pathLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      }

      // Rebuild waypoint gizmos
      while (s.waypointsGroup.children.length > 0) {
        const child = s.waypointsGroup.children[0];
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
        s.waypointsGroup.remove(child);
      }

      s.waypointsGroup.visible = props.showGuides;
      if (props.showGuides) {
        props.waypoints.forEach((wp, idx) => {
          const marker = buildWaypointMarker(wp, idx, wp.id === props.selectedWaypointId);
          s.waypointsGroup.add(marker);
        });
      }

      s.requestRender();
    }, [
      props.showGuides,
      props.activePath,
      props.effectiveBounds,
      props.waypoints,
      props.loopPath,
      props.selectedWaypointId,
    ]);

    return (
      <div
        className="relative w-full h-full overflow-hidden bg-[#090A0D]"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          const file = e.dataTransfer.files?.[0];
          if (file) {
            props.onDropSplatFile(file);
          }
        }}
      >
        {/* Dedicated isolated WebGL canvas container */}
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Drag-and-drop import overlay */}
        {isDraggingFile && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#090A0D]/80 border-2 border-dashed border-amber-400/70 m-4 rounded-xl">
            <div className="text-center px-6 py-4">
              <p className="text-lg font-semibold text-amber-300">Drop .splat or .ply file to load</p>
              <p className="mt-1 text-xs text-slate-400">
                Supports 3D Gaussian Splat (.splat / .ply) and RGB point clouds
              </p>
            </div>
          </div>
        )}

        {/* WebGL context loss fallback */}
        {contextLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090A0D] p-6">
            <div className="max-w-sm text-center border border-white/10 bg-[#12151C] rounded-xl p-6">
              <p className="text-base font-semibold text-slate-100">WebGL Context Interrupted</p>
              <p className="mt-2 text-sm text-slate-400">
                Graphics context was temporarily suspended by the browser. Reloading restores the 3D splat stage.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }
);
