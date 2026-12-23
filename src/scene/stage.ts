import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BACKGROUND = '#1b1d22';
/** Radio que debe caber siempre en pantalla, también en móviles en vertical. */
const FIT_RADIUS = 5;

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Pide un nuevo fotograma: solo se dibuja cuando algo cambia. */
  invalidate(): void;
  /** `tick` recibe los segundos transcurridos y devuelve true mientras haya animación. */
  start(tick: (dt: number) => boolean): void;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  scene.fog = new THREE.Fog(BACKGROUND, 25, 60);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-6, 11, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -8;
  sun.shadow.camera.right = sun.shadow.camera.top = 8;
  sun.shadow.camera.far = 30;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const table = new THREE.Mesh(
    new THREE.CircleGeometry(60, 64),
    new THREE.MeshStandardMaterial({ color: '#2c3038', roughness: 0.9 }),
  );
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

  function resize(initial = false): void {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
  window.addEventListener('resize', () => resize());

  return {
    scene,
    camera,
    invalidate() {
      dirty = true;
    },
    start(tick) {
      let last = performance.now();
      renderer.setAnimationLoop(() => {
        const now = performance.now();
        const dt = (now - last) / 1000;
        last = now;
        const animating = tick(dt);
        const moved = controls.update();
        if (!animating && !moved && !dirty) return;
        dirty = false;
        renderer.render(scene, camera);
      });
    },
  };
}
