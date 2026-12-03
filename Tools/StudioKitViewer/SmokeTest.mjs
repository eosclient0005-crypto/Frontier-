import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const Root = path.resolve('../..');
const Manifest = JSON.parse(fs.readFileSync(path.join(Root, 'Content/Geometry/StudioKit/StudioKitManifest.json')));
const Loader = new GLTFLoader();
let Faults = 0;

console.log('%s %s %s %s %s %s', 'PART'.padEnd(20), 'MESHES'.padStart(7), 'MATS'.padStart(5),
            'TRIS'.padStart(8), 'SIZE (mm, Y-up)'.padStart(22), 'VERDICT');
console.log('-'.repeat(86));

for (const Entry of Manifest.Parts) {
  const Bytes = fs.readFileSync(path.join(Root, Entry.Mesh));
  const Buffer_ = Bytes.buffer.slice(Bytes.byteOffset, Bytes.byteOffset + Bytes.byteLength);
  const Local = [];
  await new Promise((Resolve) => {
    Loader.parse(Buffer_, '', (Gltf) => {
      let Meshes = 0, Triangles = 0;
      const Materials = new Set();
      Gltf.scene.traverse((Node) => {
        if (!Node.isMesh) return;
        Meshes += 1;
        const Index = Node.geometry.getIndex();
        const Position = Node.geometry.getAttribute('position');
        const Normal = Node.geometry.getAttribute('normal');
        if (!Index) Local.push('no index buffer');
        if (!Normal) Local.push('no normals');
        if (Index && Position) {
          Triangles += Index.count / 3;
          let Worst = 0;
          for (let I = 0; I < Index.count; I++) Worst = Math.max(Worst, Index.getX(I));
          if (Worst >= Position.count) Local.push('index ' + Worst + ' >= ' + Position.count);
        }
        Materials.add(Node.material.name || '(unnamed)');
        if (Number.isNaN(Node.material.roughness)) Local.push('NaN roughness');
      });
      const Box = new THREE.Box3().setFromObject(Gltf.scene);
      const Size = Box.getSize(new THREE.Vector3());
      // GLB is Y-up: x -> x, y -> z(up), z -> -y.  Manifest Extent is Z-up x,y,z.
      const Want = Entry.Extent;
      const Got = [Size.x * 1000, Size.z * 1000, Size.y * 1000];
      for (let A = 0; A < 3; A++) {
        if (Math.abs(Got[A] - Want[A]) > 1.5) Local.push('axis ' + A + ' is ' + Got[A].toFixed(1) + ' not ' + Want[A]);
      }
      if (Math.round(Triangles) !== Entry.Triangles) Local.push('tris ' + Triangles + ' vs ' + Entry.Triangles);
      const Hover = Entry.Hover || 0;
      if (Math.abs(Box.min.y - Hover) > 1e-3) {
        Local.push('sits ' + ((Box.min.y - Hover) * 1000).toFixed(1) + ' mm off its declared plane (y=' +
                   Hover.toFixed(3) + ')');
      }
      console.log('%s %s %s %s %s %s', Entry.Name.padEnd(20), String(Meshes).padStart(7),
                  String(Materials.size).padStart(5), Triangles.toLocaleString().padStart(8),
                  Got.map((V) => Math.round(V)).join(' x ').padStart(22),
                  Local.length ? 'FAULT: ' + Local.join('; ') : 'ok');
      Faults += Local.length;
      Resolve();
    }, (Error_) => { console.log(Entry.Name, 'PARSE FAILED', Error_); Faults += 1; Resolve(); });
  });
}
console.log('-'.repeat(86));
console.log(Faults ? Faults + ' fault(s)'
    : 'All ' + Manifest.Parts.length + ' GLBs parse cleanly through the same loader the page uses.');
