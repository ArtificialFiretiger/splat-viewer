export interface SplatCloudData {
  id: string;
  name: string;
  sourceLabel: string;
  count: number;
  /** Packed XYZ positions: length = count * 3 */
  positions: Float32Array;
  /** Packed 3D scales (sx, sy, sz): length = count * 3 */
  scales: Float32Array;
  /** Packed quaternions (qx, qy, qz, qw): length = count * 4 */
  rotations: Float32Array;
  /** Packed RGBA in 0..1: length = count * 4 */
  colors: Float32Array;
  /** Bounding box & focal metadata in world units */
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
    center: [number, number, number];
    radius: number;
  };
}

export type CameraPathId =
  | 'orbit'
  | 'zoomie'
  | 'spiral-rise'
  | 'long-to-closeup'
  | 'flythrough'
  | 'dolly-zoom'
  | 'figure-eight'
  | 'birdseye-drop'
  | 'low-hero'
  | 'pendulum'
  | 'reveal-pan'
  | 'corkscrew'
  | 'dutch-orbit'
  | 'crash-zoom'
  | 'sine-wave'
  | 'barrel-roll'
  | 'pedestal-rise'
  | 'macro-skim'
  | 'arch-flyover'
  | 'cloverleaf'
  | 'push-twist'
  | 'whip-pan'
  | 'stadium-pan'
  | 'spiral-pullout'
  | 'boomerang'
  | 'custom';

export interface CameraPathDefinition {
  id: CameraPathId;
  label: string;
  shortLabel: string;
  description: string;
  defaultDuration: number;
}

export interface ExportVideoOptions {
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  includeGuides: boolean;
}

export interface ExportProgress {
  frame: number;
  totalFrames: number;
  percent: number;
  codecLabel: string;
}

export interface CameraWaypoint {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  fov: number;
}

export type SplatPresetId = 'bonsai' | 'camera' | 'lighthouse' | 'terrarium';

export interface SplatPresetMeta {
  id: SplatPresetId;
  name: string;
  subtitle: string;
  splatCountLabel: string;
  accentHex: string;
  recommendedPath: CameraPathId;
}

export interface SplatTransform {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: number;
}

export type TransformGizmoMode = 'off' | 'translate' | 'rotate' | 'scale';
