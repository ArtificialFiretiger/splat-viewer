import * as THREE from 'three';
import type {
  CameraPathDefinition,
  CameraPathId,
  CameraPose,
  CameraWaypoint,
  SplatCloudData,
} from '../types/splat';

export const CAMERA_PATHS: CameraPathDefinition[] = [
  {
    id: 'stadium-pan',
    label: 'Horizon Rim',
    shortLabel: 'Horizon Rim',
    description: 'Wide-lens panoramic perimeter sweep framing the subject silhouetted on the horizon.',
    defaultDuration: 14,
  },
  {
    id: 'orbit',
    label: 'Orbit',
    shortLabel: 'Orbit',
    description: 'Smooth 360-degree turntable sweep locked on the splat focal center.',
    defaultDuration: 12,
  },
  {
    id: 'zoomie',
    label: 'Zoomie',
    shortLabel: 'Zoomie',
    description: 'Dynamic high-energy swoop & whip-zoom rush with subtle banking and FOV breathing.',
    defaultDuration: 8,
  },
  {
    id: 'spiral-rise',
    label: 'Rotate & Rise',
    shortLabel: 'Rotate & Rise',
    description: 'Helical crane ascent rotating 360 degrees while rising from low hero angle to overhead.',
    defaultDuration: 12,
  },
  {
    id: 'long-to-closeup',
    label: 'Extreme Long to Close Up',
    shortLabel: 'Long → Close Up',
    description: 'Expansive establishing distance gliding smoothly into an intimate macro splat reveal.',
    defaultDuration: 10,
  },
  {
    id: 'flythrough',
    label: 'Flythrough',
    shortLabel: 'Flythrough',
    description: 'Continuous C2 spatial spline weaving around, over, and past the splat volume.',
    defaultDuration: 14,
  },
  {
    id: 'dolly-zoom',
    label: 'Dolly Zoom (Vertigo)',
    shortLabel: 'Dolly Zoom',
    description: 'Classic Hitchcock push-pull dolly counterbalanced by inverse FOV compression.',
    defaultDuration: 9,
  },
  {
    id: 'figure-eight',
    label: 'Figure-8 Infinity',
    shortLabel: 'Figure-8',
    description: 'Continuous lemniscate orbit crossing front center and sweeping both flanks.',
    defaultDuration: 14,
  },
  {
    id: 'birdseye-drop',
    label: "Bird's Eye Drop",
    shortLabel: "Bird's Eye",
    description: 'Overhead top-down zenith rotating gracefully down into a three-quarter hero angle.',
    defaultDuration: 10,
  },
  {
    id: 'low-hero',
    label: 'Low Hero Sweep',
    shortLabel: 'Low Hero',
    description: 'Monumental ground-skimming upward tilt panning slowly across the lower silhouette.',
    defaultDuration: 11,
  },
  {
    id: 'pendulum',
    label: 'Pendulum Arc',
    shortLabel: 'Pendulum',
    description: 'Weighted 150-degree front theatrical arc with smooth swing reversal and push-in.',
    defaultDuration: 10,
  },
  {
    id: 'reveal-pan',
    label: 'Parallax Reveal Pan',
    shortLabel: 'Reveal Pan',
    description: 'Linear horizontal slider truck passing close across the subject for strong parallax.',
    defaultDuration: 9,
  },
  {
    id: 'corkscrew',
    label: 'Corkscrew Dive',
    shortLabel: 'Corkscrew',
    description: 'Tightening helical descent from wide perimeter down into a macro close orbit.',
    defaultDuration: 12,
  },
  {
    id: 'dutch-orbit',
    label: 'Dutch Roll Orbit',
    shortLabel: 'Dutch Roll',
    description: 'Elliptical orbit with dynamic cinema roll tilt and asymmetric focal pacing.',
    defaultDuration: 12,
  },
  {
    id: 'crash-zoom',
    label: 'Crash Zoom',
    shortLabel: 'Crash Zoom',
    description: 'Sudden snap-zoom rush from wide establishing shot into crisp macro lock and pull-out.',
    defaultDuration: 8,
  },
  {
    id: 'sine-wave',
    label: 'Wave Float',
    shortLabel: 'Wave Float',
    description: 'Steadycam 360-degree turntable riding a rhythmic multi-crest vertical sine wave.',
    defaultDuration: 13,
  },
  {
    id: 'barrel-roll',
    label: 'Barrel Roll',
    shortLabel: 'Barrel Roll',
    description: 'Sweeping aerial pass executing a continuous 360-degree axial roll around the view axis.',
    defaultDuration: 10,
  },
  {
    id: 'pedestal-rise',
    label: 'Pedestal Rise',
    shortLabel: 'Pedestal',
    description: 'Vertical studio crane elevator climb from ground silhouette to high overview.',
    defaultDuration: 9,
  },
  {
    id: 'macro-skim',
    label: 'Macro Skim',
    shortLabel: 'Macro Skim',
    description: 'Intimate surface-skimming close orbit drifting slowly across fine splat textures.',
    defaultDuration: 13,
  },
  {
    id: 'arch-flyover',
    label: 'Arch Flyover',
    shortLabel: 'Arch Flyover',
    description: 'Parabolic rainbow arc climbing straight up over the zenith crown to the far side.',
    defaultDuration: 10,
  },
  {
    id: 'cloverleaf',
    label: 'Cloverleaf Rosette',
    shortLabel: 'Cloverleaf',
    description: 'Four-petal orbital rosette diving close past each cardinal face then flaring wide.',
    defaultDuration: 15,
  },
  {
    id: 'push-twist',
    label: 'Push & Twist',
    shortLabel: 'Push & Twist',
    description: 'Direct axial push-in coupled with a crisp 90-degree horizon twist and telephoto focus.',
    defaultDuration: 8,
  },
  {
    id: 'whip-pan',
    label: 'Whip Pan Stops',
    shortLabel: 'Whip Pan',
    description: 'Energetic bursts accelerating rapidly between three hero angles with brief holds.',
    defaultDuration: 11,
  },
  {
    id: 'spiral-pullout',
    label: 'Spiral Pullout',
    shortLabel: 'Spiral Pullout',
    description: 'Reverse macro-to-establishing reveal spiraling outward and upward from the detail core.',
    defaultDuration: 12,
  },
  {
    id: 'boomerang',
    label: 'Boomerang Swoop',
    shortLabel: 'Boomerang',
    description: 'Asymmetric diagonal rush grazing past the flank before rebounding back to center.',
    defaultDuration: 9,
  },
  {
    id: 'custom',
    label: 'Waypoints Path',
    shortLabel: 'Waypoints',
    description: 'User-authored Catmull-Rom trajectory passing smoothly through saved camera waypoints.',
    defaultDuration: 10,
  },
];

// Reusable scratch objects (zero GC in animation loop)
const _pos = new THREE.Vector3();
const _target = new THREE.Vector3();
const _up = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _right = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _rollQuat = new THREE.Quaternion();
const _lateralAxis = new THREE.Vector3(1, 0, 0);

function smootherstep(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Evaluates camera position, look-at target, up vector, and FOV for any camera path at normalized t in [0, 1].
 */
export function evaluateCameraPath(
  pathId: CameraPathId,
  tNormalized: number,
  bounds: SplatCloudData['bounds'],
  waypoints: CameraWaypoint[],
  loopWaypoints: boolean
): CameraPose {
  const t = THREE.MathUtils.clamp(tNormalized, 0, 1);
  const [cx, cy, cz] = bounds.center;
  const r = Math.max(1.2, bounds.radius);

  if (pathId === 'orbit') {
    const angle = t * Math.PI * 2 + Math.PI * 0.2;
    const dist = r * 2.25;
    const elev = cy + r * 0.42 + Math.sin(t * Math.PI * 2) * r * 0.1;
    return {
      position: [
        cx + Math.cos(angle) * dist,
        elev,
        cz + Math.sin(angle) * dist,
      ],
      target: [cx, cy, cz],
      up: [0, 1, 0],
      fov: 45,
    };
  }

  if (pathId === 'zoomie') {
    // Punchy swoop: starts far & wide, accelerates rapidly into a grazing low-pass, whips around, settles tight
    const phase1 = smootherstep(Math.min(1, t / 0.42));
    const phase2 = smootherstep(THREE.MathUtils.clamp((t - 0.42) / 0.58, 0, 1));

    const angle = -0.35 + phase1 * 1.45 + phase2 * (Math.PI * 1.35);
    // Rapid drop in distance during whip-zoom, then gentle pull-back settle
    const dist =
      t < 0.42
        ? THREE.MathUtils.lerp(r * 3.8, r * 1.15, phase1)
        : THREE.MathUtils.lerp(r * 1.15, r * 2.05, phase2);

    const height =
      t < 0.42
        ? THREE.MathUtils.lerp(cy + r * 1.4, cy + r * 0.12, phase1)
        : THREE.MathUtils.lerp(cy + r * 0.12, cy + r * 0.55, phase2);

    // Subtle dynamic camera bank & FOV dilation proportional to rush velocity
    const rushPulse = Math.sin(THREE.MathUtils.clamp(t / 0.65, 0, 1) * Math.PI);
    const fov = 44 + rushPulse * 18 - phase2 * 6;
    const bank = Math.sin(t * Math.PI * 2) * 0.16 * rushPulse;

    _pos.set(cx + Math.cos(angle) * dist, height, cz + Math.sin(angle) * dist);
    _target.set(cx, cy + (1 - phase1) * 0.15, cz);
    _tangent.subVectors(_target, _pos).normalize();
    _right.crossVectors(_tangent, _worldUp).normalize();
    _up.copy(_worldUp).addScaledVector(_right, Math.sin(bank)).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov,
    };
  }

  if (pathId === 'spiral-rise') {
    // Rotate around object while rising from low heroic angle to elevated architectural view
    const eased = THREE.MathUtils.lerp(t, smootherstep(t), 0.35);
    const angle = eased * Math.PI * 2.5 + 0.35;
    const dist = THREE.MathUtils.lerp(r * 2.5, r * 1.95, eased);
    const height = THREE.MathUtils.lerp(Math.max(0.28, bounds.min[1] + 0.25), cy + r * 2.05, eased);

    return {
      position: [
        cx + Math.cos(angle) * dist,
        height,
        cz + Math.sin(angle) * dist,
      ],
      target: [cx, THREE.MathUtils.lerp(cy + 0.05, cy - 0.08, eased), cz],
      up: [0, 1, 0],
      fov: THREE.MathUtils.lerp(46, 42, eased),
    };
  }

  if (pathId === 'long-to-closeup') {
    // Extreme long establishing shot -> smooth cinematic macro close-up
    const eased = smootherstep(t);
    const angle = THREE.MathUtils.lerp(0.65, 0.22, eased);
    const dist = THREE.MathUtils.lerp(r * 6.2, r * 0.86, eased);
    const height = THREE.MathUtils.lerp(cy + r * 1.85, cy + r * 0.16, eased);
    // Telephoto lens compression as camera approaches close-up
    const fov = THREE.MathUtils.lerp(52, 32, eased);

    return {
      position: [
        cx + Math.cos(angle) * dist,
        height,
        cz + Math.sin(angle) * dist,
      ],
      target: [cx, THREE.MathUtils.lerp(cy, cy + r * 0.12, eased), cz],
      up: [0, 1, 0],
      fov,
    };
  }

  if (pathId === 'flythrough') {
    // Continuous multi-point spatial flythrough weaving around, across, and over the splat
    const pts = [
      new THREE.Vector3(cx - r * 3.1, cy + r * 0.65, cz + r * 2.1),
      new THREE.Vector3(cx - r * 1.15, cy + r * 0.18, cz + r * 0.95),
      new THREE.Vector3(cx + r * 0.25, cy + r * 0.85, cz + r * 0.25),
      new THREE.Vector3(cx + r * 1.35, cy + r * 0.48, cz - r * 1.15),
      new THREE.Vector3(cx + r * 0.45, cy + r * 1.55, cz - r * 2.2),
      new THREE.Vector3(cx - r * 1.85, cy + r * 1.15, cz - r * 0.85),
    ];

    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    curve.getPointAt(t, _pos);

    // Look slightly ahead along the path blended with subject focus for cinematic drone feel
    const aheadT = (t + 0.08) % 1;
    const lookAhead = curve.getPointAt(aheadT);
    _target.set(cx, cy + r * 0.08, cz).lerp(lookAhead, 0.28);

    curve.getTangentAt(t, _tangent);
    const bankAngle = Math.sin(t * Math.PI * 4) * 0.09;
    _right.crossVectors(_tangent, _worldUp).normalize();
    _up.copy(_worldUp).addScaledVector(_right, bankAngle).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov: 48 + Math.sin(t * Math.PI * 2) * 5,
    };
  }

  if (pathId === 'dolly-zoom') {
    // Vertigo effect: push in while widening FOV, or pull back while zooming in so subject width stays locked
    const swing = 0.5 - 0.5 * Math.cos(t * Math.PI * 2); // 0 -> 1 -> 0 smooth cycle
    const fovDeg = THREE.MathUtils.lerp(24, 68, swing);
    const halfBaseFovTan = Math.tan(THREE.MathUtils.degToRad(45 * 0.5));
    const halfCurFovTan = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
    // Maintain constant apparent subject framing at r * 2.25 baseline distance
    const dist = THREE.MathUtils.clamp((r * 2.25 * halfBaseFovTan) / halfCurFovTan, r * 0.9, r * 5.2);
    const angle = Math.PI * 0.25 + Math.sin(t * Math.PI * 2) * 0.18;
    const elev = cy + r * 0.35 + swing * r * 0.12;

    return {
      position: [cx + Math.cos(angle) * dist, elev, cz + Math.sin(angle) * dist],
      target: [cx, cy, cz],
      up: [0, 1, 0],
      fov: fovDeg,
    };
  }

  if (pathId === 'figure-eight') {
    // Lemniscate of Gerono wrapped in 3D around the subject
    const theta = t * Math.PI * 2;
    const scaleX = r * 2.75;
    const scaleZ = r * 2.05;
    const x = cx + Math.sin(theta) * scaleX;
    const z = cz + Math.sin(theta) * Math.cos(theta) * scaleZ * 1.45 + r * 1.25 * Math.cos(theta);
    const y = cy + r * 0.58 + Math.cos(theta * 2) * r * 0.38;

    _pos.set(x, y, z);
    _target.set(cx, cy + r * 0.05, cz);
    _tangent.subVectors(_target, _pos).normalize();
    _right.crossVectors(_tangent, _worldUp);
    if (_right.lengthSq() > 1e-5) _right.normalize();
    else _right.set(1, 0, 0);
    const bank = Math.sin(theta) * 0.11;
    _up.copy(_worldUp).addScaledVector(_right, bank).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov: 46 + Math.sin(theta * 2) * 4,
    };
  }

  if (pathId === 'birdseye-drop') {
    const eased = smootherstep(t);
    const angle = THREE.MathUtils.lerp(0.2, Math.PI * 1.05, eased);
    // Polar angle from near-zenith (0.08 rad) down to classic eye-level (1.18 rad)
    const polar = THREE.MathUtils.lerp(0.09, 1.22, eased);
    const dist = THREE.MathUtils.lerp(r * 2.95, r * 2.05, eased);
    const horiz = Math.sin(polar) * dist;
    const vert = Math.cos(polar) * dist;

    return {
      position: [
        cx + Math.cos(angle) * horiz,
        cy + vert,
        cz + Math.sin(angle) * horiz,
      ],
      target: [cx, cy + r * 0.08 * eased, cz],
      up: [0, 1, 0],
      fov: THREE.MathUtils.lerp(42, 46, eased),
    };
  }

  if (pathId === 'low-hero') {
    const eased = smootherstep(t);
    const angle = THREE.MathUtils.lerp(-0.95, 1.35, eased);
    const dist = THREE.MathUtils.lerp(r * 2.05, r * 1.72, Math.sin(eased * Math.PI));
    const groundFloor = Math.max(0.18, bounds.min[1] + 0.18);
    const y = THREE.MathUtils.lerp(groundFloor, cy + r * 0.14, eased);

    _pos.set(cx + Math.cos(angle) * dist, y, cz + Math.sin(angle) * dist);
    _target.set(cx, cy + r * 0.28, cz);
    _tangent.subVectors(_target, _pos).normalize();
    _right.crossVectors(_tangent, _worldUp).normalize();
    _up.copy(_worldUp).addScaledVector(_right, -0.09).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov: 38,
    };
  }

  if (pathId === 'pendulum') {
    // Smooth cosine swing back-and-forth across a 150-degree front arc
    const swing = Math.sin(t * Math.PI * 2);
    const angle = Math.PI * 0.35 + swing * (Math.PI * 0.42);
    const dist = r * (2.35 - 0.35 * Math.cos(t * Math.PI * 4));
    const y = cy + r * 0.45 + (1 - Math.abs(swing)) * r * 0.25;

    return {
      position: [cx + Math.cos(angle) * dist, y, cz + Math.sin(angle) * dist],
      target: [cx, cy, cz],
      up: [0, 1, 0],
      fov: 44,
    };
  }

  if (pathId === 'reveal-pan') {
    // Sideways dolly slider truck across front of subject for rich depth parallax
    const eased = smootherstep(t);
    const span = THREE.MathUtils.lerp(-r * 2.35, r * 2.35, eased);
    const forward = r * 2.05 - Math.cos((eased - 0.5) * Math.PI) * r * 0.42;
    const y = cy + r * 0.28 + Math.sin(eased * Math.PI) * r * 0.15;

    return {
      position: [cx + span, y, cz + forward],
      target: [cx + span * 0.14, cy + r * 0.05, cz],
      up: [0, 1, 0],
      fov: 40,
    };
  }

  if (pathId === 'corkscrew') {
    // 2.25-turn descending spiral pulling closer into the core
    const eased = THREE.MathUtils.lerp(t, smootherstep(t), 0.3);
    const angle = 0.4 + eased * Math.PI * 4.5;
    const dist = THREE.MathUtils.lerp(r * 3.4, r * 1.18, eased);
    const y = THREE.MathUtils.lerp(cy + r * 2.15, Math.max(0.32, cy + r * 0.12), eased);

    return {
      position: [cx + Math.cos(angle) * dist, y, cz + Math.sin(angle) * dist],
      target: [cx, cy + (1 - eased) * r * 0.12, cz],
      up: [0, 1, 0],
      fov: THREE.MathUtils.lerp(48, 36, eased),
    };
  }

  if (pathId === 'dutch-orbit') {
    const theta = t * Math.PI * 2 + 0.3;
    const rx = r * 2.55;
    const rz = r * 1.78;
    const x = cx + Math.cos(theta) * rx;
    const z = cz + Math.sin(theta) * rz;
    const y = cy + r * 0.48 + Math.sin(theta * 2) * r * 0.28;

    _pos.set(x, y, z);
    _target.set(cx, cy, cz);
    _tangent.subVectors(_target, _pos).normalize();
    _right.crossVectors(_tangent, _worldUp).normalize();
    // Deliberate 18-degree cinema Dutch angle roll oscillation
    const roll = Math.sin(theta) * 0.32;
    _up.copy(_worldUp).addScaledVector(_right, Math.sin(roll)).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov: 47,
    };
  }

  if (pathId === 'crash-zoom') {
    // Quick snap in [0.15..0.38], hold macro orbit [0.38..0.72], snap out [0.72..0.92]
    let zoomFactor = 0;
    if (t < 0.15) {
      zoomFactor = 0;
    } else if (t < 0.36) {
      zoomFactor = smootherstep((t - 0.15) / 0.21);
    } else if (t < 0.72) {
      zoomFactor = 1;
    } else if (t < 0.92) {
      zoomFactor = 1 - smootherstep((t - 0.72) / 0.2);
    } else {
      zoomFactor = 0;
    }

    const angle = 0.55 + t * Math.PI * 0.75;
    const dist = THREE.MathUtils.lerp(r * 3.85, r * 1.05, zoomFactor);
    const y = cy + THREE.MathUtils.lerp(r * 0.95, r * 0.22, zoomFactor);
    const fov = THREE.MathUtils.lerp(52, 30, zoomFactor);

    return {
      position: [cx + Math.cos(angle) * dist, y, cz + Math.sin(angle) * dist],
      target: [cx, cy + zoomFactor * r * 0.08, cz],
      up: [0, 1, 0],
      fov,
    };
  }

  if (pathId === 'sine-wave') {
    const theta = t * Math.PI * 2 + 0.4;
    const dist = r * (2.18 + 0.18 * Math.cos(theta * 3));
    const y = cy + r * 0.52 + Math.sin(theta * 3) * r * 0.48;

    return {
      position: [cx + Math.cos(theta) * dist, y, cz + Math.sin(theta) * dist],
      target: [cx, cy, cz],
      up: [0, 1, 0],
      fov: 45,
    };
  }

  if (pathId === 'barrel-roll') {
    const theta = t * Math.PI * 2 + 0.25;
    const dist = r * (2.3 - 0.35 * Math.sin(t * Math.PI));
    const y = cy + r * 0.52 + Math.sin(theta) * r * 0.22;

    _pos.set(cx + Math.cos(theta) * dist, y, cz + Math.sin(theta) * dist);
    _target.set(cx, cy, cz);
    _tangent.subVectors(_target, _pos).normalize();
    _right.crossVectors(_tangent, _worldUp);
    if (_right.lengthSq() > 1e-5) _right.normalize();
    else _right.set(1, 0, 0);
    _up.crossVectors(_right, _tangent).normalize();

    const rollAngle = smootherstep(t) * Math.PI * 2;
    _rollQuat.setFromAxisAngle(_tangent, rollAngle);
    _up.applyQuaternion(_rollQuat).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov: 48,
    };
  }

  if (pathId === 'pedestal-rise') {
    const eased = smootherstep(t);
    const groundY = Math.max(0.24, bounds.min[1] + 0.2);
    const topY = cy + r * 2.15;
    const y = THREE.MathUtils.lerp(groundY, topY, eased);
    const dist = THREE.MathUtils.lerp(r * 2.15, r * 2.55, eased);
    const azimuth = 0.55;

    return {
      position: [cx + Math.cos(azimuth) * dist, y, cz + Math.sin(azimuth) * dist],
      target: [cx, THREE.MathUtils.lerp(cy - r * 0.08, cy + r * 0.1, eased), cz],
      up: [0, 1, 0],
      fov: THREE.MathUtils.lerp(42, 48, eased),
    };
  }

  if (pathId === 'macro-skim') {
    const theta = t * Math.PI * 2;
    const dist = r * (1.16 + 0.14 * Math.sin(theta * 2));
    const y = cy + r * 0.12 + Math.sin(theta) * r * 0.28;
    const driftX = Math.cos(theta) * r * 0.18;
    const driftZ = Math.sin(theta) * r * 0.18;

    return {
      position: [cx + Math.cos(theta) * dist, y, cz + Math.sin(theta) * dist],
      target: [cx + driftX, cy + r * 0.08, cz + driftZ],
      up: [0, 1, 0],
      fov: 35,
    };
  }

  if (pathId === 'arch-flyover') {
    // Rainbow arc in the Y-Z plane from front (+Z) straight over the apex (+Y) to back (-Z)
    const eased = smootherstep(t);
    const pitch = THREE.MathUtils.lerp(0.18, Math.PI - 0.18, eased);
    const radius = r * 2.35;
    const y = cy + Math.sin(pitch) * radius;
    const z = cz + Math.cos(pitch) * radius;
    const x = cx + Math.sin(eased * Math.PI) * r * 0.22;

    _pos.set(x, y, z);
    _target.set(cx, cy, cz);
    _tangent.subVectors(_target, _pos).normalize();
    // Use fixed lateral X axis so crossing directly overhead keeps continuous upright orientation
    _up.crossVectors(_lateralAxis, _tangent).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov: 46 + Math.sin(eased * Math.PI) * 6,
    };
  }

  if (pathId === 'cloverleaf') {
    // 4-petal spatial rosette weaving in close 4 times and flaring wide 4 times
    const theta = t * Math.PI * 2;
    const dist = r * (1.95 + 0.92 * Math.cos(theta * 4));
    const y = cy + r * 0.5 + Math.sin(theta * 4) * r * 0.36;

    return {
      position: [cx + Math.cos(theta) * dist, y, cz + Math.sin(theta) * dist],
      target: [cx, cy, cz],
      up: [0, 1, 0],
      fov: 45 - Math.cos(theta * 4) * 5,
    };
  }

  if (pathId === 'push-twist') {
    const eased = smootherstep(t);
    const azimuth = 0.72;
    const dist = THREE.MathUtils.lerp(r * 3.15, r * 1.05, eased);
    const y = cy + THREE.MathUtils.lerp(r * 0.72, r * 0.18, eased);

    _pos.set(cx + Math.cos(azimuth) * dist, y, cz + Math.sin(azimuth) * dist);
    _target.set(cx, cy + eased * r * 0.08, cz);
    _tangent.subVectors(_target, _pos).normalize();
    _right.crossVectors(_tangent, _worldUp).normalize();
    _up.crossVectors(_right, _tangent).normalize();

    const twist = Math.sin(eased * Math.PI) * (Math.PI * 0.42);
    _rollQuat.setFromAxisAngle(_tangent, twist);
    _up.applyQuaternion(_rollQuat).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [_target.x, _target.y, _target.z],
      up: [_up.x, _up.y, _up.z],
      fov: THREE.MathUtils.lerp(50, 32, eased),
    };
  }

  if (pathId === 'whip-pan') {
    // 3 stops across 360 degrees with rapid transitions and brief holds
    const seg = t * 3;
    const idx = Math.floor(seg);
    const local = seg - idx;
    const warped = idx + smootherstep(THREE.MathUtils.clamp((local - 0.2) / 0.6, 0, 1));
    const angle = 0.25 + (warped / 3) * Math.PI * 2;
    const whipEnergy = Math.sin(THREE.MathUtils.clamp((local - 0.2) / 0.6, 0, 1) * Math.PI);
    const dist = r * (2.15 + whipEnergy * 0.45);
    const y = cy + r * 0.42 + Math.sin(angle * 2) * r * 0.18;

    return {
      position: [cx + Math.cos(angle) * dist, y, cz + Math.sin(angle) * dist],
      target: [cx, cy, cz],
      up: [0, 1, 0],
      fov: 44 + whipEnergy * 10,
    };
  }

  if (pathId === 'stadium-pan') {
    const theta = t * Math.PI * 2 - 0.5;
    const dist = r * 3.55;
    const y = Math.max(0.35, bounds.min[1] + r * 0.35);

    return {
      position: [cx + Math.cos(theta) * dist, y, cz + Math.sin(theta) * dist],
      target: [cx, cy + r * 0.22, cz],
      up: [0, 1, 0],
      fov: 54,
    };
  }

  if (pathId === 'spiral-pullout') {
    const eased = smootherstep(t);
    const angle = 0.8 + eased * Math.PI * 3.5;
    const dist = THREE.MathUtils.lerp(r * 0.96, r * 3.7, eased);
    const y = THREE.MathUtils.lerp(cy + r * 0.16, cy + r * 2.1, eased);

    return {
      position: [cx + Math.cos(angle) * dist, y, cz + Math.sin(angle) * dist],
      target: [cx, THREE.MathUtils.lerp(cy + r * 0.12, cy, eased), cz],
      up: [0, 1, 0],
      fov: THREE.MathUtils.lerp(34, 50, eased),
    };
  }

  if (pathId === 'boomerang') {
    const pts = [
      new THREE.Vector3(cx - r * 2.8, cy + r * 0.85, cz + r * 2.1),
      new THREE.Vector3(cx - r * 0.65, cy + r * 0.22, cz + r * 1.15),
      new THREE.Vector3(cx + r * 1.45, cy + r * 0.35, cz + r * 0.35),
      new THREE.Vector3(cx + r * 0.95, cy + r * 0.95, cz + r * 2.1),
      new THREE.Vector3(cx - r * 1.2, cy + r * 0.6, cz + r * 2.55),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    curve.getPointAt(t, _pos);
    curve.getTangentAt(t, _tangent);
    _right.crossVectors(_tangent, _worldUp);
    if (_right.lengthSq() > 1e-5) _right.normalize();
    else _right.set(1, 0, 0);
    const bank = Math.sin(t * Math.PI * 2) * 0.13;
    _up.copy(_worldUp).addScaledVector(_right, bank).normalize();

    return {
      position: [_pos.x, _pos.y, _pos.z],
      target: [cx, cy + r * 0.05, cz],
      up: [_up.x, _up.y, _up.z],
      fov: 45 + Math.sin(t * Math.PI) * 7,
    };
  }

  // 'custom' waypoints path
  if (waypoints.length === 0) {
    return evaluateCameraPath('orbit', t, bounds, [], false);
  }

  if (waypoints.length === 1) {
    const wp = waypoints[0];
    return {
      position: [...wp.position],
      target: [...wp.target],
      up: [0, 1, 0],
      fov: wp.fov,
    };
  }

  const posPts = waypoints.map((w) => new THREE.Vector3(...w.position));
  const targetPts = waypoints.map((w) => new THREE.Vector3(...w.target));

  const closed = loopWaypoints && waypoints.length >= 3;
  const posCurve = new THREE.CatmullRomCurve3(posPts, closed, 'catmullrom', 0.5);
  const targetCurve = new THREE.CatmullRomCurve3(targetPts, closed, 'catmullrom', 0.5);

  const sampleT = closed ? t % 1 : THREE.MathUtils.clamp(t, 0, 1);
  posCurve.getPointAt(sampleT, _pos);
  targetCurve.getPointAt(sampleT, _target);

  // Smooth FOV interpolation across waypoints
  const segCount = closed ? waypoints.length : waypoints.length - 1;
  const scaled = sampleT * segCount;
  const idxA = Math.min(waypoints.length - 1, Math.floor(scaled));
  const idxB = closed ? (idxA + 1) % waypoints.length : Math.min(waypoints.length - 1, idxA + 1);
  const localAlpha = smootherstep(scaled - Math.floor(scaled));
  const fov = THREE.MathUtils.lerp(waypoints[idxA].fov, waypoints[idxB].fov, localAlpha);

  return {
    position: [_pos.x, _pos.y, _pos.z],
    target: [_target.x, _target.y, _target.z],
    up: [0, 1, 0],
    fov,
  };
}

/**
 * Generates sampled 3D curve points for visualizing the active camera trajectory in the viewport.
 */
export function samplePathCurvePoints(
  pathId: CameraPathId,
  bounds: SplatCloudData['bounds'],
  waypoints: CameraWaypoint[],
  loopWaypoints: boolean,
  samples = 72
): THREE.Vector3[] {
  if (pathId === 'custom' && waypoints.length < 2) {
    return waypoints.map((w) => new THREE.Vector3(...w.position));
  }

  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const pose = evaluateCameraPath(pathId, t, bounds, waypoints, loopWaypoints);
    points.push(new THREE.Vector3(...pose.position));
  }
  return points;
}
