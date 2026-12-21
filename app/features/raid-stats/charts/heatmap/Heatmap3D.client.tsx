import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { HiChevronDown, HiOutlineHome, HiOutlineQuestionMarkCircle, HiXMark } from 'react-icons/hi2';
import type * as THREE from 'three';
import { StarRating } from '~/components/student/StarRating';
import { getBackgroundRatingColor } from '~/utils/raid/report';
import { difficultiesInRankRange, raidDifficulties } from './DifficultyNames';
import { gradeTooltipClassName } from './GradeTooltipRows';
import { useCoarsePointer } from './heatmapLayout';
import { barFieldings, formatHeatmapRank, HeatmapBarTooltipContent, HeatmapCellTooltipContent } from './HeatmapCellTooltip';
import type { HeatmapSeries } from './HeatmapChart';

// three.js comes from the CDN at runtime so it stays out of both the server and the client bundle.
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.min.js';
let threePromise: Promise<typeof THREE> | null = null;
function loadThree() {
  threePromise ??= import(/* @vite-ignore */ THREE_URL) as Promise<typeof THREE>;
  // Allow a retry after a failed download
  threePromise.catch(() => {
    threePromise = null;
  });
  return threePromise;
}

const JOYSTICK_RADIUS = 44;
const GRADE_TOGGLE_MS = 280;

// Phones held upright get the view rotated by 90 degrees, since a wide chart needs landscape.
const ROTATE_QUERY = '(orientation: portrait) and (pointer: coarse)';
function subscribeRotate(onChange: () => void) {
  const query = window.matchMedia(ROTATE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

interface Heatmap3DProps {
  chart: HeatmapSeries;
  relative: boolean;
  histogramMode: 'percent' | 'absolute';
  theme: 'light' | 'dark' | null;
  onClose: () => void;
}

/** A heatmap bar, a row of the rank totals chart, or a raid of the pick-rate chart; u/v place the tooltip. */
type Picked = ({ kind: 'cell'; row: number; column: number } | { kind: 'rank'; row: number } | { kind: 'raid'; column: number }) & { grade: number; u: number; v: number };

/** Map a pointer to coordinates inside the (possibly rotated) container. */
function toLocal(event: { clientX: number; clientY: number }, element: HTMLElement, rotated: boolean) {
  const rect = element.getBoundingClientRect();
  // rotate(90deg) turns the container's x axis downward and its y axis leftward on screen
  return rotated ? { u: event.clientY - rect.top, v: rect.right - event.clientX } : { u: event.clientX - rect.left, v: event.clientY - rect.top };
}

/** CSS colors from getBackgroundRatingColor may carry fractional rgb channels, which THREE.Color rejects. */
function toColor(three: typeof THREE, css: string) {
  const channels = css.match(/[\d.]+/g);
  if (css.startsWith('rgb') && channels && channels.length >= 3) {
    return new three.Color(Number(channels[0]) / 255, Number(channels[1]) / 255, Number(channels[2]) / 255);
  }
  return new three.Color(css);
}

// The rank direction always spans this many world units. Bars keep a square footprint; seasons sit far
// enough apart that every season gets its own label (3D space is cheap).
const FLOOR = 100;
const BAR_FILL = 0.9;
const SEASON_SPACING = 2.5;
const RAID_LABEL_HEIGHT = 2.4;
const seasonGapFor = (bins: number) => Math.max((SEASON_SPACING * FLOOR) / bins, RAID_LABEL_HEIGHT * 1.4);
const floorWidthFor = (seasons: number, bins: number) => seasons * seasonGapFor(bins);
// Lucide eye and eye-off strokes on a 24-unit grid (the eye's pupil circle is drawn separately)
const EYE_PATHS = ['M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0'];
const EYE_OFF_PATHS = [
  'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49',
  'M14.084 14.158a3 3 0 0 1-4.242-4.242',
  'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143',
  'm2 2 20 20',
];
const LABEL_FONT = '600 40px Pretendard, system-ui, sans-serif';

function makeLabelTexture(three: typeof THREE, text: string, color: string) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.font = LABEL_FONT;
  canvas.width = Math.ceil(context.measureText(text).width) + 8;
  canvas.height = 52;
  context.font = LABEL_FONT;
  context.fillStyle = color;
  context.textBaseline = 'middle';
  context.fillText(text, 4, canvas.height / 2);
  const texture = new three.CanvasTexture(canvas);
  texture.colorSpace = three.SRGBColorSpace;
  return { texture, aspect: canvas.width / canvas.height };
}

/** Label that always faces the camera. */
function makeLabel(three: typeof THREE, text: string, color: string, height: number) {
  const made = makeLabelTexture(three, text, color);
  if (!made) return null;
  const sprite = new three.Sprite(new three.SpriteMaterial({ map: made.texture, transparent: true, depthWrite: false }));
  sprite.scale.set(height * made.aspect, height, 1);
  return sprite;
}

/** Label lying on the floor with its text running toward the viewer, so neighbours only need its height apart. */
function makeFloorLabel(three: typeof THREE, text: string, color: string, height: number) {
  const made = makeLabelTexture(three, text, color);
  if (!made) return null;
  const width = height * made.aspect;
  const mesh = new three.Mesh(new three.PlaneGeometry(width, height), new three.MeshBasicMaterial({ map: made.texture, transparent: true, depthWrite: false }));
  // Lay flat, then turn so the text's x axis points along +z
  mesh.rotation.order = 'YXZ';
  mesh.rotation.set(-Math.PI / 2, -Math.PI / 2, 0);
  return { mesh, width };
}

function disposeGroup(three: typeof THREE, group: THREE.Group) {
  group.traverse((object) => {
    if (object instanceof three.Mesh) {
      // instanceof widens the generic parameters to any, so restore the default ones
      const mesh = object as THREE.Mesh;
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => {
        if (material instanceof three.MeshBasicMaterial) material.map?.dispose();
        material.dispose();
      });
    } else if (object instanceof three.Sprite) {
      // Sprites share one geometry, so only their own material and texture are released
      object.material.map?.dispose();
      object.material.dispose();
    }
  });
}

export default function Heatmap3D({ chart, relative, histogramMode, theme, onClose }: Heatmap3DProps) {
  const { t } = useTranslation('charts', { keyPrefix: 'heatmap.draw.view3d' });
  const { t: tUi } = useTranslation('ui');
  const { t: tDraw, i18n } = useTranslation('charts', { keyPrefix: 'heatmap.draw' });
  const rotated = useSyncExternalStore(
    subscribeRotate,
    () => window.matchMedia(ROTATE_QUERY).matches,
    () => false,
  );
  const rotatedRef = useRef(rotated);
  useEffect(() => {
    rotatedRef.current = rotated;
  }, [rotated]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [three, setThree] = useState<typeof THREE | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  // Animated weight per grade (1 shown, 0 hidden); toggling eases between them instead of popping
  const weightsRef = useRef(new Map<number, number>());
  // Rewrites bar transforms from the current weights; set by the mesh effect
  const layoutRef = useRef<(() => void) | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  // Raids (columns) hidden by tapping their floor label
  const [hiddenRaids, setHiddenRaids] = useState<ReadonlySet<number>>(new Set());
  const hiddenRaidsRef = useRef(hiddenRaids);
  const columnWeightsRef = useRef(new Map<number, number>());
  // Restyles the raid labels from hiddenRaidsRef; set by the mesh effect
  const raidLabelsRef = useRef<(() => void) | null>(null);
  // The controls guide shows on open and fades after a few seconds; the help button brings it back
  const [helpShownAt, setHelpShownAt] = useState(() => Date.now());
  const [helpVisible, setHelpVisible] = useState(true);
  useEffect(() => {
    setHelpVisible(true);
    const timer = window.setTimeout(() => setHelpVisible(false), 4000);
    return () => window.clearTimeout(timer);
  }, [helpShownAt]);
  const [picked, setPicked] = useState<Picked | null>(null);
  // Grade and label toggles, folded into a menu on touch screens
  const [menuOpen, setMenuOpen] = useState(false);
  // New data can drop the picked bar's row or column, and hidden raids are kept by column, so both reset with it
  const [chartShown, setChartShown] = useState(chart);
  if (chartShown !== chart) {
    setChartShown(chart);
    setPicked(null);
    if (chartShown.x.join('\n') !== chart.x.join('\n')) setHiddenRaids(new Set());
  }
  // Scene objects shared between the setup effect and the mesh effect
  const sceneRef = useRef<{
    scene: THREE.Scene;
    render: () => void;
    meshes: THREE.InstancedMesh[];
    startFlying: () => void;
    clearHighlight: () => void;
    resetView: () => void;
    /** Raid floor labels and their check boxes, which toggle the raid when tapped */
    toggles: THREE.Mesh[];
  } | null>(null);
  // Touch devices get an on-screen joystick for the movement WASD gives on a keyboard
  const coarse = useCoarsePointer();
  // Joystick deflection in [-1, 1]: x is right, y is down (pull back to move backward)
  const joystickRef = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const joystickActive = useRef(false);
  const moveJoystick = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!joystickActive.current) return;
    const pad = event.currentTarget;
    const rect = pad.getBoundingClientRect();
    // Measure from the pad centre, through the same rotation as the canvas
    const centre = toLocal({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }, pad, rotatedRef.current);
    const local = toLocal(event, pad, rotatedRef.current);
    let x = local.u - centre.u;
    let y = local.v - centre.v;
    const length = Math.hypot(x, y);
    if (length > JOYSTICK_RADIUS) {
      x = (x / length) * JOYSTICK_RADIUS;
      y = (y / length) * JOYSTICK_RADIUS;
    }
    setKnob({ x, y });
    joystickRef.current = { x: x / JOYSTICK_RADIUS, y: y / JOYSTICK_RADIUS };
    sceneRef.current?.startFlying();
  };
  const releaseJoystick = () => {
    joystickActive.current = false;
    joystickRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  };
  const dark = theme === 'dark';
  const darkRef = useRef(dark);
  useEffect(() => {
    darkRef.current = dark;
  }, [dark]);
  // The highlight follows the tooltip: whenever the details close, the bar returns to normal
  useEffect(() => {
    if (!picked) sceneRef.current?.clearHighlight();
  }, [picked]);
  const nx = chart.x.length;
  const ny = chart.y.length;

  // Per selected grade and cell, the share of the cell value: the heatmap value split by fielding counts
  const layers = useMemo(() => {
    const counts = new Map(chart.breakdowns.map(({ grade, counts }) => [grade, counts]));
    const grades = chart.bars.map(({ grade }) => grade);
    return grades.map((grade) => {
      const heights = new Float32Array(nx * ny);
      for (let row = 0; row < ny; row++) {
        for (let column = 0; column < nx; column++) {
          const value = chart.z[row][column];
          if (!value) continue;
          const selectedSum = grades.reduce((sum, g) => sum + (counts.get(g)?.[row][column] ?? 0), 0);
          if (selectedSum > 0) heights[row * nx + column] = (value * (counts.get(grade)?.[row][column] ?? 0)) / selectedSum;
        }
      }
      return { grade, heights };
    });
  }, [chart, nx, ny]);

  useEffect(() => {
    let cancelled = false;
    loadThree().then(
      (module) => {
        if (!cancelled) setThree(module);
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  // Renderer, camera and controls
  useEffect(() => {
    const container = containerRef.current;
    if (!three || !container) return;
    const renderer = new three.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new three.Scene();
    scene.add(new three.HemisphereLight(0xffffff, 0x777777, 2.2));
    const sun = new three.DirectionalLight(0xffffff, 1.6);
    sun.position.set(0.6, 1, 0.4);
    scene.add(sun);

    const size = Math.max(floorWidthFor(nx, ny), FLOOR);
    // Near plane well above 0: depth precision over the long floor is what keeps the flat charts from flickering
    const camera = new three.PerspectiveCamera(45, 1, 1, size * 20);
    // Start close to the newest seasons (the right end); the whole span is reachable with WASD or the joystick
    const initialTarget = new three.Vector3(Math.max(0, size / 2 - FLOOR * 0.75), 0, 0);
    const initialOrbit = { theta: -0.5, phi: 0.95, radius: FLOOR * 1.5 };
    const target = initialTarget.clone();
    const orbit = { ...initialOrbit };
    let frame = 0;
    const render = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        renderer.render(scene, camera);
      });
    };
    const placeCamera = () => {
      const { theta, phi, radius } = orbit;
      camera.position.set(target.x + radius * Math.sin(phi) * Math.sin(theta), target.y + radius * Math.cos(phi), target.z + radius * Math.sin(phi) * Math.cos(theta));
      camera.lookAt(target);
      render();
    };
    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      render();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    placeCamera();

    // Orbit controls written here because they must read pointer positions through the 90 degree rotation
    const pointers = new Map<number, { u: number; v: number }>();
    let travel = 0;
    const rotate = (du: number, dv: number) => {
      orbit.theta -= du * 0.006;
      orbit.phi = Math.min(Math.max(orbit.phi - dv * 0.006, 0.05), Math.PI / 2 - 0.02);
    };
    const pan = (du: number, dv: number) => {
      const scale = (orbit.radius * 1.2) / container.clientHeight;
      const right = new three.Vector3(Math.cos(orbit.theta), 0, -Math.sin(orbit.theta));
      const forward = new three.Vector3(-Math.sin(orbit.theta), 0, -Math.cos(orbit.theta));
      target.addScaledVector(right, -du * scale).addScaledVector(forward, dv * scale);
    };
    const zoom = (factor: number) => {
      orbit.radius = Math.min(Math.max(orbit.radius * factor, 4), size * 4);
    };
    // Hover/tap highlight: a translucent shell and an outline drawn over the picked instance
    const unitBox = new three.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const shell = new three.Mesh(unitBox, new three.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }));
    const outline = new three.LineSegments(new three.EdgesGeometry(unitBox), new three.LineBasicMaterial({ color: 0xffffff }));
    for (const object of [shell, outline]) {
      object.matrixAutoUpdate = false;
      object.visible = false;
      object.renderOrder = 1;
      scene.add(object);
    }
    const instanceMatrix = new three.Matrix4();
    const highlight = (mesh: THREE.InstancedMesh, instanceId: number) => {
      mesh.getMatrixAt(instanceId, instanceMatrix);
      // Grow slightly so the shell does not z-fight with the bar
      const grown = instanceMatrix.clone().multiply(new three.Matrix4().makeScale(1.04, 1.02, 1.04));
      shell.matrix.copy(grown);
      outline.matrix.copy(grown);
      outline.material.color.set(darkRef.current ? 0xffffff : 0x171717);
      shell.visible = true;
      outline.visible = true;
      render();
    };
    const clearHighlight = () => {
      if (!shell.visible) return;
      shell.visible = false;
      outline.visible = false;
      render();
    };

    /** Hover (tap false) shows details; a tap also toggles a raid when its label is hit. */
    const pick = (u: number, v: number, tap: boolean) => {
      const meshes = sceneRef.current?.meshes ?? [];
      const raycaster = new three.Raycaster();
      raycaster.setFromCamera(new three.Vector2((u / container.clientWidth) * 2 - 1, -(v / container.clientHeight) * 2 + 1), camera);
      const hit = raycaster.intersectObjects(
        meshes.filter((mesh) => mesh.visible),
        false,
      )[0];
      const toggleHit = raycaster.intersectObjects(sceneRef.current?.toggles ?? [], false)[0];
      if (toggleHit && (!hit || toggleHit.distance < hit.distance)) {
        renderer.domElement.style.cursor = 'pointer';
        setPicked(null);
        clearHighlight();
        if (tap) {
          const { column } = toggleHit.object.userData as { column: number };
          setHiddenRaids((previous) => {
            const next = new Set(previous);
            if (next.has(column)) next.delete(column);
            else next.add(column);
            return next;
          });
        }
        return;
      }
      renderer.domElement.style.cursor = '';
      if (!hit || hit.instanceId === undefined) {
        setPicked(null);
        clearHighlight();
        return;
      }
      // Look the hit up in the typed list rather than casting the raycast result
      const hitMesh = meshes.find((mesh) => mesh === hit.object);
      if (hitMesh) highlight(hitMesh, hit.instanceId);
      const { cells, rows, columns, grade } = hit.object.userData as { cells?: Uint32Array; rows?: Uint32Array; columns?: Uint32Array; grade: number };
      if (rows) {
        setPicked({ kind: 'rank', row: rows[hit.instanceId], grade, u, v });
        return;
      }
      if (columns) {
        setPicked({ kind: 'raid', column: columns[hit.instanceId], grade, u, v });
        return;
      }
      if (!cells) return;
      const cell = cells[hit.instanceId];
      setPicked({ kind: 'cell', row: Math.floor(cell / nx), column: cell % nx, grade, u, v });
    };

    // Keyboard flight: WASD moves along the ground relative to the view, Q/E and the arrows turn, R/F raise
    // and lower. The touch joystick feeds the same loop.
    const keys = new Set<string>();
    let keyFrame = 0;
    let lastTime = 0;
    const flyKeys = new Set(['w', 'a', 's', 'd', 'q', 'e', 'r', 'f', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown']);
    const fly = (time: number) => {
      const seconds = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
      lastTime = time;
      const step = orbit.radius * 0.7 * seconds;
      const forward = new three.Vector3(-Math.sin(orbit.theta), 0, -Math.cos(orbit.theta));
      const right = new three.Vector3(Math.cos(orbit.theta), 0, -Math.sin(orbit.theta));
      if (keys.has('w')) target.addScaledVector(forward, step);
      if (keys.has('s')) target.addScaledVector(forward, -step);
      if (keys.has('d')) target.addScaledVector(right, step);
      if (keys.has('a')) target.addScaledVector(right, -step);
      const stick = joystickRef.current;
      target.addScaledVector(forward, -stick.y * step).addScaledVector(right, stick.x * step);
      // Height changes twice as fast as ground movement
      if (keys.has('r')) target.y += step * 2;
      if (keys.has('f')) target.y = Math.max(0, target.y - step * 2);
      if (keys.has('q') || keys.has('arrowleft')) rotate(-400 * seconds, 0);
      if (keys.has('e') || keys.has('arrowright')) rotate(400 * seconds, 0);
      if (keys.has('arrowup')) rotate(0, -250 * seconds);
      if (keys.has('arrowdown')) rotate(0, 250 * seconds);
      placeCamera();
      const moving = keys.size > 0 || stick.x !== 0 || stick.y !== 0;
      keyFrame = moving ? requestAnimationFrame(fly) : 0;
    };
    const startFlying = () => {
      if (keyFrame) return;
      lastTime = 0;
      keyFrame = requestAnimationFrame(fly);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!flyKeys.has(key) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      keys.add(key);
      setPicked(null);
      startFlying();
    };
    const onKeyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    const onBlur = () => keys.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const canvas = renderer.domElement;
    const onPointerDown = (event: PointerEvent) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, toLocal(event, container, rotatedRef.current));
      travel = 0;
    };
    const onPointerMove = (event: PointerEvent) => {
      const local = toLocal(event, container, rotatedRef.current);
      const previous = pointers.get(event.pointerId);
      if (!previous) {
        if (event.pointerType === 'mouse') pick(local.u, local.v, false);
        return;
      }
      const du = local.u - previous.u;
      const dv = local.v - previous.v;
      travel += Math.abs(du) + Math.abs(dv);
      if (pointers.size === 2) {
        const [other] = [...pointers].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
        const before = Math.hypot(previous.u - other.u, previous.v - other.v);
        const after = Math.hypot(local.u - other.u, local.v - other.v);
        if (before > 0 && after > 0) zoom(before / after);
        pan(du / 2, dv / 2);
      } else if (event.buttons === 2 || event.buttons === 4 || event.shiftKey) {
        pan(du, dv);
      } else {
        rotate(du, dv);
      }
      pointers.set(event.pointerId, local);
      if (travel > 6) setPicked(null);
      placeCamera();
    };
    const onPointerUp = (event: PointerEvent) => {
      const local = toLocal(event, container, rotatedRef.current);
      // A short press without dragging is a tap that selects a bar
      if (pointers.size === 1 && travel <= 6) pick(local.u, local.v, true);
      pointers.delete(event.pointerId);
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(Math.exp(event.deltaY * 0.0012));
      placeCamera();
    };
    const onContextMenu = (event: Event) => event.preventDefault();
    // Touch pointers also "leave" right after lifting, which must not clear a tapped bar's details
    const onLeave = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && pointers.size === 0) setPicked(null);
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    const resetView = () => {
      target.copy(initialTarget);
      Object.assign(orbit, initialOrbit);
      placeCamera();
    };
    sceneRef.current = { scene, render, meshes: [], startFlying, clearHighlight, resetView, toggles: [] };

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(keyFrame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      sceneRef.current = null;
      unitBox.dispose();
      outline.geometry.dispose();
      shell.material.dispose();
      outline.material.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [three, nx, ny]);

  // Bars, floor and labels; rebuilt when the data or the theme change. Hiding a grade only animates weights.
  useEffect(() => {
    const state = sceneRef.current;
    if (!three || !state) return;
    const group = new three.Group();
    const textColor = dark ? '#d4d4d4' : '#404040';
    state.scene.background = new three.Color(dark ? '#0a0a0a' : '#fafafa');
    const weightOf = (grade: number) => weightsRef.current.get(grade) ?? 1;
    const columnWeightOf = (column: number) => columnWeightsRef.current.get(column) ?? 1;

    const floorWidth = floorWidthFor(nx, ny);
    const cellWidth = floorWidth / nx;
    const cellDepth = FLOOR / ny;
    const columnX = (column: number) => (column + 0.5) * cellWidth - floorWidth / 2;
    // Columns run left to right in time; rank 1 sits at the back
    const rowZ = (row: number) => FLOOR / 2 - (row + 0.5) * cellDepth;
    // The rank totals chart lies flat on the floor to the right of the bars
    const rankChartStart = floorWidth / 2 + 4;
    const rankChartLength = FLOOR * 0.6;
    // The pick rates by raid lie flat behind rank 1, one strip per raid, like the bars above the 2D heatmap
    const raidChartStart = -FLOOR / 2 - 4;
    const raidChartLength = FLOOR * 0.4;
    const raidStripWidth = cellWidth * 0.6;

    const geometry = new three.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const material = (grade: number) => new three.MeshLambertMaterial({ color: toColor(three, getBackgroundRatingColor(grade, theme)) });
    const meshes: THREE.InstancedMesh[] = [];

    const barLayers = layers.flatMap(({ grade, heights }) => {
      const cells: number[] = [];
      for (let cell = 0; cell < heights.length; cell++) {
        if (heights[cell] > 0) cells.push(cell);
      }
      if (cells.length === 0) return [];
      const mesh = new three.InstancedMesh(geometry, material(grade), cells.length);
      mesh.userData = { cells: Uint32Array.from(cells), grade };
      meshes.push(mesh);
      group.add(mesh);
      return [{ grade, heights, cells, mesh }];
    });
    const raidLayers = chart.bars.flatMap(({ grade, top }) => {
      const columns: number[] = [];
      for (let column = 0; column < nx; column++) {
        if ((top[column] ?? 0) > 0) columns.push(column);
      }
      if (columns.length === 0) return [];
      const mesh = new three.InstancedMesh(geometry, material(grade), columns.length);
      mesh.userData = { columns: Uint32Array.from(columns), grade };
      meshes.push(mesh);
      group.add(mesh);
      return [{ grade, top, columns, mesh }];
    });
    const rankLayers = chart.bars.flatMap(({ grade, right }) => {
      const rows: number[] = [];
      for (let row = 0; row < ny; row++) {
        if ((right[row] ?? 0) > 0) rows.push(row);
      }
      if (rows.length === 0) return [];
      const mesh = new three.InstancedMesh(geometry, material(grade), rows.length);
      mesh.userData = { rows: Uint32Array.from(rows), grade };
      meshes.push(mesh);
      group.add(mesh);
      return [{ grade, right, rows, mesh }];
    });

    const matrix = new three.Matrix4();
    const totals = new Float32Array(nx * ny);
    const base = new Float32Array(nx * ny);
    const rowTotals = new Float32Array(ny);
    const rowStart = new Float32Array(ny);
    const raidTotals = new Float32Array(nx);
    const raidStart = new Float32Array(nx);
    const layout = () => {
      // Heights are rescaled to the tallest visible stack, so the chart keeps its size as grades come and go
      totals.fill(0);
      for (const { grade, heights, cells } of barLayers) {
        const weight = weightOf(grade);
        if (weight > 0) for (const cell of cells) totals[cell] += heights[cell] * weight * columnWeightOf(cell % nx);
      }
      let maxTotal = 0;
      for (const total of totals) maxTotal = Math.max(maxTotal, total);
      const scale = maxTotal > 0 ? (FLOOR * 0.4) / maxTotal : 0;
      base.fill(0);
      for (const { grade, heights, cells, mesh } of barLayers) {
        const weight = weightOf(grade);
        mesh.visible = weight > 0;
        if (!mesh.visible) continue;
        cells.forEach((cell, index) => {
          const height = heights[cell] * weight * columnWeightOf(cell % nx) * scale;
          matrix.makeScale(cellDepth * BAR_FILL, height, cellDepth * BAR_FILL).setPosition(columnX(cell % nx), base[cell], rowZ(Math.floor(cell / nx)));
          mesh.setMatrixAt(index, matrix);
          base[cell] += height;
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }

      raidTotals.fill(0);
      for (const { grade, top, columns } of raidLayers) {
        const weight = weightOf(grade);
        if (weight > 0) for (const column of columns) raidTotals[column] += (top[column] ?? 0) * weight * columnWeightOf(column);
      }
      let maxRaidTotal = 0;
      for (const total of raidTotals) maxRaidTotal = Math.max(maxRaidTotal, total);
      raidStart.fill(0);
      for (const { grade, top, columns, mesh } of raidLayers) {
        const weight = weightOf(grade);
        mesh.visible = weight > 0 && maxRaidTotal > 0;
        if (!mesh.visible) continue;
        columns.forEach((column, index) => {
          const length = (((top[column] ?? 0) * weight * columnWeightOf(column)) / maxRaidTotal) * raidChartLength;
          matrix.makeScale(raidStripWidth, 0.05, length).setPosition(columnX(column), 0.02, raidChartStart - raidStart[column] - length / 2);
          mesh.setMatrixAt(index, matrix);
          raidStart[column] += length;
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }

      rowTotals.fill(0);
      for (const { grade, right, rows } of rankLayers) {
        const weight = weightOf(grade);
        if (weight > 0) for (const row of rows) rowTotals[row] += (right[row] ?? 0) * weight;
      }
      let maxRowTotal = 0;
      for (const total of rowTotals) maxRowTotal = Math.max(maxRowTotal, total);
      rowStart.fill(0);
      for (const { grade, right, rows, mesh } of rankLayers) {
        const weight = weightOf(grade);
        mesh.visible = weight > 0 && maxRowTotal > 0;
        if (!mesh.visible) continue;
        rows.forEach((row, index) => {
          const length = (((right[row] ?? 0) * weight) / maxRowTotal) * rankChartLength;
          matrix.makeScale(length, 0.05, cellDepth * BAR_FILL).setPosition(rankChartStart + rowStart[row] + length / 2, 0.02, rowZ(row));
          mesh.setMatrixAt(index, matrix);
          rowStart[row] += length;
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    };

    // Floors are pushed back in depth so the flat strips lying on them never fight with them
    const floorMaterial = () => new three.MeshBasicMaterial({ color: dark ? '#262626' : '#e5e5e5', polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    const floor = new three.Mesh(new three.PlaneGeometry(floorWidth + 2, FLOOR + 2), floorMaterial());
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    group.add(floor);

    if (raidLayers.length > 0) {
      const raidFloor = new three.Mesh(new three.PlaneGeometry(floorWidth + 2, raidChartLength + 2), floorMaterial());
      raidFloor.rotation.x = -Math.PI / 2;
      raidFloor.position.set(0, -0.01, raidChartStart - raidChartLength / 2);
      group.add(raidFloor);
      const title = makeLabel(three, t('raidChart'), textColor, RAID_LABEL_HEIGHT);
      if (title) {
        title.position.set(-floorWidth / 2 - 2 - title.scale.x / 2, 0.2, raidChartStart - raidChartLength / 2);
        group.add(title);
      }
    }

    if (rankLayers.length > 0) {
      const rankFloor = new three.Mesh(new three.PlaneGeometry(rankChartLength + 2, FLOOR + 2), floorMaterial());
      rankFloor.rotation.x = -Math.PI / 2;
      rankFloor.position.set(rankChartStart + rankChartLength / 2, -0.01, 0);
      group.add(rankFloor);
      const title = makeLabel(three, tDraw('rankChartStyle.title'), textColor, RAID_LABEL_HEIGHT);
      if (title) {
        title.position.set(rankChartStart + rankChartLength / 2, 0.2, -FLOOR / 2 - 3);
        group.add(title);
      }
    }

    // Eye / crossed-out eye faces for the raid labels (Lucide paths), shared by every label and swapped when a raid is toggled
    const makeEyeTexture = (shown: boolean) => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext('2d');
      if (context) {
        context.scale(64 / 24, 64 / 24);
        context.lineWidth = 2;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.strokeStyle = textColor;
        const paths = shown ? EYE_PATHS : EYE_OFF_PATHS;
        for (const d of paths) context.stroke(new Path2D(d));
        if (shown) {
          context.beginPath();
          context.arc(12, 12, 3, 0, Math.PI * 2);
          context.stroke();
        }
      }
      const texture = new three.CanvasTexture(canvas);
      texture.colorSpace = three.SRGBColorSpace;
      return texture;
    };
    const shownTexture = makeEyeTexture(true);
    const hiddenTexture = makeEyeTexture(false);
    const toggles: THREE.Mesh[] = [];
    const raidToggles: { column: number; label: THREE.MeshBasicMaterial; box: THREE.MeshBasicMaterial }[] = [];
    const applyRaidLabels = () => {
      for (const { column, label, box } of raidToggles) {
        const off = hiddenRaidsRef.current.has(column);
        label.opacity = off ? 0.35 : 1;
        box.map = off ? hiddenTexture : shownTexture;
        box.needsUpdate = true;
      }
    };

    if (showLabels) {
      // Every season is labelled; the season spacing guarantees the room
      // An eye before each raid label; tapping either hides or shows that raid
      const boxSize = RAID_LABEL_HEIGHT * 0.8;
      for (let column = 0; column < nx; column++) {
        const label = makeFloorLabel(three, chart.raidLabels[column], textColor, RAID_LABEL_HEIGHT);
        if (!label) continue;
        const box = new three.Mesh(new three.PlaneGeometry(boxSize, boxSize), new three.MeshBasicMaterial({ map: shownTexture, transparent: true, depthWrite: false }));
        box.rotation.x = -Math.PI / 2;
        box.position.set(columnX(column), 0.02, FLOOR / 2 + 1.5 + boxSize / 2);
        label.mesh.position.set(columnX(column), 0.02, FLOOR / 2 + 1.5 + boxSize + 0.6 + label.width / 2);
        box.userData = { column };
        label.mesh.userData = { column };
        raidToggles.push({ column, label: label.mesh.material, box: box.material });
        toggles.push(box, label.mesh);
        group.add(box, label.mesh);
      }
      const ranks = new Intl.NumberFormat(i18n.language);
      const rowStep = Math.max(1, Math.ceil((RAID_LABEL_HEIGHT * 1.8) / cellDepth));
      for (let row = ny - 1; row >= 0; row -= rowStep) {
        const label = makeLabel(three, formatHeatmapRank(chart.y[row], ranks), textColor, RAID_LABEL_HEIGHT);
        if (!label) continue;
        label.position.set(-floorWidth / 2 - 1.5 - label.scale.x / 2, 0.2, rowZ(row));
        group.add(label);
      }
    }

    applyRaidLabels();
    layout();
    state.scene.add(group);
    state.meshes = meshes;
    state.toggles = toggles;
    layoutRef.current = layout;
    raidLabelsRef.current = applyRaidLabels;
    state.render();
    return () => {
      layoutRef.current = null;
      raidLabelsRef.current = null;
      state.toggles = [];
      shownTexture.dispose();
      hiddenTexture.dispose();
      state.scene.remove(group);
      disposeGroup(three, group);
      state.meshes = [];
    };
  }, [three, layers, showLabels, dark, theme, chart, nx, ny, t, tDraw, i18n.language]);

  // Ease grade and raid weights toward shown/hidden; stacks above a toggled grade slide down or up with it
  useEffect(() => {
    hiddenRaidsRef.current = hiddenRaids;
    raidLabelsRef.current?.();
    const targets = [
      ...chart.bars.map(({ grade }) => ({ weights: weightsRef.current, key: grade, end: hidden.has(grade) ? 0 : 1 })),
      ...Array.from({ length: nx }, (_, column) => ({ weights: columnWeightsRef.current, key: column, end: hiddenRaids.has(column) ? 0 : 1 })),
    ];
    const from = targets.map((target) => ({ ...target, start: target.weights.get(target.key) ?? 1 }));
    if (from.every(({ start, end }) => start === end)) {
      sceneRef.current?.render();
      return;
    }
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : GRADE_TOGGLE_MS;
    const startedAt = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = duration > 0 ? Math.min(1, (now - startedAt) / duration) : 1;
      const eased = 1 - (1 - progress) ** 3;
      for (const { weights, key, start, end } of from) weights.set(key, start + (end - start) * eased);
      layoutRef.current?.();
      sceneRef.current?.render();
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [hidden, hiddenRaids, chart.bars, nx]);

  const toggleGrade = (grade: number) => {
    setPicked(null);
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(grade)) next.delete(grade);
      else next.add(grade);
      return next;
    });
  };

  const percent = histogramMode === 'percent';
  const tooltipBody = (() => {
    if (!picked) return null;
    if (picked.kind === 'rank') {
      return (
        <HeatmapBarTooltipContent
          title={`${tDraw('rank')} ${formatHeatmapRank(chart.y[picked.row], new Intl.NumberFormat(i18n.language))}`}
          percentUnit={percent}
          totalLabel={tDraw(percent ? 'selectedGradeShare' : 'totalCount')}
          values={chart.bars.map(({ grade, right }) => ({ grade, value: right[picked.row] ?? 0 }))}
          activeGrade={picked.grade}
          fieldings={barFieldings(
            chart.breakdowns,
            chart.bars.map(({ grade }) => grade),
            'right',
            picked.row,
          )}
        />
      );
    }
    if (picked.kind === 'raid') {
      return (
        <HeatmapBarTooltipContent
          title={chart.raidLabels[picked.column] ?? ''}
          difficulties={raidDifficulties(chart.raidCnts[picked.column], chart.includedDifficulties)}
          percentUnit
          totalLabel={tDraw(percent ? 'selectedGradeShare' : 'selectedUsage')}
          values={chart.bars.map(({ grade, top }) => ({ grade, value: top[picked.column] ?? 0 }))}
          activeGrade={picked.grade}
          fieldings={barFieldings(
            chart.breakdowns,
            chart.bars.map(({ grade }) => grade),
            'top',
            picked.column,
          )}
        />
      );
    }
    const value = chart.z[picked.row]?.[picked.column];
    if (value == null) return null;
    return (
      <HeatmapCellTooltipContent
        raid={chart.raidLabels[picked.column]}
        rank={chart.y[picked.row]}
        value={value}
        relative={relative}
        breakdown={chart.breakdowns.map(({ grade, counts }) => ({ grade, count: counts[picked.row]?.[picked.column] ?? 0 }))}
        selectedGrades={chart.bars.map(({ grade }) => grade)}
        difficulties={difficultiesInRankRange(chart.raidCnts[picked.column], chart.y[picked.row], chart.includedDifficulties)}
        activeGrade={picked.grade}
      />
    );
  })();
  const tooltip = picked && tooltipBody && (
    <div
      role="tooltip"
      className={`pointer-events-none absolute z-10 ${gradeTooltipClassName}`}
      ref={(element) => {
        const container = containerRef.current;
        if (!element || !container) return;
        const left = Math.min(picked.u + 12, container.clientWidth - element.offsetWidth - 4);
        const top = picked.v + 12 + element.offsetHeight <= container.clientHeight ? picked.v + 12 : Math.max(4, picked.v - element.offsetHeight - 12);
        element.style.left = `${Math.max(4, left)}px`;
        element.style.top = `${top}px`;
      }}
    >
      {tooltipBody}
    </div>
  );

  const gradeToggles = (className: string) => (
    <div className={className} role="group" aria-label={t('layers')}>
      {layers.map(({ grade }) => (
        <label key={grade} className="inline-flex h-8 cursor-pointer items-center gap-1 rounded px-1.5 hover:bg-neutral-200 dark:hover:bg-neutral-800">
          <input type="checkbox" className="h-4 w-4" checked={!hidden.has(grade)} onChange={() => toggleGrade(grade)} />
          <span className={`transition-opacity ${hidden.has(grade) ? 'opacity-40' : ''}`}>
            <StarRating n={grade} size={20} />
          </span>
        </label>
      ))}
    </div>
  );
  const axisToggle = (
    <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded px-1.5 text-sm hover:bg-neutral-200 dark:hover:bg-neutral-800">
      <input type="checkbox" className="h-4 w-4" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} />
      {t('axisLabels')}
    </label>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('title')} className="fixed inset-0 z-300 bg-neutral-50 dark:bg-neutral-950">
      <div
        className="absolute left-0 top-0 flex flex-col"
        style={rotated ? { width: '100dvh', height: '100dvw', transformOrigin: 'top left', transform: 'translateX(100dvw) rotate(90deg)' } : { width: '100%', height: '100%' }}
      >
        {/* Close and help stay pinned to the top-right corner; only the filters wrap */}
        <div className="flex items-start gap-2 border-b border-neutral-200 px-3 py-1.5 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-sm font-semibold">{t('title')}</span>
            {coarse ? (
              // Phones have no room for every toggle in the bar; they open from a menu instead
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 px-2 text-sm dark:border-neutral-700"
                >
                  {t('layers')}
                  <span className="tabular-nums text-neutral-500 dark:text-neutral-400">
                    {layers.length - hidden.size}/{layers.length}
                  </span>
                  <HiChevronDown aria-hidden className={`h-4 w-4 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
                </button>
                {menuOpen && (
                  <>
                    <div aria-hidden className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
                    <div className="absolute left-0 top-full z-30 mt-1 w-max rounded-md border border-neutral-300 bg-white p-1.5 dark:border-neutral-700 dark:bg-neutral-900">
                      {gradeToggles('grid grid-cols-4 gap-1')}
                      <div className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-700">{axisToggle}</div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                {gradeToggles('flex flex-wrap items-center gap-1')}
                {axisToggle}
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setPicked(null);
              sceneRef.current?.resetView();
            }}
            title={t('resetView')}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded px-1.5 text-sm text-neutral-700 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            <HiOutlineHome aria-hidden className="h-4 w-4" />
            {/* Icon only on phones, where the bar is short of room */}
            {coarse ? <span className="sr-only">{t('resetView')}</span> : t('resetView')}
          </button>
          <button
            type="button"
            onClick={() => setHelpShownAt(Date.now())}
            aria-label={t('help')}
            title={t('help')}
            className="shrink-0 rounded p-1 text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            <HiOutlineQuestionMarkCircle className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-ba-btn-gray px-2.5 py-1 font-semibold text-neutral-800 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-600"
          >
            <HiXMark aria-hidden className="h-4 w-4" />
            {tUi('close')}
          </button>
        </div>
        <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden">
          {!three && <p className="absolute inset-0 grid place-items-center text-sm text-neutral-500 dark:text-neutral-400">{t(loadFailed ? 'loadFailed' : 'loading')}</p>}
          {tooltip}
          {coarse && three && (
            <div
              role="presentation"
              className="absolute bottom-4 left-4 z-10 grid h-28 w-28 touch-none place-items-center rounded-full border border-neutral-300 bg-white/50 dark:border-neutral-600 dark:bg-neutral-800/50"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                joystickActive.current = true;
                setPicked(null);
                moveJoystick(event);
              }}
              onPointerMove={moveJoystick}
              onPointerUp={releaseJoystick}
              onPointerCancel={releaseJoystick}
            >
              <div
                aria-hidden
                className="h-12 w-12 rounded-full border border-neutral-400 bg-neutral-200 dark:border-neutral-500 dark:bg-neutral-700"
                style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
              />
            </div>
          )}
          <div
            aria-live="polite"
            className={`pointer-events-none absolute left-1/2 top-3 z-20 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-md border border-neutral-300 bg-white/90 px-3 py-2 text-xs text-neutral-700 transition-opacity duration-500 dark:border-neutral-600 dark:bg-neutral-800/95 dark:text-neutral-200 ${helpVisible ? 'opacity-100' : 'opacity-0'}`}
          >
            <ul className="space-y-0.5">
              {t('hint')
                .split(' · ')
                .map((line) => (
                  <li key={line}>{line}</li>
                ))}
            </ul>
            <p className="mt-1.5 border-t border-neutral-200 pt-1.5 font-semibold dark:border-neutral-700">{t('exitHint')}</p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
