import {
  AmbientLight, AnimationMixer, Box3, DirectionalLight, HemisphereLight,
  LoadingManager, LoopOnce, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "./vendor/three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "./vendor/three/examples/jsm/loaders/GLTFLoader.js";

function isVector(value) {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
}

export async function createViewer(container, url, onLost, onRender = () => {}, { passive = false } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  let gltf;
  let bounds;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`GLB : HTTP ${response.status}`);
    const embeddedResources = new LoadingManager().setURLModifier(path => {
      if (path.startsWith("blob:") || path.startsWith("data:")) return path;
      throw new Error("Les ressources du GLB doivent être intégrées au fichier.");
    });
    const loader = new GLTFLoader(embeddedResources);
    gltf = await loader.parseAsync(await response.arrayBuffer(), "");
    bounds = new Box3().setFromObject(gltf.scene);
    if (bounds.isEmpty()) throw new Error("GLB sans géométrie visible.");
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }

  const scene = new Scene();
  scene.add(gltf.scene);
  const nodes = new Map();
  gltf.scene.traverse(object => nodes.set(object.userData.name ?? object.name, object));
  scene.add(new HemisphereLight(0xf6fbff, 0x798899, 2.2));
  scene.add(new AmbientLight(0xdeebf7, .35));
  const keyLight = new DirectionalLight(0xffffff, 3);
  keyLight.position.set(-2, 4, 3);
  scene.add(keyLight);
  const fillLight = new DirectionalLight(0xdceaff, 1.15);
  fillLight.position.set(4, 1.6, 2);
  scene.add(fillLight);

  const center = bounds.getCenter(new Vector3());
  const radius = Math.max(bounds.getBoundingSphere(new Sphere()).radius, .001);
  const home = new Vector3(2.4, 1.6, 2.7).multiplyScalar(radius).add(center);
  const camera = new PerspectiveCamera(38, 1, radius / 100, radius * 100);
  const canvas = renderer.domElement;
  if (!passive) canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.replaceChildren(canvas);

  const controls = new OrbitControls(camera, canvas);
  controls.enabled = !passive;
  if (passive) canvas.style.pointerEvents = "none";
  canvas.style.touchAction = "pan-y";
  controls.enablePan = false;
  controls.enableZoom = false;
  const mixer = new AnimationMixer(gltf.scene);
  const hiddenNodes = new Map();
  const rotations = {
    ArrowLeft: [-.16, 0], ArrowRight: [.16, 0],
    ArrowUp: [0, -.16], ArrowDown: [0, .16],
  };
  let lost = false;
  let activeAction;
  let width = 0;
  let height = 0;
  const cutGroups = new Map();
  const offsets = new Map();
  let cutLevel = -1;

  function render() {
    if (lost || container.hidden) return;
    renderer.render(scene, camera);
    onRender();
  }

  function resize() {
    const { clientWidth, clientHeight } = container;
    if (!clientWidth || !clientHeight || lost) return;
    if (clientWidth !== width || clientHeight !== height) {
      width = clientWidth;
      height = clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    render();
  }

  controls.addEventListener("change", render);
  canvas.addEventListener("keydown", event => {
    const offsets = rotations[event.key];
    if (!offsets) return;
    event.preventDefault();
    const [horizontal, vertical] = offsets;
    if (horizontal) controls.rotateLeft(horizontal);
    if (vertical) controls.rotateUp(vertical);
  });
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  canvas.addEventListener("webglcontextlost", () => {
    lost = true;
    observer.disconnect();
    controls.dispose();
    renderer.dispose();
    const wasFocused = document.activeElement === canvas;
    canvas.remove();
    onLost(wasFocused);
  }, { once: true });

  function seek(time, drawing = true) {
    if (!activeAction || lost) return;
    activeAction.time = Math.min(Math.max(0, time), activeAction.getClip().duration);
    mixer.update(0);
    if (drawing) render();
  }

  function selectClip(name) {
    if (activeAction?.getClip().name === name) return;
    mixer.stopAllAction();
    activeAction = undefined;
    if (!name) return;
    const clip = gltf.animations.find(item => item.name === name);
    if (!clip) throw new Error(`Animation SecuriDose absente : ${name}`);
    activeAction = mixer.clipAction(clip).reset().setLoop(LoopOnce, 1).play();
    activeAction.paused = true;
  }

  function maskCut(groups, level) {
    if (level === cutLevel) return;
    cutLevel = level;
    for (const name of groups) {
      const object = nodes.get(name);
      if (!object) continue;
      if (!cutGroups.has(name)) {
        const materials = [];
        object.traverse(child => {
          if (!child.isMesh) return;
          const parts = Array.isArray(child.material) ? child.material : [child.material];
          const copies = parts.map(mat => {
            const copy = mat.clone();
            materials.push({ copy, original: mat });
            return copy;
          });
          child.material = Array.isArray(child.material) ? copies : copies[0];
        });
        cutGroups.set(name, { object, materials });
      }
    }
    for (const [name, { object, materials }] of cutGroups) {
      const amount = groups.includes(name) ? level : 0;
      object.visible = amount < .997;
      for (const { copy, original } of materials) {
        const transparent = amount > .003 || original.transparent;
        if (copy.transparent !== transparent) {
          copy.transparent = transparent;
          copy.needsUpdate = true;
        }
        copy.opacity = original.opacity * (1 - amount);
        copy.depthWrite = amount < .003 && original.depthWrite;
      }
    }
  }

  function sequence({ name, time = 0, camera: framing, cut = [], opacity = 0, moves = {} }) {
    for (const [object, position] of offsets) object.position.copy(position);
    offsets.clear();
    selectClip(name);
    seek(time, false);
    if (!cut.length && cutLevel > 0) maskCut([], 0);
    else if (cut.length) maskCut(cut, opacity);
    for (const [key, delta] of Object.entries(moves)) {
      const object = nodes.get(key);
      if (!object) continue;
      offsets.set(object, object.position.clone());
      object.position.add(new Vector3(...delta));
    }
    frame(framing);
  }

  function zoom(factor) {
    const offset = camera.position.clone().sub(controls.target);
    const proximity = Math.max(radius * .42, Math.min(radius * 8, offset.length() * factor));
    camera.position.copy(controls.target).add(offset.setLength(proximity));
    controls.update();
    render();
  }

  function describe(alt) {
    canvas.setAttribute("aria-label", `Vue 3D. ${alt}`);
  }

  function project(name) {
    const object = nodes.get(name);
    if (!object) return null;
    const point = object.getWorldPosition(new Vector3()).project(camera);
    if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1) return null;
    return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
  }

  function frame(framing) {
    if (framing) {
      if (!isVector(framing.position) || !isVector(framing.target)) {
        throw new Error("Coordonnées de caméra invalides.");
      }
      camera.position.fromArray(framing.position);
      controls.target.fromArray(framing.target);
      if (camera.position.distanceToSquared(controls.target) === 0) {
        throw new Error("La caméra et sa cible doivent être distinctes.");
      }
    } else {
      camera.position.copy(home);
      controls.target.copy(center);
    }
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.min(radius / 50, distance / 100);
    camera.far = Math.max(distance + radius * 20, camera.near * 2);
    camera.updateProjectionMatrix();
    controls.update();
    resize();
  }

  return {
    duration(name) {
      return gltf.animations.find(animation => animation.name === name)?.duration;
    },
    seek,
    describe,
    project,
    frame,
    sequence,
    zoom,
    show({ camera: framing, hide, pose }, alt) {
      if (lost) throw new Error("Contexte WebGL indisponible.");
      mixer.stopAllAction();
      activeAction = undefined;
      for (const [node, visible] of hiddenNodes) node.visible = visible;
      hiddenNodes.clear();

      if (!Array.isArray(hide)) throw new Error("Liste de nœuds invalide.");
      for (const name of new Set(hide)) {
        const node = nodes.get(name);
        if (!node) throw new Error(`Nœud absent du GLB : ${name}`);
        hiddenNodes.set(node, node.visible);
        node.visible = false;
      }

      if (pose) {
        const clip = gltf.animations.find(animation => animation.name === pose.name);
        if (!clip || pose.time < 0 || pose.time > clip.duration + .001) {
          throw new Error(`Repère d’animation absent du GLB : ${pose.name}`);
        }
        activeAction = mixer.clipAction(clip).reset().setLoop(LoopOnce, 1).play();
        activeAction.paused = true;
        seek(pose.time);
      }

      frame(framing);
      describe(alt);
    },
  };
}
