import * as THREE from "three";
import { buildingSpec, houseSeed } from "@/lib/building";
import { lotWorldPosition, tierForIndex } from "@/lib/city";
import type { UpgradeId } from "@/lib/billing";
import type { ResidentDTO, Thresholds } from "@/lib/types";

type Owned = Map<string, Set<string>>;

export class UpgradeLayer {
  readonly group = new THREE.Group();
  private signature = "";
  private points: THREE.Points | null = null;
  private pointBase: Float32Array | null = null;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  sync(residents: ResidentDTO[], owned: Owned, thresholds: Thresholds) {
    const parts: string[] = [];
    for (const resident of residents) {
      const extras = owned.get(resident.handle);
      if (!extras || extras.size === 0) continue;
      parts.push(`${resident.handle}:${[...extras].sort().join(".")}`);
    }
    const signature = parts.sort().join("|");
    if (signature === this.signature) return;
    this.signature = signature;
    this.clearMeshes();
    const seeds: number[] = [];
    for (const resident of residents) {
      const extras = owned.get(resident.handle);
      if (!extras) continue;
      const tier = tierForIndex(resident.index, thresholds);
      const spec = buildingSpec(houseSeed(resident), tier);
      const lot = lotWorldPosition(resident.index);
      const top = 0.2 + spec.height + spec.roofHeight;
      if (extras.has("helipad")) this.helipad(lot.x, top + 0.15, lot.z, Math.max(spec.width, spec.depth));
      if (extras.has("garden")) this.garden(lot.x, top, lot.z, spec.width, extras.has("helipad"));
      if (extras.has("solar")) this.solar(lot.x, top + 0.05, lot.z, spec.width, spec.depth, spec.yaw, extras.has("helipad"));
      if (extras.has("gold")) this.goldRing(lot.x, lot.z, Math.max(spec.width, spec.depth));
      if (extras.has("particles")) seeds.push(lot.x, 1.2, lot.z);
    }
    this.makeParticles(seeds);
  }

  tick(now: number) {
    if (!this.points || !this.pointBase) return;
    const positions = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      const base = i * 3;
      const rise = ((now * 0.0004 + i * 0.17) % 1) * 8;
      positions.setXYZ(i, this.pointBase[base] + Math.sin(now * 0.001 + i) * 0.8, this.pointBase[base + 1] + rise, this.pointBase[base + 2] + Math.cos(now * 0.001 + i) * 0.8);
    }
    positions.needsUpdate = true;
  }

  dispose() {
    this.clearMeshes();
    this.group.removeFromParent();
  }

  private helipad(x: number, y: number, z: number, span: number) {
    const radius = Math.max(1.6, span * 0.34);
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.12, 20),
      new THREE.MeshStandardMaterial({ color: 0x243044, roughness: 0.45, metalness: 0.35 }),
    );
    pad.position.set(x, y, z);
    const mark = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.42, radius * 0.72, 24),
      new THREE.MeshBasicMaterial({ color: 0x7ee7ff, side: THREE.DoubleSide, toneMapped: false }),
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(x, y + 0.1, z);
    this.group.add(pad, mark);
  }

  private garden(x: number, y: number, z: number, width: number, shifted: boolean) {
    const ox = shifted ? width * 0.28 : 0;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.25, 1.1), new THREE.MeshStandardMaterial({ color: 0x6b452c, roughness: 0.9 }));
    bed.position.set(x + ox, y + 0.1, z);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 7), new THREE.MeshStandardMaterial({ color: 0x1f7a45, roughness: 0.7 }));
    crown.position.set(x + ox, y + 0.7, z);
    this.group.add(bed, crown);
  }

  private solar(x: number, y: number, z: number, width: number, depth: number, yaw: number, shifted: boolean) {
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(1.2, width * 0.45), 0.06, Math.max(0.8, depth * 0.35)),
      new THREE.MeshStandardMaterial({ color: 0x102033, metalness: 0.6, roughness: 0.25, emissive: 0x123044, emissiveIntensity: 0.4 }),
    );
    panel.position.set(x + (shifted ? -width * 0.22 : 0), y + 0.12, z);
    panel.rotation.y = yaw;
    this.group.add(panel);
  }

  private goldRing(x: number, z: number, span: number) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(Math.max(span, 2.4) * 0.72, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xf3d48a, toneMapped: false }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, 0.3, z);
    this.group.add(ring);
  }

  private makeParticles(seeds: number[]) {
    if (seeds.length === 0) return;
    const count = seeds.length / 3 * 10;
    const positions = new Float32Array(count * 3);
    let write = 0;
    for (let s = 0; s < seeds.length; s += 3) {
      for (let n = 0; n < 10; n++) {
        positions[write++] = seeds[s] ?? 0;
        positions[write++] = seeds[s + 1] ?? 0;
        positions[write++] = seeds[s + 2] ?? 0;
      }
    }
    this.pointBase = positions.slice();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffd36e, size: 0.35, transparent: true, opacity: 0.9, depthWrite: false }));
    this.group.add(this.points);
  }

  private clearMeshes() {
    for (const child of [...this.group.children]) {
      if (child instanceof THREE.Mesh || child instanceof THREE.Points) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
      this.group.remove(child);
    }
    this.points = null;
    this.pointBase = null;
  }
}

export function upgradeSet(owned: Record<string, string[]>): Map<string, Set<UpgradeId>> {
  const map = new Map<string, Set<UpgradeId>>();
  for (const [handle, list] of Object.entries(owned)) {
    map.set(handle, new Set(list.filter((item): item is UpgradeId => ["neon", "helipad", "garden", "solar", "particles", "gold"].includes(item))));
  }
  return map;
}
