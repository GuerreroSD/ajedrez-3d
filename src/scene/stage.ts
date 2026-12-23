import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { materials } from './themes';

export type Quality = 'low' | 'medium' | 'high';

const QUALITY: Record<Quality, { pixelRatio: number; shadow: number; reflections: boolean }> = {
  low: { pixelRatio: 1, shadow: 0, reflections: false },
  medium: { pixelRatio: 1.5, shadow: 1024, reflections: true },
  high: { pixelRatio: 2, shadow: 2048, reflections: true },
};

/** Resolución relativa mientras hay movimiento; en reposo siempre se dibuja a tamaño completo. */
const MOTION_SCALES = [1, 0.8, 0.65, 0.5, 0.4];
const SLOW_FRAME = 1 / 45;
/** Fotogramas lentos seguidos antes de bajar la resolución. */
const SLOW_LIMIT = 4;

/** true si el navegador dibuja con el procesador, sin tarjeta gráfica. */
export function isSoftwareRendering(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /basic render|swiftshader|llvmpipe|software/i.test(gpu);
}

/** Radio que debe caber siempre en pantalla, también en móviles en vertical. */
const FIT_RADIUS = 5;

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  setQuality(quality: Quality): void;
  /** Pide un nuevo fotograma: solo se dibuja cuando algo cambia. */
  invalidate(): void;
  /** Lleva la cámara al lado de las blancas o de las negras. */
  viewFrom(color: 'w' | 'b', animate: boolean): void;
  /** `tick` recibe los segundos transcurridos y devuelve true mientras haya animación. */
  start(tick: (dt: number) => boolean): void;
}

export function createStage(canvas: HTMLCanvasElement, antialias: boolean): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias });
  renderer.shadowMap.enabled = true;
  // Girar la cámara no cambia las sombras: solo se recalculan al moverse una pieza.
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog('#000', 25, 60);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();
  // Sustituye a los reflejos en calidad baja: cuesta mucho menos por píxel.
  const ambient = new THREE.HemisphereLight('#fff4e2', '#6b5a4c', 1.5);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-6, 11, 5);
  sun.castShadow = true;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -8;
  sun.shadow.camera.right = sun.shadow.camera.top = 8;
  sun.shadow.camera.far = 30;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const table = new THREE.Mesh(new THREE.CircleGeometry(60, 64), materials.table);
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.38;
  table.receiveShadow = true;
  scene.add(table);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 5;
  controls.maxPolarAngle = Math.PI * 0.47; // No bajar de la mesa.

  let dirty = true;
  let maxPixelRatio = 1;
  let motionLevel = 0;
  let reducedNow = false;
  let slowFrames = 0;

  function applyPixelRatio(moving: boolean): void {
    reducedNow = moving && motionLevel > 0;
    const scale = reducedNow ? MOTION_SCALES[motionLevel] : 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio) * scale);
  }

  /** Si los fotogramas tardan demasiado, baja la resolución durante el movimiento. */
  function adapt(dt: number): void {
    if (dt > 0.3) return; // Pestaña oculta o pausa del sistema, no lentitud.
    slowFrames = dt > SLOW_FRAME ? slowFrames + 1 : 0;
    if (slowFrames >= SLOW_LIMIT && motionLevel < MOTION_SCALES.length - 1) {
      motionLevel++;
      slowFrames = 0;
      applyPixelRatio(true);
    }
  }

  function resize(initial = false): void {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    applyPixelRatio(false);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    dirty = true;

    const halfV = THREE.MathUtils.degToRad(camera.fov / 2);
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    const fit = FIT_RADIUS / Math.sin(Math.min(halfV, halfH));
    controls.maxDistance = Math.max(22, fit * 1.2);
    if (initial) camera.position.setFromSphericalCoords(fit, Math.PI * 0.21, 0);
  }

  resize(true);
  new ResizeObserver(() => resize()).observe(canvas);

  let turning: { from: number; delta: number; t: number } | null = null;
  // Si la persona mueve la cámara, el giro automático se interrumpe.
  controls.addEventListener('start', () => (turning = null));

  function setAzimuth(theta: number): void {
    const spherical = new THREE.Spherical().setFromVector3(camera.position);
    spherical.theta = theta;
    camera.position.setFromSpherical(spherical);
  }

  return {
    scene,
    camera,
    renderer,
    setQuality(quality) {
      const { pixelRatio, shadow, reflections: reflect } = QUALITY[quality];
      maxPixelRatio = pixelRatio;
      motionLevel = quality === 'low' ? 2 : 0;
      scene.environment = reflect ? reflections : null;
      ambient.visible = !reflect;
      renderer.shadowMap.needsUpdate = true;
      sun.castShadow = shadow > 0;
      if (shadow > 0) sun.shadow.mapSize.set(shadow, shadow);
      // Obliga a recrear el mapa de sombras con el tamaño nuevo.
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      resize();
    },
    invalidate() {
      dirty = true;
      renderer.shadowMap.needsUpdate = true;
    },
    viewFrom(color, animate) {
      const target = color === 'w' ? 0 : Math.PI;
      const from = controls.getAzimuthalAngle();
      // Por el camino más corto.
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const delta = Math.atan2(Math.sin(target - from), Math.cos(target - from));
      if (animate && !calm && Math.abs(delta) > 0.01) turning = { from, delta, t: 0 };
      else {
        turning = null;
        setAzimuth(target);
      }
      dirty = true;
    },
    start(tick) {
      let last = performance.now();
      let wasMoving = false;
      renderer.setAnimationLoop(() => {
        const now = performance.now();
        const dt = (now - last) / 1000;
        last = now;
        const animating = tick(dt);
        if (turning) {
          turning.t = Math.min(1, turning.t + dt / 0.9);
          setAzimuth(turning.from + turning.delta * THREE.MathUtils.smootherstep(turning.t, 0, 1));
          if (turning.t === 1) turning = null;
          dirty = true;
        }
        // La misma inercia con pocos o muchos fotogramas por segundo.
        controls.dampingFactor = 1 - 0.95 ** (dt * 60);
        const moved = controls.update();
        const moving = animating || moved || turning !== null;
        if (!moving && !dirty && !reducedNow) {
          wasMoving = false;
          return;
        }
        if (animating) renderer.shadowMap.needsUpdate = true;
        // El primer fotograma tras una pausa no mide nada útil.
        if (moving && wasMoving) adapt(dt);
        if (moving !== reducedNow && motionLevel > 0) applyPixelRatio(moving);
        wasMoving = moving;
        dirty = false;
        renderer.render(scene, camera);
      });
    },
  };
}
