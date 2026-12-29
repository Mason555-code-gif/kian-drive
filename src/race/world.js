// A racing map on the main thread: same streaming and queries as the city, with its own land, road and landmarks.
import * as THREE from 'three';
import { G } from '../gfx/core.js';
import { World } from '../world/world.js';
import { waterMaterial } from '../world/materials.js';
import { Vegetation, Grass } from '../world/vegetation.js';
import { makePools } from '../world/props.js';
import { PROP } from '../world/plan.js';
import { MAPS } from './maps.js';
import { mark, gates } from './landmarks.js';

const NONE = { update() {}, live: [], near: null, inside: () => null, point: () => null, solids() {} };
export class RaceWorld extends World {
  constructor(main, map, track) { super(main.r, main.scene); this.main = main; this.M = MAPS[map]; this.track = track; this.race = true; this.conifer = map === 'swiss' ? 0.55 : map === 'sanfran' ? 0.2 : 0; }
  async load(progress) {
    const main = this.main, P = await this.begin({ t: 'race', map: this.M.id, track: this.track }, progress); if (this.dead) return; this.keep = ['tHeight', 'tBio', 'tLand', 'tLamp', 'uFold'].map((k) => [k, G[k].value]);
    this.adopt(P, main.terrain.mesh.material); this.gmat = main.gmat; this.bmat = main.bmat; this.pmat = main.pmat; this.wmat = main.wmat;
    this.ocean = new THREE.Mesh(main.ocean.geometry, this.wmat); this.ocean.scale.setScalar(15000); this.ocean.frustumCulled = false; this.ocean.renderOrder = 2; this.ocean.visible = !this.M.dry; this.ocean.userData.level = 0; this.waters = this.M.dry ? [] : [this.ocean]; this.root.add(this.ocean);
    if (P.lake) { const w = P.lake, m = waterMaterial(main.tex.water), oc = m.onBeforeCompile; m.onBeforeCompile = (s) => { oc(s); s.uniforms.uLevel = { value: w.y }; }; const g = new THREE.CircleGeometry(1, 64); g.rotateX(-Math.PI / 2); this.lake = new THREE.Mesh(g, m); this.lake.position.set(w.x, w.y, w.z); this.lake.scale.set(w.rx * 1.2, 1, w.rz * 1.2); this.lake.userData.level = w.y; this.lake.renderOrder = 2; this.waters.push(this.lake); this.root.add(this.lake); }
    this.makeItems(); this.makeRoadIndex(); this.makeBuildingIndex(); this.pools = makePools(P.props); for (const k in this.pools) this.root.add(this.pools[k].mesh);
    const fixed = []; for (const [t, sp] of [[PROP.TREE, 0], [PROP.PALM, 3]]) { const a = P.props[t]; if (a) for (let i = 0; i < a.length; i += 6) fixed.push([a[i], a[i + 1] - 0.05, a[i + 2], a[i + 4], sp === 3 ? 3 : a[i + 5] === 1 ? 1 : 0, (a[i + 3] / 6.3) % 1]); }
    this.veg = new Vegetation(this.r, this, fixed); this.root.add(this.veg.group); this.grass = new Grass(this); this.root.add(this.grass.group); this.venues = NONE; this.sights = []; this.quarters = []; this.cityNames = new Set(); this.cols = [];
    for (const l of P.lands) { const m = mark(l, this.root, this.pmat); if (!m) continue; if (m.anim) this.anims.push(m.anim); for (const c of m.col) this.cols.push({ c, x: l.x, z: l.z, cs: Math.cos(-(l.yaw || 0)), sn: Math.sin(-(l.yaw || 0)) }); }
    this.gates = gates(P.lands, this.M.id, this.root, this.pmat); this.lampInit(); this.road = this.lines[0];
  }
  place() { return this.M.name; }
  // Put the city's land back and free everything this map used
  dispose() {
    this.dead = true; if (this.worker) this.worker.terminate(); this.scene.remove(this.root); const mats = new Set([this.gmat, this.bmat, this.pmat, this.wmat, this.main.terrain.mesh.material]);
    this.root.traverse((o) => { if (o.geometry && o.geometry !== this.main.ocean.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && !mats.has(o.material)) o.material.dispose(); }); if (this.gates) this.gates.tex.dispose(); if (this.veg) { this.veg.imp.dispose(); this.veg.impN.dispose(); if (this.veg.mat.map) this.veg.mat.map.dispose(); }
    for (const [k, v] of this.keep || []) { if (G[k].value !== v && G[k].value && G[k].value.dispose && k !== 'tLamp') G[k].value.dispose(); G[k].value = v; } if (this.lampRT) this.lampRT.dispose(); this.items = [];
  }
}
