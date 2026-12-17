import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { cosmeticColors } from "@/lib/billing";
import { buildingSpec, houseSeed } from "@/lib/building";
import { LOT_SPACING, lotWorldPosition, spiralCoord, tierForIndex, type Tier, type TierFilter } from "@/lib/city";
import { normalizeHandle } from "@/lib/handles";
import type { Pose } from "@/lib/pose";
import type { ResidentDTO, Thresholds } from "@/lib/types";
import { SponsorLayer } from "@/components/city/sponsors";
import { UpgradeLayer } from "@/components/city/upgrade-layer";

type Bundle = {
  tier: Tier;
  capacity: number;
  group: THREE.Group;
  body: THREE.InstancedMesh;
  roof: THREE.InstancedMesh;
  plinth: THREE.InstancedMesh;
  antenna: THREE.InstancedMesh | null;
  trunk: THREE.InstancedMesh | null;
  crown: THREE.InstancedMesh | null;
  pool: THREE.InstancedMesh | null;
  meshes: THREE.InstancedMesh[];
  materials: THREE.Material[];
};

const PLINTH: Record<Tier, number> = {
  downtown: 0x16304a,
  midtown: 0x3d342c,
  suburbs: 0x6f9a5c,
};

const BODY_SURFACE: Record<Tier, { roughness: number; metalness: number }> = {
  downtown: { roughness: 0.28, metalness: 0.45 },
  midtown: { roughness: 0.7, metalness: 0.08 },
  suburbs: { roughness: 0.86, metalness: 0.02 },
};

const ROOF_SURFACE: Record<Tier, { roughness: number; metalness: number }> = {
  downtown: { roughness: 0.32, metalness: 0.55 },
  midtown: { roughness: 0.78, metalness: 0.12 },
  suburbs: { roughness: 0.72, metalness: 0.04 },
};

function capacityFor(count: number): number {
  let size = 128;
  while (size < count) size *= 2;
  return size;
}

function mustReplace(source: string, needle: string, replacement: string): string {
  if (!source.includes(needle)) {
    console.error(`Follower City shader is missing ${needle}`);
    return source;
  }
  return source.replace(needle, replacement);
}

function injectWindows(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = mustReplace(
    shader.vertexShader,
    "#include <common>",
    `#include <common>
attribute vec3 aWall;
attribute vec3 aWindow;
attribute float aSeed;
attribute float aFloors;
attribute float aCols;
attribute float aLit;
flat varying vec3 vWall;
flat varying vec3 vWindow;
flat varying float vSeed;
flat varying float vFloors;
flat varying float vCols;
flat varying float vLit;
varying vec3 vObjNormal;`,
  );
  shader.vertexShader = mustReplace(
    shader.vertexShader,
    "#include <begin_vertex>",
    `#include <begin_vertex>
vWall = aWall;
vWindow = aWindow;
vSeed = aSeed;
vFloors = aFloors;
vCols = aCols;
vLit = aLit;
vObjNormal = normal;`,
  );
  shader.fragmentShader = mustReplace(
    shader.fragmentShader,
    "#include <common>",
    `#include <common>
flat varying vec3 vWall;
flat varying vec3 vWindow;
flat varying float vSeed;
flat varying float vFloors;
flat varying float vCols;
flat varying float vLit;
varying vec3 vObjNormal;`,
  );
  shader.fragmentShader = mustReplace(
    shader.fragmentShader,
    "#include <color_fragment>",
    `#include <color_fragment>
diffuseColor.rgb *= vWall;
float fcSide = step(0.55, 1.0 - abs(vObjNormal.y));
float fcRows = max(vFloors, 2.0);
float fcCols = max(vCols, 2.0);
vec2 fcCell = vec2(vUv.x * fcCols, vUv.y * fcRows);
vec2 fcFract = fract(fcCell);
vec2 fcFw = fwidth(fcCell);
float fcWinX = smoothstep(0.16 - fcFw.x, 0.16 + fcFw.x, fcFract.x) * (1.0 - smoothstep(0.84 - fcFw.x, 0.84 + fcFw.x, fcFract.x));
float fcWinY = smoothstep(0.2 - fcFw.y, 0.2 + fcFw.y, fcFract.y) * (1.0 - smoothstep(0.8 - fcFw.y, 0.8 + fcFw.y, fcFract.y));
float fcWin = fcWinX * fcWinY;
float fcHash = fract(sin(dot(floor(fcCell) + vSeed, vec2(127.1, 311.7))) * 43758.5453);
float fcLit = step(vLit, fcHash);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.22, fcWin * fcSide);
diffuseColor.rgb = mix(diffuseColor.rgb, vWindow, fcWin * fcLit * fcSide);`,
  );
  shader.fragmentShader = mustReplace(
    shader.fragmentShader,
    "#include <emissivemap_fragment>",
    `#include <emissivemap_fragment>
totalEmissiveRadiance += vWall * 0.045;
totalEmissiveRadiance += vWindow * fcWin * fcLit * fcSide * 1.2;`,
  );
}

function injectTint(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = mustReplace(
    shader.vertexShader,
    "#include <common>",
    `#include <common>
attribute vec3 aColor;
varying vec3 vTint;`,
  );
  shader.vertexShader = mustReplace(
    shader.vertexShader,
    "#include <begin_vertex>",
    `#include <begin_vertex>
vTint = aColor;`,
  );
  shader.fragmentShader = mustReplace(
    shader.fragmentShader,
    "#include <common>",
    `#include <common>
varying vec3 vTint;`,
  );
  shader.fragmentShader = mustReplace(
    shader.fragmentShader,
    "#include <color_fragment>",
    `#include <color_fragment>
diffuseColor.rgb *= vTint;`,
  );
}

function windowMaterial(tier: Tier): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: BODY_SURFACE[tier].roughness,
    metalness: BODY_SURFACE[tier].metalness,
  });
  material.defines = { USE_UV: "" };
  material.onBeforeCompile = (shader) => injectWindows(shader);
  return material;
}

function tintMaterial(tier: Tier): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: ROOF_SURFACE[tier].roughness,
    metalness: ROOF_SURFACE[tier].metalness,
  });
  material.onBeforeCompile = (shader) => injectTint(shader);
  return material;
}

function addColor(geometry: THREE.BufferGeometry, capacity: number, name: string) {
  geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
}

function addFloat(geometry: THREE.BufferGeometry, capacity: number, name: string) {
  geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
}

function makeMesh(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, pickable: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  if (!pickable) mesh.raycast = () => undefined;
  return mesh;
}

export class CityScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer: CSS2DRenderer;
  private readonly controls: OrbitControls;
  private readonly clock = new THREE.Clock();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly offset = new THREE.Vector3();
  private readonly flyFromC = new THREE.Vector3();
  private readonly flyToC = new THREE.Vector3();
  private readonly flyFromT = new THREE.Vector3();
  private readonly flyToT = new THREE.Vector3();
  private readonly groundUniforms: {
    uLot: { value: number };
    uDowntownRing: { value: number };
    uMidtownRing: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uCam: { value: THREE.Vector2 };
  };
  private readonly ring: THREE.Mesh;
  private readonly homeRing: THREE.Mesh;
  private readonly homeLight: THREE.PointLight;
  private readonly districtLabels: CSS2DObject[];
  private readonly label: CSS2DObject;
  private readonly labelEl: HTMLDivElement;
  private readonly sky: THREE.Mesh;
  private readonly stars: THREE.Points;
  private readonly fog: THREE.FogExp2;
  private bundles: Record<Tier, Bundle>;
  private readonly sponsors: SponsorLayer;
  private readonly upgradeLayer: UpgradeLayer;
  private upgrades = new Map<string, Set<string>>();
  private onSponsor: (pose: Pose) => void = () => undefined;
  private onImpression: (slotId: string, campaignId: string) => void = () => undefined;
  private sponsorPoses: Pose[] = [];
  private residents: ResidentDTO[] = [];
  private byHandle = new Map<string, ResidentDTO>();
  private thresholds: Thresholds = { downtownMaxIndex: 24, midtownMaxIndex: 120 };
  private filter: TierFilter = "all";
  private dataKey = "";
  private selected: string | null = null;
  private flyT = 1;
  private ringBase = 0;
  private homeBase = 0;
  private homeHandle: string | null = null;
  private disposed = false;
  private raf = 0;
  private pointerStart = { x: 0, y: 0 };
  private readonly resizeObserver: ResizeObserver;
  private readonly onPointerDown = (event: PointerEvent) => {
    this.pointerStart = { x: event.clientX, y: event.clientY };
    this.controls.autoRotate = false;
  };
  private readonly onPointerUp = (event: PointerEvent) => {
    if (Math.hypot(event.clientX - this.pointerStart.x, event.clientY - this.pointerStart.y) > 6) return;
    this.pick(event);
  };
  private readonly onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      return;
    }
    if (!this.raf && !this.disposed) this.frame();
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly onSelect: (handle: string | null) => void,
  ) {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    this.scene.background = new THREE.Color("#070b14");
    this.fog = new THREE.FogExp2(0x070b14, 0.011);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(coarse ? 52 : 42, 1, 0.1, 2800);
    this.camera.position.set(coarse ? 96 : 78, coarse ? 72 : 56, coarse ? 96 : 78);

    this.renderer = new THREE.WebGLRenderer({ antialias: !coarse, alpha: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x070b14, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.host.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.style.position = "absolute";
    this.labelRenderer.domElement.style.inset = "0";
    this.labelRenderer.domElement.style.pointerEvents = "none";
    this.host.appendChild(this.labelRenderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 4, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 420;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.screenSpacePanning = false;

    this.scene.add(new THREE.HemisphereLight(0xc9d6ff, 0x2a160e, coarse ? 0.72 : 0.95));
    const moon = new THREE.DirectionalLight(0xf7f4ff, coarse ? 1.7 : 2.15);
    moon.position.set(90, 140, 36);
    this.scene.add(moon);
    const warm = new THREE.DirectionalLight(0xffc7a2, coarse ? 0.28 : 0.48);
    warm.position.set(-48, 36, 90);
    this.scene.add(warm);
    const rim = new THREE.DirectionalLight(0xff4fa8, coarse ? 0.2 : 0.36);
    rim.position.set(-60, 28, -36);
    this.scene.add(rim);
    const plaza = new THREE.PointLight(0x7ee7ff, coarse ? 28 : 48, 120, 2);
    plaza.position.set(0, 12, 0);
    this.scene.add(plaza);

    this.groundUniforms = {
      uLot: { value: LOT_SPACING },
      uDowntownRing: { value: 2 },
      uMidtownRing: { value: 5 },
      uFogColor: { value: new THREE.Color("#070b14") },
      uFogDensity: { value: 0.011 },
      uCam: { value: new THREE.Vector2(78, 78) },
    };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.ShaderMaterial({
      uniforms: this.groundUniforms,
      toneMapped: false,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vWorld;
        uniform float uLot;
        uniform float uDowntownRing;
        uniform float uMidtownRing;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec2 uCam;
        void main() {
          float ix = floor(vWorld.x / uLot + 0.5);
          float iz = floor(vWorld.z / uLot + 0.5);
          float ring = max(abs(ix), abs(iz));
          vec3 downtown = vec3(0.035, 0.06, 0.095);
          vec3 midtown = vec3(0.075, 0.058, 0.038);
          vec3 suburbs = vec3(0.03, 0.048, 0.034);
          vec3 base = suburbs;
          if (ring <= uDowntownRing) base = downtown;
          else if (ring <= uMidtownRing) base = midtown;
          float sx = abs(fract(vWorld.x / uLot) - 0.5);
          float sz = abs(fract(vWorld.z / uLot) - 0.5);
          float street = 1.0 - smoothstep(0.008, 0.03, min(sx, sz));
          float plot = smoothstep(0.38, 0.46, max(sx, sz));
          vec3 outline = vec3(0.45, 0.78, 0.42);
          if (ring <= uDowntownRing) outline = vec3(0.35, 0.78, 0.95);
          else if (ring <= uMidtownRing) outline = vec3(0.95, 0.72, 0.38);
          vec3 col = mix(base, outline, plot * 0.55);
          col = mix(col, vec3(0.012, 0.016, 0.024), street * 0.85);
          float plazaGlow = smoothstep(28.0, 0.0, length(vWorld.xz));
          col += vec3(0.05, 0.16, 0.22) * plazaGlow;
          float far = smoothstep(uMidtownRing * uLot * 1.35, uMidtownRing * uLot * 4.2, length(vWorld.xz));
          col = mix(col, vec3(0.012, 0.015, 0.026), far);
          float dist = distance(vWorld.xz, uCam);
          float fogAmt = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }));
    ground.rotation.x = -Math.PI / 2;
    ground.frustumCulled = false;
    this.scene.add(ground);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(700, 28, 18),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            float h = normalize(vDir).y;
            vec3 top = vec3(0.008, 0.012, 0.038);
            vec3 mid = vec3(0.035, 0.028, 0.075);
            vec3 horizon = vec3(0.13, 0.05, 0.09);
            vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.28, h));
            col = mix(col, top, smoothstep(0.18, 0.75, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);

    const starCount = coarse ? 140 : 360;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random());
      const radius = 480;
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.cos(phi);
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({ color: 0xd5e2ff, size: 1.5, transparent: true, opacity: 0.75, depthWrite: false, sizeAttenuation: true }),
    );
    this.scene.add(this.stars);

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1, 64),
      new THREE.MeshBasicMaterial({ color: 0x7ee7ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.ring.frustumCulled = false;
    this.scene.add(this.ring);

    this.homeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.08, coarse ? 32 : 48),
      new THREE.MeshBasicMaterial({ color: 0x9af6ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    this.homeRing.rotation.x = -Math.PI / 2;
    this.homeRing.visible = false;
    this.homeRing.frustumCulled = false;
    this.scene.add(this.homeRing);
    this.homeLight = new THREE.PointLight(0x8ef6ff, 6, 22, 2);
    this.homeLight.visible = false;
    this.scene.add(this.homeLight);
    this.districtLabels = ["Downtown", "Midtown", "Suburbs"].map((name) => {
      const el = document.createElement("div");
      el.className = "city-district";
      el.textContent = name;
      const label = new CSS2DObject(el);
      label.center.set(0, 0.5);
      label.visible = false;
      this.scene.add(label);
      return label;
    });

    this.labelEl = document.createElement("div");
    this.labelEl.className = "city-label";
    this.label = new CSS2DObject(this.labelEl);
    this.label.center.set(0.5, 1);
    this.label.visible = false;
    this.scene.add(this.label);

    this.bundles = {
      downtown: this.mount("downtown", 128),
      midtown: this.mount("midtown", 128),
      suburbs: this.mount("suburbs", 128),
    };
    this.sponsors = new SponsorLayer(this.scene, (slotId, campaignId) => this.onImpression(slotId, campaignId));
    this.upgradeLayer = new UpgradeLayer(this.scene);

    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.host);
    this.resize();
    this.frame();
  }

  setData(residents: ResidentDTO[], thresholds: Thresholds) {
    this.thresholds = thresholds;
    const last = residents[residents.length - 1];
    let hash = 2166136261;
    for (const resident of residents) {
      const text = `${resident.index}:${resident.handle}:${resident.display}:${houseSeed(resident)}`;
      for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
    }
    const key = `${hash}:${thresholds.downtownMaxIndex}:${thresholds.midtownMaxIndex}`;
    if (key !== this.dataKey) {
      this.dataKey = key;
      this.residents = residents;
      this.byHandle = new Map(residents.map((resident) => [resident.handle, resident]));
      const grouped: Record<Tier, ResidentDTO[]> = { downtown: [], midtown: [], suburbs: [] };
      for (const resident of residents) grouped[tierForIndex(resident.index, thresholds)].push(resident);
      (Object.keys(grouped) as Tier[]).forEach((tier) => this.paintTier(this.bundles[tier], grouped[tier]));
      const ring = last ? spiralCoord(last.index).ring : 2;
      this.fog.density = THREE.MathUtils.clamp(0.0125 - ring * 0.00035, 0.0038, 0.0125);
      this.groundUniforms.uFogDensity.value = this.fog.density;
      this.controls.maxDistance = 120 + ring * LOT_SPACING * 2.4;
    }
    this.groundUniforms.uDowntownRing.value = spiralCoord(thresholds.downtownMaxIndex).ring;
    this.groundUniforms.uMidtownRing.value = spiralCoord(thresholds.midtownMaxIndex).ring;
    this.placeDistricts();
    if (this.homeHandle) this.setHome(this.homeHandle);
    this.upgradeLayer.sync(this.residents, this.upgrades, this.thresholds);
    if (this.selected) this.placeMarker(this.selected);
  }

  setCommerce(input: { poses: Pose[]; upgrades: Record<string, string[]>; onSponsor: (pose: Pose) => void; onImpression: (slotId: string, campaignId: string) => void }) {
    this.onSponsor = input.onSponsor;
    this.onImpression = input.onImpression;
    this.sponsors.setActivate((pose) => {
      if (pose.kind !== "card") this.focusSlot(pose.slotId);
      this.onSponsor(pose);
    });
    this.sponsorPoses = input.poses;
    this.sponsors.setPoses(input.poses);
    const next = new Map<string, Set<string>>();
    for (const [handle, list] of Object.entries(input.upgrades)) next.set(handle, new Set(list));
    const changed = next.size !== this.upgrades.size || [...next].some(([handle, list]) => {
      const prev = this.upgrades.get(handle);
      return !prev || prev.size !== list.size || [...list].some((item) => !prev.has(item));
    });
    this.upgrades = next;
    if (changed && this.residents.length > 0) {
      this.dataKey = "";
      this.setData(this.residents, this.thresholds);
    } else {
      this.upgradeLayer.sync(this.residents, this.upgrades, this.thresholds);
    }
  }

  focusSlot(slotId: string): boolean {
    const pose = this.sponsorPoses.find((item) => item.slotId === slotId && item.kind !== "card");
    if (!pose) return false;
    this.flyFromC.copy(this.camera.position);
    this.flyFromT.copy(this.controls.target);
    this.flyToT.set(pose.x, pose.y, pose.z);
    const back = pose.kind === "landmark" ? 26 : 18;
    const lift = pose.kind === "landmark" ? 14 : 8;
    this.flyToC.set(pose.x + back, pose.y + lift, pose.z + back);
    this.flyT = 0;
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    return true;
  }

  setFilter(filter: TierFilter) {
    this.filter = filter;
    (Object.keys(this.bundles) as Tier[]).forEach((tier) => {
      const bundle = this.bundles[tier];
      bundle.group.visible = bundle.body.count > 0 && (filter === "all" || filter === tier);
    });
  }

  setHome(handle: string | null) {
    const parsed = handle ? normalizeHandle(handle) : null;
    const key = parsed?.ok ? parsed.handle : null;
    this.homeHandle = key;
    const resident = key ? this.byHandle.get(key) : undefined;
    if (!resident) {
      this.homeRing.visible = false;
      this.homeLight.visible = false;
      return;
    }
    const lot = lotWorldPosition(resident.index);
    const tier = tierForIndex(resident.index, this.thresholds);
    const spec = buildingSpec(houseSeed(resident), tier);
    this.homeBase = Math.max(spec.width, spec.depth) * 0.85 + 2.4;
    this.homeRing.position.set(lot.x, 0.18, lot.z);
    this.homeRing.scale.setScalar(this.homeBase);
    this.homeRing.visible = true;
    this.homeLight.position.set(lot.x, 3.2, lot.z);
    this.homeLight.visible = true;
  }

  highlight(handle: string | null) {
    const parsed = handle ? normalizeHandle(handle) : null;
    const key = parsed?.ok ? parsed.handle : null;
    this.placeMarker(key);
  }

  focus(handle: string): boolean {
    const parsed = normalizeHandle(handle);
    const key = parsed.ok ? parsed.handle : handle.trim().toLowerCase();
    const resident = this.byHandle.get(key);
    if (!resident) return false;
    const tier = tierForIndex(resident.index, this.thresholds);
    const spec = buildingSpec(houseSeed(resident), tier);
    const lot = lotWorldPosition(resident.index);
    const span = Math.max(spec.height + spec.roofHeight + (spec.hasAntenna ? spec.antennaHeight : 0), 8);
    const distance = THREE.MathUtils.clamp(span * 1.25 + 22, 46, 130);
    const lookY = Math.min(Math.max(2.2, spec.height * 0.42), 14);
    this.flyFromC.copy(this.camera.position);
    this.flyFromT.copy(this.controls.target);
    this.flyToT.set(lot.x, lookY, lot.z);
    this.flyToC.set(lot.x + distance * 0.78, lookY + distance * 0.38, lot.z + distance * 0.78);
    this.flyT = 0;
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.placeMarker(key);
    return true;
  }

  frameCity() {
    const last = this.residents[this.residents.length - 1];
    const ring = last ? spiralCoord(last.index).ring : 2;
    const distance = 72 + ring * LOT_SPACING * 0.85;
    this.flyFromC.copy(this.camera.position);
    this.flyFromT.copy(this.controls.target);
    this.flyToC.set(distance, distance * 0.62, distance);
    this.flyToT.set(0, 4, 0);
    this.flyT = 0;
    this.controls.enabled = false;
    this.controls.autoRotate = false;
  }

  resize() {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (width < 2 || height < 2) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.5));
    this.renderer.setSize(width, height, false);
    this.labelRenderer.setSize(width, height);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.controls.dispose();
    (Object.values(this.bundles) as Bundle[]).forEach((bundle) => this.disposeBundle(bundle));
    this.sponsors.dispose();
    this.upgradeLayer.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
    this.homeRing.geometry.dispose();
    (this.homeRing.material as THREE.Material).dispose();
    this.homeLight.dispose();
    this.renderer.dispose();
    this.host.replaceChildren();
  }

  private mount(tier: Tier, capacity: number): Bundle {
    const group = new THREE.Group();
    group.name = tier;
    this.scene.add(group);
    return this.fill(group, tier, capacity);
  }

  private fill(group: THREE.Group, tier: Tier, capacity: number): Bundle {
    const bodyGeometry = new THREE.BoxGeometry(1, 1, 1);
    addColor(bodyGeometry, capacity, "aWall");
    addColor(bodyGeometry, capacity, "aWindow");
    addFloat(bodyGeometry, capacity, "aSeed");
    addFloat(bodyGeometry, capacity, "aFloors");
    addFloat(bodyGeometry, capacity, "aCols");
    addFloat(bodyGeometry, capacity, "aLit");
    const bodyMaterial = windowMaterial(tier);
    const body = makeMesh(bodyGeometry, bodyMaterial, capacity, true);

    const roofGeometry = tier === "midtown" ? new THREE.BoxGeometry(1, 1, 1) : new THREE.ConeGeometry(0.5, 1, tier === "downtown" ? 6 : 4);
    addColor(roofGeometry, capacity, "aColor");
    const roofMaterial = tintMaterial(tier);
    const roof = makeMesh(roofGeometry, roofMaterial, capacity, false);

    const plinthMaterial = new THREE.MeshStandardMaterial({ color: PLINTH[tier], roughness: 0.9, metalness: 0.02 });
    const plinth = makeMesh(new THREE.BoxGeometry(1, 1, 1), plinthMaterial, capacity, false);

    const materials: THREE.Material[] = [bodyMaterial, roofMaterial, plinthMaterial];
    const meshes: THREE.InstancedMesh[] = [body, roof, plinth];
    let antenna: THREE.InstancedMesh | null = null;
    let trunk: THREE.InstancedMesh | null = null;
    let crown: THREE.InstancedMesh | null = null;
    let pool: THREE.InstancedMesh | null = null;

    if (tier !== "suburbs") {
      const antennaMaterial = new THREE.MeshStandardMaterial({ color: 0xdbe7ff, metalness: 0.8, roughness: 0.25 });
      antenna = makeMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), antennaMaterial, capacity, false);
      materials.push(antennaMaterial);
      meshes.push(antenna);
    }
    if (tier === "suburbs") {
      const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x6b452c, roughness: 0.85 });
      const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x1f7a45, roughness: 0.75 });
      const poolMaterial = new THREE.MeshStandardMaterial({
        color: 0x3ad0e6,
        emissive: 0x114e5c,
        emissiveIntensity: 0.7,
        roughness: 0.15,
        metalness: 0.1,
      });
      trunk = makeMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), trunkMaterial, capacity, false);
      crown = makeMesh(new THREE.ConeGeometry(0.5, 1, 7), crownMaterial, capacity, false);
      pool = makeMesh(new THREE.BoxGeometry(1, 1, 1), poolMaterial, capacity, false);
      materials.push(trunkMaterial, crownMaterial, poolMaterial);
      meshes.push(trunk, crown, pool);
    }

    meshes.forEach((mesh) => group.add(mesh));
    return { tier, capacity, group, body, roof, plinth, antenna, trunk, crown, pool, meshes, materials };
  }

  private paintTier(bundle: Bundle, people: ResidentDTO[]) {
    if (people.length > bundle.capacity) {
      const next = capacityFor(people.length);
      bundle.group.clear();
      this.disposeBundle(bundle);
      const grown = this.fill(bundle.group, bundle.tier, next);
      this.bundles[bundle.tier] = grown;
      bundle = grown;
    }
    const ids: string[] = [];
    for (let index = 0; index < people.length; index++) {
      const resident = people[index]!;
      ids.push(resident.handle);
      this.writeHouse(bundle, index, resident);
    }
    bundle.body.userData.ids = ids;
    for (const mesh of bundle.meshes) {
      mesh.count = people.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
      if (people.length > 0) mesh.computeBoundingSphere();
      for (const name of ["aWall", "aWindow", "aColor", "aSeed", "aFloors", "aCols", "aLit"]) {
        const attribute = mesh.geometry.getAttribute(name);
        if (attribute) attribute.needsUpdate = true;
      }
    }
    bundle.group.visible = people.length > 0 && (this.filter === "all" || this.filter === bundle.tier);
  }

  private writeHouse(bundle: Bundle, index: number, resident: ResidentDTO) {
    const spec = buildingSpec(houseSeed(resident), bundle.tier);
    const lot = lotWorldPosition(resident.index);
    const base = 0.16 + spec.height;
    this.place(bundle.plinth, index, lot.x, 0.08, lot.z, Math.max(spec.width, spec.depth) + 1.5, 0.16, Math.max(spec.width, spec.depth) + 1.5, spec.yaw);
    this.place(bundle.body, index, lot.x, 0.16 + spec.height / 2, lot.z, spec.width, spec.height, spec.depth, spec.yaw);
    this.place(
      bundle.roof,
      index,
      lot.x,
      base + spec.roofHeight / 2,
      lot.z,
      spec.width * spec.roofScale,
      spec.roofHeight,
      spec.depth * spec.roofScale,
      spec.yaw,
    );
    const colors = cosmeticColors(spec, this.upgrades.get(resident.handle));
    this.paintAttr(bundle.body, "aWall", index, colors.wall);
    this.paintAttr(bundle.body, "aWindow", index, colors.window);
    this.paintAttr(bundle.roof, "aColor", index, colors.roof);
    (bundle.body.geometry.getAttribute("aSeed") as THREE.InstancedBufferAttribute).setX(index, spec.shaderSeed);
    (bundle.body.geometry.getAttribute("aFloors") as THREE.InstancedBufferAttribute).setX(index, spec.floors);
    (bundle.body.geometry.getAttribute("aCols") as THREE.InstancedBufferAttribute).setX(index, spec.columns);
    (bundle.body.geometry.getAttribute("aLit") as THREE.InstancedBufferAttribute).setX(index, colors.lit);

    if (bundle.antenna) {
      if (spec.hasAntenna) {
        this.place(bundle.antenna, index, lot.x, base + spec.roofHeight + spec.antennaHeight / 2, lot.z, 0.14, spec.antennaHeight, 0.14, 0);
      } else {
        this.hide(bundle.antenna, index);
      }
    }
    if (bundle.trunk && bundle.crown) {
      if (spec.hasTree) {
        this.offset.set(spec.width * 0.5 + 1.35, 0, 0.2).applyAxisAngle(this.up, spec.yaw);
        const trunkHeight = spec.treeHeight * 0.55;
        this.place(bundle.trunk, index, lot.x + this.offset.x, trunkHeight / 2, lot.z + this.offset.z, 0.16, trunkHeight, 0.16, 0);
        this.place(
          bundle.crown,
          index,
          lot.x + this.offset.x,
          trunkHeight + spec.treeHeight * 0.28,
          lot.z + this.offset.z,
          spec.treeHeight * 0.5,
          spec.treeHeight * 0.62,
          spec.treeHeight * 0.5,
          0,
        );
      } else {
        this.hide(bundle.trunk, index);
        this.hide(bundle.crown, index);
      }
    }
    if (bundle.pool) {
      if (spec.hasPool) {
        this.offset.set(-(spec.width * 0.5 + 2.05), 0, 0.35).applyAxisAngle(this.up, spec.yaw);
        this.place(bundle.pool, index, lot.x + this.offset.x, 0.1, lot.z + this.offset.z, 2.2, 0.1, 1.35, spec.yaw);
      } else {
        this.hide(bundle.pool, index);
      }
    }
  }

  private place(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number) {
    this.quaternion.setFromAxisAngle(this.up, yaw);
    this.position.set(x, y, z);
    this.scale.set(sx, sy, sz);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    mesh.setMatrixAt(index, this.matrix);
  }

  private hide(mesh: THREE.InstancedMesh, index: number) {
    this.place(mesh, index, 0, -30, 0, 0.0001, 0.0001, 0.0001, 0);
  }

  private paintAttr(mesh: THREE.InstancedMesh, name: string, index: number, hex: string) {
    this.color.set(hex);
    (mesh.geometry.getAttribute(name) as THREE.InstancedBufferAttribute).setXYZ(index, this.color.r, this.color.g, this.color.b);
  }

  private placeDistricts() {
    const downtown = spiralCoord(this.thresholds.downtownMaxIndex).ring;
    const midtown = Math.max(downtown + 1, spiralCoord(this.thresholds.midtownMaxIndex).ring);
    const spots = [Math.max(1, downtown), midtown, midtown + 2];
    this.districtLabels.forEach((label, index) => {
      const ring = spots[index] ?? midtown + 2;
      label.position.set(ring * LOT_SPACING + 2, 5, 1.5);
      label.visible = true;
    });
  }

  private placeMarker(handle: string | null) {
    if (!handle) {
      this.selected = null;
      this.ring.visible = false;
      this.label.visible = false;
      return;
    }
    const resident = this.byHandle.get(handle);
    if (!resident) return;
    const tier = tierForIndex(resident.index, this.thresholds);
    const spec = buildingSpec(houseSeed(resident), tier);
    const lot = lotWorldPosition(resident.index);
    this.selected = handle;
    this.ringBase = Math.max(spec.width, spec.depth) * 0.7 + 1.8;
    this.ring.position.set(lot.x, 0.26, lot.z);
    this.ring.scale.setScalar(this.ringBase);
    (this.ring.material as THREE.MeshBasicMaterial).color.set(tier === "downtown" ? 0x7ee7ff : tier === "midtown" ? 0xffb86b : 0x9be7b8);
    this.ring.visible = true;
    this.label.position.set(lot.x, 0.16 + spec.height + spec.roofHeight + 1.4, lot.z);
    this.labelEl.textContent = `@${resident.display}`;
    this.label.visible = true;
  }

  private pick(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const sponsored = this.sponsors.pick(this.raycaster);
    const bodies = (Object.values(this.bundles) as Bundle[]).map((bundle) => bundle.body);
    const hit = this.raycaster.intersectObjects(bodies, false)[0];
    if (sponsored && (!hit || sponsored.distance <= hit.distance)) {
      this.onSponsor(sponsored.pose);
      return;
    }
    if (!hit || hit.instanceId === undefined) {
      this.placeMarker(null);
      this.onSelect(null);
      return;
    }
    const ids = (hit.object.userData.ids ?? []) as string[];
    const handle = ids[hit.instanceId];
    if (!handle) return;
    this.placeMarker(handle);
    this.onSelect(handle);
  }

  private flyAdvance(dt: number) {
    if (this.flyT >= 1) return;
    this.flyT = Math.min(1, this.flyT + dt / 1.35);
    const eased = this.flyT * this.flyT * (3 - 2 * this.flyT);
    this.camera.position.lerpVectors(this.flyFromC, this.flyToC, eased);
    this.controls.target.lerpVectors(this.flyFromT, this.flyToT, eased);
    if (this.flyT >= 1) this.controls.enabled = true;
  }

  private frame = () => {
    if (this.disposed || document.hidden) {
      this.raf = 0;
      return;
    }
    const dt = Math.min(0.05, this.clock.getDelta());
    this.flyAdvance(dt);
    this.sponsors.tick(this.camera, performance.now(), dt * 1000);
    this.upgradeLayer.tick(performance.now());
    if (this.ring.visible && this.ringBase > 0) {
      const pulse = 1 + Math.sin(performance.now() * 0.004) * 0.045;
      this.ring.scale.setScalar(this.ringBase * pulse);
    }
    if (this.homeRing.visible && this.homeBase > 0) {
      const glow = 1 + Math.sin(performance.now() * 0.0025) * 0.06;
      this.homeRing.scale.setScalar(this.homeBase * glow);
    }
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
    this.groundUniforms.uCam.value.set(this.camera.position.x, this.camera.position.z);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.frame);
  };

  private disposeBundle(bundle: Bundle) {
    bundle.meshes.forEach((mesh) => mesh.geometry.dispose());
    bundle.materials.forEach((material) => material.dispose());
  }
}
