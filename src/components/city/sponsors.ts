import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { noteVisibility, stalled, type ViewState } from "@/lib/impressions";
import type { Pose } from "@/lib/pose";

export class SponsorLayer {
  readonly group = new THREE.Group();
  private boards: THREE.Mesh[] = [];
  private labels: CSS2DObject[] = [];
  private views = new Map<string, ViewState>();
  private readonly loader = new THREE.TextureLoader();
  private houseTexture: THREE.Texture | null = null;
  private key = "";
  private readonly scratch = new THREE.Vector3();

  private onActivate: ((pose: Pose) => void) | null = null;

  constructor(
    scene: THREE.Scene,
    private readonly onImpression: (slotId: string, campaignId: string) => void,
  ) {
    this.loader.setCrossOrigin("anonymous");
    scene.add(this.group);
  }

  setActivate(fn: (pose: Pose) => void) {
    this.onActivate = fn;
  }

  setPoses(list: Pose[]) {
    const physical = list.filter((pose) => pose.kind !== "card");
    const key = physical.map((pose) => `${pose.slotId}:${pose.campaignId}:${pose.imageUrl ?? ""}:${pose.x.toFixed(1)}`).join("|");
    if (key === this.key) return;
    this.key = key;
    this.clear();
    for (const pose of physical) {
      if (pose.kind === "zone") this.addZone(pose);
      else this.addBoard(pose);
    }
  }

  pick(raycaster: THREE.Raycaster): { pose: Pose; distance: number } | null {
    const hit = raycaster.intersectObjects(this.boards, false)[0];
    const pose = hit?.object.userData.pose as Pose | undefined;
    if (!hit || !pose) return null;
    return { pose, distance: hit.distance };
  }

  pose(slotId: string): Pose | null {
    return (this.boards.find((mesh) => (mesh.userData.pose as Pose).slotId === slotId)?.userData.pose as Pose | undefined) ?? null;
  }

  tick(camera: THREE.Camera, now: number, dtMs: number) {
    if (stalled(dtMs)) {
      for (const [id, state] of this.views) this.views.set(id, { since: null, counted: state.counted });
    }
    for (const mesh of this.boards) {
      const pose = mesh.userData.pose as Pose;
      mesh.getWorldPosition(this.scratch);
      const distance = camera.position.distanceTo(this.scratch);
      this.scratch.project(camera);
      const visible = this.scratch.z < 1 && Math.abs(this.scratch.x) < 1.05 && Math.abs(this.scratch.y) < 1.05 && distance < 240;
      const decision = noteVisibility(this.views.get(pose.slotId), visible, now);
      this.views.set(pose.slotId, decision.next);
      if (decision.count) this.onImpression(pose.slotId, pose.campaignId);
    }
  }

  dispose() {
    this.clear();
    this.houseTexture?.dispose();
    this.group.removeFromParent();
  }

  private addBoard(pose: Pose) {
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(pose.kind === "landmark" ? new THREE.BoxGeometry(1, 1, 0.06) : new THREE.PlaneGeometry(1, 1), material);
    mesh.position.set(pose.x, pose.y, pose.z);
    mesh.scale.set(pose.width, pose.height, 1);
    mesh.rotation.y = pose.yaw;
    mesh.userData.pose = pose;
    this.group.add(mesh);
    this.boards.push(mesh);
    if (pose.kind === "landmark") this.addLandmark(pose);
    else this.addPole(pose);
    this.paint(material, pose.imageUrl);
  }

  private addPole(pose: Pose) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 1, 6),
      new THREE.MeshStandardMaterial({ color: 0xd5e4ff, metalness: 0.7, roughness: 0.3 }),
    );
    const mast = Math.max(1.6, pose.height * 0.85);
    pole.scale.y = mast;
    pole.position.set(pose.x, pose.y - pose.height * 0.5 - mast * 0.5, pose.z);
    this.group.add(pole);
  }

  private addLandmark(pose: Pose) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(7.4, 0.16, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x7ee7ff, toneMapped: false }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.28, 0);
    ring.userData.pose = pose;
    this.group.add(ring);
    this.boards.push(ring);
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(pose.width + 1.4, pose.height, 1.6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hit.position.set(pose.x, pose.y, pose.z);
    hit.rotation.y = pose.yaw;
    hit.userData.pose = pose;
    this.group.add(hit);
    this.boards.push(hit);
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(pose.width + 0.8, 0.4, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x102033, metalness: 0.4, roughness: 0.45 }),
    );
    plinth.position.set(pose.x, pose.y - pose.height / 2 - 0.2, pose.z);
    plinth.rotation.y = pose.yaw;
    this.group.add(plinth);
    const caption = document.createElement("div");
    caption.className = "city-label";
    caption.textContent = "District Zero";
    this.bindLabel(caption, pose);
    const label = new CSS2DObject(caption);
    label.position.set(pose.x, pose.y + pose.height / 2 + 0.8, pose.z);
    this.group.add(label);
    this.labels.push(label);
  }

  private addZone(pose: Pose) {
    const caption = document.createElement("div");
    caption.className = "city-label";
    caption.textContent = pose.zoneLabel || pose.advertiser;
    this.bindLabel(caption, pose);
    const label = new CSS2DObject(caption);
    label.position.set(pose.x, pose.y, pose.z);
    this.group.add(label);
    this.labels.push(label);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 0.4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }));
    hit.position.set(pose.x, pose.y, pose.z);
    hit.userData.pose = pose;
    this.group.add(hit);
    this.boards.push(hit);
  }

  private bindLabel(caption: HTMLDivElement, pose: Pose) {
    caption.style.pointerEvents = "auto";
    caption.style.cursor = "pointer";
    caption.addEventListener("click", (event) => {
      event.stopPropagation();
      this.onActivate?.(pose);
    });
  }

  private paint(material: THREE.MeshBasicMaterial, imageUrl: string | null) {
    const fallback = () => {
      material.map = this.houseMap();
      material.needsUpdate = true;
    };
    if (!imageUrl) {
      fallback();
      return;
    }
    const url = imageUrl.startsWith("/") ? new URL(imageUrl, window.location.origin).toString() : imageUrl;
    this.loader.load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        material.map = texture;
        material.needsUpdate = true;
      },
      undefined,
      fallback,
    );
  }

  private houseMap(): THREE.Texture {
    if (this.houseTexture) return this.houseTexture;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return new THREE.Texture();
    ctx.fillStyle = "#07111f";
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = "#7ee7ff";
    ctx.lineWidth = 6;
    ctx.strokeRect(16, 16, 480, 224);
    ctx.fillStyle = "#9fb4c9";
    ctx.font = "20px sans-serif";
    ctx.fillText("OPEN FOR A SPONSOR", 40, 78);
    ctx.fillStyle = "#f4f7ff";
    ctx.font = "42px sans-serif";
    ctx.fillText("Your brand here", 40, 140);
    ctx.fillStyle = "#7ee7ff";
    ctx.font = "20px sans-serif";
    ctx.fillText("follower city / advertise", 40, 190);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.houseTexture = texture;
    return texture;
  }

  private clear() {
    for (const mesh of this.boards) {
      mesh.geometry.dispose();
      const material = mesh.material;
      if (material instanceof THREE.Material) {
        const map = "map" in material ? (material.map as THREE.Texture | null) : null;
        if (map && map !== this.houseTexture) map.dispose();
        material.dispose();
      }
    }
    for (const child of [...this.group.children]) {
      if (child instanceof THREE.Mesh && !this.boards.includes(child)) {
        child.geometry.dispose();
        const material = child.material;
        if (material instanceof THREE.Material) material.dispose();
      }
      this.group.remove(child);
    }
    for (const label of this.labels) label.element.remove();
    this.boards = [];
    this.labels = [];
    this.views.clear();
  }
}
