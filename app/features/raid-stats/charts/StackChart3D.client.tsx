import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Trans, useTranslation } from 'react-i18next';
import { HiChevronDown, HiOutlineHome, HiOutlineQuestionMarkCircle, HiXMark } from 'react-icons/hi2';
import type * as THREE from 'three';
import { StarRating } from '~/components/student/StarRating';
import { Button } from '~/components/ui/Button';
import { Checkbox } from '~/components/ui/Checkbox';
import { IconButton } from '~/components/ui/IconButton';
import { Kbd } from '~/components/ui/Kbd';
import TooltipSlider from '~/components/ui/TooltipSlider';
import 'rc-slider/assets/index.css';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { useOutsideClick } from '~/hooks/useOutsideClick';
import { getBackgroundRatingColor } from '~/utils/raid/report';
import { gradeTooltipClassName } from './heatmap/GradeTooltipRows';
import { useCoarsePointer } from './heatmap/heatmapLayout';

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

/** Bars of one grade. A cell sits at `row * columns + column`; layers stack in the order given. */
export interface Stack3DLayer {
  grade: number;
  heights: Float32Array;
  /** Drawn flat behind the bars, one strip per column */
  columnTotals: ArrayLike<number>;
  /** Drawn flat to the right of the bars, one strip per row */
  rowTotals: ArrayLike<number>;
}

/** The bar under the pointer: a cell, or a column's or row's total. */
export type Stack3DBar = ({ kind: 'cell'; row: number; column: number } | { kind: 'row'; row: number } | { kind: 'column'; column: number }) & { grade: number };

interface StackChart3DProps {
  /** Must be memoized: a new array rebuilds the bars */
  layers: Stack3DLayer[];
  /** Left to right. Tapping a label hides or shows its column. */
  columnLabels: string[];
  /** Standing in front of each column, above its label; null while they load. Leave out for columns without pictures. */
  columnImages?: readonly (HTMLCanvasElement | null)[] | null;
  /** Front to back */
  rowLabels: string[];
  /** Depth of each row relative to a full one; every row is a full one by default. Must be memoized. */
  rowWeights?: readonly number[];
  columnTotalsTitle: string;
  rowTotalsTitle: string;
  /** Last line of the controls guide: what tapping a column label does */
  columnHint: string;
  /** The end of the columns the camera starts at */
  startAt: 'left' | 'right';
  theme: 'light' | 'dark' | null;
  renderTooltip: (bar: Stack3DBar) => ReactNode;
  onClose: () => void;
}

/** u/v place the tooltip. */
type Picked = Stack3DBar & { u: number; v: number };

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

// The rows span this many world units, or less when there are few of them. Bars keep a square footprint; columns sit
// far enough apart that every column gets its own label (3D space is cheap).
const FLOOR = 100;
const MAX_CELL_DEPTH = 5;
const BAR_FILL = 0.9;
const COLUMN_SPACING = 2.5;
const LABEL_HEIGHT = 2.4;
const MAX_IMAGE_SIZE = 7;
// Depth bias toward the camera: each layer over the one below it, and the highlight over every layer
const LAYER_DEPTH_UNITS = -2;
const SHELL_DEPTH_UNITS = -64;
// three.js layer of the bars that can be picked but are not drawn
const PICK_LAYER = 1;
// `rows` counts full rows, so a row of weight 1/3 adds a third
const cellDepthFor = (rows: number) => Math.min(FLOOR / rows, MAX_CELL_DEPTH);
const floorWidthFor = (columns: number, rows: number) => columns * Math.max(COLUMN_SPACING * cellDepthFor(rows), LABEL_HEIGHT * 1.4);
/** Order of `count` bars in a line, from far to near on both sides of a camera standing before bar `split`. */
const farToNear = (count: number, split: number) => Array.from({ length: count }, (_, i) => (i < split ? i : count - 1 - (i - split)));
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
      if (object instanceof three.InstancedMesh) object.dispose();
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

/** Full-screen 3D stacked bars by column, row and grade; shared by the student heatmap and the ranking. */
export function StackChart3D({ layers, columnLabels, columnImages, rowLabels, rowWeights, columnTotalsTitle, rowTotalsTitle, columnHint, startAt, theme, renderTooltip, onClose }: StackChart3DProps) {
  const { t } = useTranslation('charts', { keyPrefix: 'heatmap.draw.view3d' });
  const { t: tUi } = useTranslation('ui');
  const { t: tOptions } = useTranslation('charts', { keyPrefix: 'heatmap.control.displayOptions' });
  useDialogKeys(true, onClose);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useOutsideClick(menuRef, closeMenu);
  // Escape closes the menu first, then the view
  useDialogKeys(menuOpen, closeMenu);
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
  // Height of the tallest bar, in percent of its default
  const [height, setHeight] = useState(100);
  // How far the bars can be seen through, in percent
  const [transparency, setTransparency] = useState(0);
  const barStyleRef = useRef({ height, transparency });
  useEffect(() => {
    barStyleRef.current = { height, transparency };
    layoutRef.current?.();
    sceneRef.current?.render();
  }, [height, transparency]);
  // Columns hidden by tapping their floor label
  const [hiddenColumns, setHiddenColumns] = useState<ReadonlySet<number>>(new Set());
  const hiddenColumnsRef = useRef(hiddenColumns);
  const columnWeightsRef = useRef(new Map<number, number>());
  // Restyles the column labels from hiddenColumnsRef; set by the mesh effect
  const columnLabelsRef = useRef<(() => void) | null>(null);
  // The controls guide shows on open and fades after a few seconds; the help button brings it back
  const [helpShownAt, setHelpShownAt] = useState(() => Date.now());
  const [helpVisible, setHelpVisible] = useState(true);
  useEffect(() => {
    setHelpVisible(true);
    const timer = window.setTimeout(() => setHelpVisible(false), 4000);
    return () => window.clearTimeout(timer);
  }, [helpShownAt]);
  const [picked, setPicked] = useState<Picked | null>(null);
  // New data can drop the picked bar's row or column, and columns are hidden by position, so both reset with it
  const [shown, setShown] = useState({ layers, columnLabels });
  if (shown.layers !== layers || shown.columnLabels !== columnLabels) {
    setShown({ layers, columnLabels });
    setPicked(null);
    if (shown.columnLabels.join('\n') !== columnLabels.join('\n')) setHiddenColumns(new Set());
  }
  // Scene objects shared between the setup effect and the mesh effect
  const sceneRef = useRef<{
    scene: THREE.Scene;
    render: () => void;
    camera: THREE.Camera;
    /** Puts everything see-through in drawing order for the camera; runs before each frame */
    order: (() => void) | null;
    meshes: THREE.InstancedMesh[];
    startFlying: () => void;
    clearHighlight: () => void;
    resetView: () => void;
    /** Column pictures, floor labels and their eyes, which toggle the column when tapped */
    toggles: THREE.Object3D[];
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
  const nx = columnLabels.length;
  const ny = rowLabels.length;
  const fullRows = rowWeights ? rowWeights.reduce((sum, weight) => sum + weight, 0) : ny;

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
    const previousFocus = document.activeElement;
    closeButtonRef.current?.focus({ preventScroll: true });
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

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

    const size = Math.max(floorWidthFor(nx, fullRows), FLOOR);
    // Near plane well above 0: depth precision over the long floor is what keeps the flat charts from flickering
    const camera = new three.PerspectiveCamera(45, 1, 1, size * 20);
    // Start close to one end of the columns; the whole span is reachable with WASD or the joystick
    // The left end leaves room for the row labels
    const initialX = startAt === 'right' ? Math.max(0, size / 2 - FLOOR * 0.75) : Math.min(0, FLOOR * 0.52 - size / 2);
    const initialTarget = new three.Vector3(initialX, 0, 0);
    // Seen from the left, where the floor labels read upright
    const initialOrbit = { theta: -0.5, phi: 0.95, radius: FLOOR * 1.5 };
    const target = initialTarget.clone();
    const orbit = { ...initialOrbit };
    let frame = 0;
    const render = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        sceneRef.current?.order?.();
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
    const shell = new three.Mesh(
      unitBox,
      new three.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetUnits: SHELL_DEPTH_UNITS }),
    );
    // Transparent only to be drawn after the shell, which would pale it otherwise
    const outline = new three.LineSegments(new three.EdgesGeometry(unitBox), new three.LineBasicMaterial({ color: 0xffffff, transparent: true }));
    for (const object of [shell, outline]) {
      object.matrixAutoUpdate = false;
      object.visible = false;
      object.renderOrder = object === shell ? 1 : 2;
      scene.add(object);
    }
    const instanceMatrix = new three.Matrix4();
    const highlight = (mesh: THREE.InstancedMesh, instanceId: number, distance: number) => {
      mesh.getMatrixAt(instanceId, instanceMatrix);
      // Grown by about a screen pixel at any zoom: a share of the bar's size is nothing on the flat totals, which then flicker through
      const margin = distance * 0.001;
      const scale = new three.Vector3().setFromMatrixScale(instanceMatrix);
      const grown = new three.Matrix4().makeScale(scale.x + margin * 2, scale.y + margin, scale.z + margin * 2).copyPosition(instanceMatrix);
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

    /** Hover (tap false) shows details; a tap also toggles a column when its label is hit. */
    const pick = (u: number, v: number, tap: boolean) => {
      const meshes = sceneRef.current?.meshes ?? [];
      const raycaster = new three.Raycaster();
      raycaster.layers.enable(PICK_LAYER);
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
          setHiddenColumns((previous) => {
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
      if (hitMesh) highlight(hitMesh, hit.instanceId, hit.distance);
      const { cells, rows, columns, grade } = hit.object.userData as { cells?: Uint32Array; rows?: Uint32Array; columns?: Uint32Array; grade: number };
      if (rows) {
        setPicked({ kind: 'row', row: rows[hit.instanceId], grade, u, v });
        return;
      }
      if (columns) {
        setPicked({ kind: 'column', column: columns[hit.instanceId], grade, u, v });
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
      // The focused height slider has already used its arrow keys
      if (event.defaultPrevented || !flyKeys.has(key) || event.ctrlKey || event.metaKey || event.altKey) return;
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
    sceneRef.current = { scene, render, camera, order: null, meshes: [], startFlying, clearHighlight, resetView, toggles: [] };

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
  }, [three, nx, fullRows, startAt]);

  // Bars, floor and labels; rebuilt when the data or the theme change. Hiding a grade only animates weights.
  useEffect(() => {
    const state = sceneRef.current;
    if (!three || !state) return;
    const group = new three.Group();
    const textColor = dark ? '#d4d4d4' : '#404040';
    state.scene.background = new three.Color(dark ? '#0a0a0a' : '#fafafa');
    const weightOf = (grade: number) => weightsRef.current.get(grade) ?? 1;
    const columnWeightOf = (column: number) => columnWeightsRef.current.get(column) ?? 1;

    const floorWidth = floorWidthFor(nx, fullRows);
    const cellWidth = floorWidth / nx;
    const cellDepth = cellDepthFor(fullRows);
    const floorDepth = cellDepth * fullRows;
    const columnX = (column: number) => (column + 0.5) * cellWidth - floorWidth / 2;
    const rowDepth = (row: number) => cellDepth * (rowWeights?.[row] ?? 1);
    // Row 0 sits at the front
    const rowCenters: number[] = [];
    let rowFront = floorDepth / 2;
    for (let row = 0; row < ny; row++) {
      rowCenters.push(rowFront - rowDepth(row) / 2);
      rowFront -= rowDepth(row);
    }
    // The row totals lie flat on the floor to the right of the bars
    const rowChartStart = floorWidth / 2 + 4;
    const rowChartLength = FLOOR * 0.6;
    // The column totals lie flat behind the last row, one strip per column, like the bars above the 2D heatmap
    const columnChartStart = -floorDepth / 2 - 4;
    const columnChartLength = FLOOR * 0.4;
    const columnStripWidth = cellWidth * 0.6;

    const geometry = new three.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // Upper layers win depth ties, so the thin layers of a nearly flat stack do not flicker through each other
    const material = (grade: number, order = 0) =>
      new three.MeshLambertMaterial({ color: toColor(three, getBackgroundRatingColor(grade, theme)), polygonOffset: true, polygonOffsetUnits: LAYER_DEPTH_UNITS * order });
    const meshes: THREE.InstancedMesh[] = [];

    const barLayers = layers.flatMap(({ grade, heights }, order) => {
      const cells: number[] = [];
      for (let cell = 0; cell < heights.length; cell++) {
        if (heights[cell] > 0) cells.push(cell);
      }
      if (cells.length === 0) return [];
      const mesh = new three.InstancedMesh(geometry, material(grade, order), cells.length);
      mesh.userData = { cells: Uint32Array.from(cells), grade };
      meshes.push(mesh);
      group.add(mesh);
      const indexOfCell = new Int32Array(nx * ny).fill(-1);
      cells.forEach((cell, index) => {
        indexOfCell[cell] = index;
      });
      return [{ grade, heights, cells, mesh, indexOfCell, color: toColor(three, getBackgroundRatingColor(grade, theme)) }];
    });
    // See-through bars look right only when drawn from far to near across all grades, so one mesh draws them all and
    // the meshes above are then only picked
    const glassMaterial = new three.MeshLambertMaterial({ transparent: true, depthWrite: false });
    // Of the tops only the highest one in each stack is drawn: those inside would show through and mix with its color
    glassMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float topmost;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz *= normal.y > 0.5 ? topmost : normal.y < -0.5 ? 0.0 : 1.0;');
    };
    const glassCount = barLayers.reduce((sum, { cells }) => sum + cells.length, 0);
    const topmost = new three.InstancedBufferAttribute(new Float32Array(glassCount), 1);
    const glass = new three.InstancedMesh(geometry.clone().setAttribute('topmost', topmost), glassMaterial, glassCount);
    glass.frustumCulled = false;
    group.add(glass);
    const columnLayers = layers.flatMap(({ grade, columnTotals }) => {
      const columns: number[] = [];
      for (let column = 0; column < nx; column++) {
        if (columnTotals[column] > 0) columns.push(column);
      }
      if (columns.length === 0) return [];
      const mesh = new three.InstancedMesh(geometry, material(grade), columns.length);
      mesh.userData = { columns: Uint32Array.from(columns), grade };
      meshes.push(mesh);
      group.add(mesh);
      return [{ grade, columnTotals, columns, mesh }];
    });
    const rowLayers = layers.flatMap(({ grade, rowTotals }) => {
      const rows: number[] = [];
      for (let row = 0; row < ny; row++) {
        if (rowTotals[row] > 0) rows.push(row);
      }
      if (rows.length === 0) return [];
      const mesh = new three.InstancedMesh(geometry, material(grade), rows.length);
      mesh.userData = { rows: Uint32Array.from(rows), grade };
      meshes.push(mesh);
      group.add(mesh);
      return [{ grade, rowTotals, rows, mesh }];
    });

    // Labels before the front row and left of the bars: nearer than every bar, or farther, depending on the camera's side
    const frontLabels = new three.Group();
    const leftLabels = new three.Group();
    group.add(frontLabels, leftLabels);

    const matrix = new three.Matrix4();
    // Cell the camera stands over when the glass bars were last put in order; empty when they must be again
    let orderedFor = '';
    const order = () => {
      const { x, z } = state.camera.position;
      frontLabels.renderOrder = z > floorDepth / 2 ? 1 : -1;
      leftLabels.renderOrder = x < -floorWidth / 2 ? 1 : -1;
      if (!glass.visible) return;
      const rowSplit = rowCenters.filter((center) => center > z).length;
      const columnSplit = Math.min(Math.max(Math.round((x + floorWidth / 2) / cellWidth), 0), nx);
      const standing = `${rowSplit},${columnSplit}`;
      if (standing === orderedFor) return;
      orderedFor = standing;
      const columns = farToNear(nx, columnSplit);
      let count = 0;
      for (const row of farToNear(ny, rowSplit)) {
        for (const column of columns) {
          const cell = row * nx + column;
          let top = -1;
          for (const { mesh, indexOfCell, color } of barLayers) {
            if (indexOfCell[cell] < 0 || !mesh.visible) continue;
            mesh.getMatrixAt(indexOfCell[cell], matrix);
            glass.setMatrixAt(count, matrix);
            glass.setColorAt(count, color);
            topmost.setX(count, 0);
            top = count++;
          }
          if (top >= 0) topmost.setX(top, 1);
        }
      }
      glass.count = count;
      glass.instanceMatrix.needsUpdate = true;
      topmost.needsUpdate = true;
      if (glass.instanceColor) glass.instanceColor.needsUpdate = true;
    };
    const totals = new Float32Array(nx * ny);
    const base = new Float32Array(nx * ny);
    const rowSums = new Float32Array(ny);
    const rowStart = new Float32Array(ny);
    const columnSums = new Float32Array(nx);
    const columnStart = new Float32Array(nx);
    const layout = () => {
      const { height: heightPercent, transparency: transparencyPercent } = barStyleRef.current;
      glass.visible = transparencyPercent > 0;
      glassMaterial.opacity = 1 - transparencyPercent / 100;
      for (const { mesh } of barLayers) mesh.layers.set(glass.visible ? PICK_LAYER : 0);
      orderedFor = '';
      // Below 1 only while the last grades fade: rescaling to the tallest stack would keep the bars at full size until they vanish
      const rise = Math.max(0, ...layers.map(({ grade }) => weightOf(grade)));
      // Heights are rescaled to the tallest visible stack, so the chart keeps its size as grades come and go
      totals.fill(0);
      for (const { grade, heights, cells } of barLayers) {
        const weight = weightOf(grade);
        if (weight > 0) for (const cell of cells) totals[cell] += heights[cell] * weight * columnWeightOf(cell % nx);
      }
      let maxTotal = 0;
      for (const total of totals) maxTotal = Math.max(maxTotal, total);
      const scale = maxTotal > 0 ? (FLOOR * 0.4 * (heightPercent / 100) * rise) / maxTotal : 0;
      base.fill(0);
      for (const { grade, heights, cells, mesh } of barLayers) {
        const weight = weightOf(grade);
        mesh.visible = weight > 0;
        if (!mesh.visible) continue;
        cells.forEach((cell, index) => {
          const height = heights[cell] * weight * columnWeightOf(cell % nx) * scale;
          const row = Math.floor(cell / nx);
          // A hidden column's bars get no width either, or their tops would stay as black tiles
          matrix.makeScale(height > 0 ? cellDepth * BAR_FILL : 0, height, rowDepth(row) * BAR_FILL).setPosition(columnX(cell % nx), base[cell], rowCenters[row]);
          mesh.setMatrixAt(index, matrix);
          base[cell] += height;
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }

      columnSums.fill(0);
      for (const { grade, columnTotals, columns } of columnLayers) {
        const weight = weightOf(grade);
        if (weight > 0) for (const column of columns) columnSums[column] += columnTotals[column] * weight * columnWeightOf(column);
      }
      let maxColumnSum = 0;
      for (const sum of columnSums) maxColumnSum = Math.max(maxColumnSum, sum);
      columnStart.fill(0);
      for (const { grade, columnTotals, columns, mesh } of columnLayers) {
        const weight = weightOf(grade);
        mesh.visible = weight > 0 && maxColumnSum > 0;
        if (!mesh.visible) continue;
        columns.forEach((column, index) => {
          const length = ((columnTotals[column] * weight * columnWeightOf(column)) / maxColumnSum) * columnChartLength * rise;
          matrix.makeScale(length > 0 ? columnStripWidth : 0, 0.05, length).setPosition(columnX(column), 0.02, columnChartStart - columnStart[column] - length / 2);
          mesh.setMatrixAt(index, matrix);
          columnStart[column] += length;
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }

      rowSums.fill(0);
      for (const { grade, rowTotals, rows } of rowLayers) {
        const weight = weightOf(grade);
        if (weight > 0) for (const row of rows) rowSums[row] += rowTotals[row] * weight;
      }
      let maxRowSum = 0;
      for (const sum of rowSums) maxRowSum = Math.max(maxRowSum, sum);
      rowStart.fill(0);
      for (const { grade, rowTotals, rows, mesh } of rowLayers) {
        const weight = weightOf(grade);
        mesh.visible = weight > 0 && maxRowSum > 0;
        if (!mesh.visible) continue;
        rows.forEach((row, index) => {
          const length = ((rowTotals[row] * weight) / maxRowSum) * rowChartLength * rise;
          matrix.makeScale(length, 0.05, rowDepth(row) * BAR_FILL).setPosition(rowChartStart + rowStart[row] + length / 2, 0.02, rowCenters[row]);
          mesh.setMatrixAt(index, matrix);
          rowStart[row] += length;
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    };

    // Floors are pushed back in depth so the flat strips lying on them never fight with them
    const floorMaterial = () => new three.MeshBasicMaterial({ color: dark ? '#262626' : '#e5e5e5', polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    const floor = new three.Mesh(new three.PlaneGeometry(floorWidth + 2, floorDepth + 2), floorMaterial());
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    group.add(floor);

    if (columnLayers.length > 0) {
      const columnFloor = new three.Mesh(new three.PlaneGeometry(floorWidth + 2, columnChartLength + 2), floorMaterial());
      columnFloor.rotation.x = -Math.PI / 2;
      columnFloor.position.set(0, -0.01, columnChartStart - columnChartLength / 2);
      group.add(columnFloor);
      const title = makeLabel(three, columnTotalsTitle, textColor, LABEL_HEIGHT);
      if (title) {
        title.position.set(-floorWidth / 2 - 2 - title.scale.x / 2, 0.2, columnChartStart - columnChartLength / 2);
        leftLabels.add(title);
      }
    }

    if (rowLayers.length > 0) {
      const rowFloor = new three.Mesh(new three.PlaneGeometry(rowChartLength + 2, floorDepth + 2), floorMaterial());
      rowFloor.rotation.x = -Math.PI / 2;
      rowFloor.position.set(rowChartStart + rowChartLength / 2, -0.01, 0);
      group.add(rowFloor);
      const title = makeLabel(three, rowTotalsTitle, textColor, LABEL_HEIGHT);
      if (title) {
        title.position.set(rowChartStart + rowChartLength / 2, 0.2, -floorDepth / 2 - 3);
        group.add(title);
      }
    }

    // Eye / crossed-out eye faces for the column labels (Lucide paths), shared by every label and swapped when a column is toggled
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
    const toggles: THREE.Object3D[] = [];
    const columnToggles: { column: number; label: THREE.MeshBasicMaterial; box: THREE.MeshBasicMaterial; image?: THREE.SpriteMaterial }[] = [];
    const applyColumnLabels = () => {
      for (const { column, label, box, image } of columnToggles) {
        const off = hiddenColumnsRef.current.has(column);
        label.opacity = off ? 0.35 : 1;
        if (image) image.opacity = label.opacity;
        box.map = off ? hiddenTexture : shownTexture;
        box.needsUpdate = true;
      }
    };

    if (showLabels) {
      // Every column is labelled; the column spacing guarantees the room
      // An eye before each column label; tapping either hides or shows that column
      const boxSize = LABEL_HEIGHT * 0.8;
      const imageSize = Math.min(cellWidth * 0.9, MAX_IMAGE_SIZE);
      // Room for the pictures is kept while they load. They stand far enough forward not to cover the front row.
      const imageZ = floorDepth / 2 + imageSize * 1.5;
      const labelStart = columnImages === undefined ? floorDepth / 2 + 1.5 : imageZ + 0.8;
      for (let column = 0; column < nx; column++) {
        const label = makeFloorLabel(three, columnLabels[column], textColor, LABEL_HEIGHT);
        if (!label) continue;
        const box = new three.Mesh(new three.PlaneGeometry(boxSize, boxSize), new three.MeshBasicMaterial({ map: shownTexture, transparent: true, depthWrite: false }));
        box.rotation.x = -Math.PI / 2;
        box.position.set(columnX(column), 0.02, labelStart + boxSize / 2);
        label.mesh.position.set(columnX(column), 0.02, labelStart + boxSize + 0.6 + label.width / 2);
        box.userData = { column };
        label.mesh.userData = { column };
        const picture = columnImages?.[column];
        let image: THREE.SpriteMaterial | undefined;
        if (picture) {
          const texture = new three.CanvasTexture(picture);
          texture.colorSpace = three.SRGBColorSpace;
          image = new three.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
          const sprite = new three.Sprite(image);
          sprite.center.set(0.5, 0);
          sprite.scale.set(imageSize, imageSize, 1);
          sprite.position.set(columnX(column), 0.02, imageZ);
          sprite.userData = { column };
          toggles.push(sprite);
          frontLabels.add(sprite);
        }
        columnToggles.push({ column, label: label.mesh.material, box: box.material, image });
        toggles.push(box, label.mesh);
        frontLabels.add(box, label.mesh);
      }
      // From the back row on, every row with enough room after the last labelled one
      let lastLabelled = -Infinity;
      for (let row = ny - 1; row >= 0; row--) {
        if (rowCenters[row] - lastLabelled < LABEL_HEIGHT * 1.8 - 1e-6) continue;
        lastLabelled = rowCenters[row];
        const label = makeLabel(three, rowLabels[row], textColor, LABEL_HEIGHT);
        if (!label) continue;
        label.position.set(-floorWidth / 2 - 1.5 - label.scale.x / 2, 0.2, rowCenters[row]);
        leftLabels.add(label);
      }
    }

    applyColumnLabels();
    layout();
    state.scene.add(group);
    state.meshes = meshes;
    state.toggles = toggles;
    state.order = order;
    layoutRef.current = layout;
    columnLabelsRef.current = applyColumnLabels;
    state.render();
    return () => {
      layoutRef.current = null;
      columnLabelsRef.current = null;
      state.toggles = [];
      state.order = null;
      shownTexture.dispose();
      hiddenTexture.dispose();
      state.scene.remove(group);
      disposeGroup(three, group);
      state.meshes = [];
    };
  }, [three, layers, showLabels, dark, theme, columnLabels, columnImages, rowLabels, rowWeights, columnTotalsTitle, rowTotalsTitle, nx, ny, fullRows]);

  // Ease grade and column weights toward shown/hidden; stacks above a toggled grade slide down or up with it
  useEffect(() => {
    hiddenColumnsRef.current = hiddenColumns;
    columnLabelsRef.current?.();
    const targets = [
      ...layers.map(({ grade }) => ({ weights: weightsRef.current, key: grade, end: hidden.has(grade) ? 0 : 1 })),
      ...Array.from({ length: nx }, (_, column) => ({ weights: columnWeightsRef.current, key: column, end: hiddenColumns.has(column) ? 0 : 1 })),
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
  }, [hidden, hiddenColumns, layers, nx]);

  const toggleGrade = (grade: number) => {
    setPicked(null);
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(grade)) next.delete(grade);
      else next.add(grade);
      return next;
    });
  };

  const allState = layers.every(({ grade }) => hidden.has(grade)) ? 'unchecked' : hidden.size > 0 || hiddenColumns.size > 0 ? 'indeterminate' : 'checked';
  /** Drops every bar to zero, or brings all of them back, hidden columns included. */
  const toggleAll = () => {
    setPicked(null);
    setHidden(new Set(allState === 'checked' ? layers.map(({ grade }) => grade) : []));
    if (allState !== 'checked') setHiddenColumns(new Set());
  };

  const resetView = () => {
    setPicked(null);
    sceneRef.current?.resetView();
  };

  const tooltipBody = picked && renderTooltip(picked);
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

  const rowClassName = 'inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded px-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800';
  const percentSlider = (label: string, value: number, min: number, max: number, onChange: (value: number) => void) => (
    <>
      <span className="whitespace-nowrap">{label}</span>
      <div className="relative h-3.5">
        {/* The slider follows the pointer in screen coordinates, so in the rotated view it is turned back and runs down the screen */}
        <div className={rotated ? 'absolute left-0 top-full h-32 w-3.5 origin-top-left -rotate-90' : ''}>
          <TooltipSlider
            vertical={rotated}
            reverse={rotated}
            min={min}
            max={max}
            step={10}
            value={value}
            ariaLabelForHandle={label}
            // The value is written beside the slider
            tipProps={{ visible: false }}
            onChange={(next) => {
              if (Array.isArray(next)) return;
              setPicked(null);
              onChange(next);
            }}
          />
        </div>
      </div>
      <span className="text-right tabular-nums">{value}%</span>
    </>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('title')} className="fixed inset-0 z-300 bg-neutral-50 dark:bg-neutral-950">
      <div
        className="absolute left-0 top-0 flex flex-col"
        style={rotated ? { width: '100dvh', height: '100dvw', transformOrigin: 'top left', transform: 'translateX(100dvw) rotate(90deg)' } : { width: '100%', height: '100%' }}
      >
        <div className="flex items-center gap-2 border-b border-neutral-200 px-3 py-1.5 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="text-sm font-semibold">{t('title')}</span>
            <div ref={menuRef} className="relative">
              <Button size="md" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
                {tOptions('title')}
                <HiChevronDown aria-hidden className={`h-4 w-4 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
              </Button>
              {menuOpen && (
                <div className="absolute left-0 top-full z-30 mt-1 w-max rounded-md border border-neutral-300 bg-white p-2 dark:border-neutral-600 dark:bg-neutral-900">
                  <div role="group" aria-label={t('layers')}>
                    <label className={rowClassName}>
                      <Checkbox className="h-4 w-4" state={allState} onChange={toggleAll} />
                      {tUi('all')}
                    </label>
                    <div className="grid grid-cols-5 gap-x-1">
                      {layers.map(({ grade }) => (
                        <label key={grade} className={rowClassName}>
                          <Checkbox className="h-4 w-4" state={hidden.has(grade) ? 'unchecked' : 'checked'} onChange={() => toggleGrade(grade)} />
                          <span className={`transition-opacity ${hidden.has(grade) ? 'opacity-40' : ''}`}>
                            <StarRating n={grade} size={20} />
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="mt-1.5 border-t border-neutral-200 pt-1.5 dark:border-neutral-700">
                    <div className="grid auto-rows-[2rem] grid-cols-[auto_8rem_2.5rem] items-center gap-x-3 px-1.5 text-sm">
                      {percentSlider(t('maxHeight'), height, 10, 300, setHeight)}
                      {percentSlider(t('barTransparency'), transparency, 0, 90, setTransparency)}
                    </div>
                    <label className={rowClassName}>
                      <Checkbox className="h-4 w-4" state={showLabels ? 'checked' : 'unchecked'} onChange={(event) => setShowLabels(event.target.checked)} />
                      {t('axisLabels')}
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
          {/* Icon only on phones, where the bar is short of room */}
          {coarse ? (
            <IconButton size="md" label={t('resetView')} onClick={resetView}>
              <HiOutlineHome aria-hidden className="h-4 w-4" />
            </IconButton>
          ) : (
            <Button size="md" onClick={resetView}>
              <HiOutlineHome aria-hidden className="h-4 w-4" />
              {t('resetView')}
            </Button>
          )}
          <IconButton size="md" label={t('help')} onClick={() => setHelpShownAt(Date.now())}>
            <HiOutlineQuestionMarkCircle aria-hidden className="h-5 w-5" />
          </IconButton>
          <Button ref={closeButtonRef} size="md" onClick={onClose}>
            <HiXMark aria-hidden className="h-4 w-4" />
            {tUi('close')}
          </Button>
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
              <Trans i18nKey="charts:heatmap.draw.view3d.hint" components={{ li: <li />, kbd: <Kbd /> }} />
              <li>{columnHint}</li>
            </ul>
            <p className="mt-1.5 border-t border-neutral-200 pt-1.5 font-semibold dark:border-neutral-700">
              <Trans i18nKey="charts:heatmap.draw.view3d.exitHint" components={{ kbd: <Kbd /> }} />
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
