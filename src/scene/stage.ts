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

/**
 * Si el equipo no llega, se baja un poco la resolución. En calidad media y alta el cambio es
 * permanente y nunca por debajo de un píxel real por píxel de página: alternar entre nítido y
 * borroso molesta más que perder algo de detalle. En baja solo se nota al girar la cámara.
 */
const STEP = 0.8;
const MAX_LEVEL = 3;
const SLOW_FRAME = 1 / 26;
/** Fotogramas en movimiento que se miden antes de decidir. */
const SAMPLE = 24;
/** Segundos de cámara quieta antes de recuperar la nitidez. */
const SETTLE = 0.15;

/** true si el navegador dibuja con el procesador, sin tarjeta gráfica. */
export function isSoftwareRendering(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /basic render|swiftshader|llvmpipe|software/i.test(gpu);
}

/** Puntos que deben verse siempre: las esquinas del tablero y lo alto de las piezas del fondo. */
const FIT_POINTS = [-4.6, 4.6].flatMap((x) => [
  new THREE.Vector3(x, 0, 4.6),
  new THREE.Vector3(x * 0.85, 1.6, -3.5),
  new THREE.Vector3(x, 0, -4.6),
]);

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

  const camera = new THREE.PerspectiveCamera(42, 1, 1, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 5;
  controls.maxPolarAngle = Math.PI * 0.47; // No bajar de la mesa.

  let dirty = true;
  let started = false;
  /** La persona ha movido la cámara: ya no se recoloca sola. */
  let framedByUser = false;
  let dragging = false;
  let low = false;
  let maxPixelRatio = 1;
  let level = 0;
  let reducedNow = false;
  let stillFor = Infinity;
  let samples: number[] = [];

  function render(): void {
    dirty = false;
    renderer.render(scene, camera);
  }

  /** Cambiar la resolución vacía el lienzo: hay que dibujar antes de que se muestre. */
  function applyPixelRatio(): void {
    const full = Math.min(window.devicePixelRatio, maxPixelRatio);
    const reduced = full * STEP ** level;
    const ratio = low ? (reducedNow ? reduced : full) : Math.max(reduced, Math.min(1, full));
    if (Math.abs(ratio - renderer.getPixelRatio()) < 0.001) return;
    renderer.setPixelRatio(ratio);
    dirty = true;
  }

  function adapt(dt: number): void {
    if (dt > 0.3) return; // Pestaña oculta o pausa del sistema, no lentitud.
    samples.push(dt);
    if (samples.length < SAMPLE) return;
    // La mediana ignora los tirones sueltos.
    const median = samples.sort((a, b) => a - b)[SAMPLE >> 1];
    samples = [];
    if (median > SLOW_FRAME && level < MAX_LEVEL) {
      level++;
      applyPixelRatio();
    }
  }

  /** Acerca la cámara todo lo posible sin que se salga nada. */
  function frame(): void {
    // En vertical se mira más desde arriba: las casillas quedan más grandes.
    const polar = Math.PI * (camera.aspect < 1 ? 0.13 : 0.21);
    const theta = controls.getAzimuthalAngle();
    const probe = camera.clone();
    const point = new THREE.Vector3();
    const fits = (distance: number) => {
      probe.position.setFromSphericalCoords(distance, polar, 0);
      probe.lookAt(0, 0, 0);
      probe.updateMatrixWorld();
      return FIT_POINTS.every((p) => {
        point.copy(p).project(probe);
        // Arriba se deja sitio para el texto de estado.
        return Math.abs(point.x) < 0.98 && point.y < 0.88 && point.y > -0.97;
      });
    };
    let near = 6;
    let far = 80;
    for (let i = 0; i < 20; i++) {
      const middle = (near + far) / 2;
      if (fits(middle)) far = middle;
      else near = middle;
    }
    controls.maxDistance = Math.max(22, far * 1.2);
    camera.position.setFromSphericalCoords(far, polar, theta);
    controls.update();
  }

  function resize(): void {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    applyPixelRatio();
    renderer.setSize(width, height, false);
    const aspect = width / height;
    // Al girar el móvil el encuadre anterior ya no sirve.
    if (aspect < 1 !== camera.aspect < 1) framedByUser = false;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    if (!framedByUser) frame();
    if (started) render();
    else dirty = true;
  }

  resize();
  new ResizeObserver(() => resize()).observe(canvas);

  let turning: { from: number; delta: number; t: number } | null = null;
  // Si la persona mueve la cámara, el giro automático se interrumpe.
  controls.addEventListener('start', () => {
    turning = null;
    dragging = true;
  });
  controls.addEventListener('end', () => (dragging = false));
  controls.addEventListener('change', () => {
    if (dragging) framedByUser = true;
  });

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
      low = quality === 'low';
      level = low ? 1 : 0;
      reducedNow = false;
      samples = [];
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
      started = true;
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
        const cameraMoving = moved || turning !== null;
        const moving = animating || cameraMoving;
        stillFor = cameraMoving ? 0 : stillFor + dt;
        if (low && reducedNow !== stillFor < SETTLE) {
          reducedNow = !reducedNow;
          applyPixelRatio();
        }
        if (!moving && !dirty) {
          wasMoving = false;
          return;
        }
        if (animating) renderer.shadowMap.needsUpdate = true;
        // El primer fotograma tras una pausa no mide nada útil.
        if (moving && wasMoving) adapt(dt);
        wasMoving = moving;
        render();
      });
    },
  };
}
