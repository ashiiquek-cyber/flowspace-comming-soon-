import * as THREE from 'three';
import type { ProjectItem } from '../data/projects';

// X is a fraction of the available half-width. Y and Z are tower-world units.
const stream = new THREE.CatmullRomCurve3([
  [-0.37, 3.4, 8], [-0.76, 4.8, 5], [-0.55, 7.8, -3],
  [-0.12, 8.1, -8], [0.54, 8.7, -6], [0.77, 7.2, 1],
  [0.62, 4.8, 6], [0.38, 4.1, 8],
].map(([x, y, z]) => new THREE.Vector3(x, y, z)), true, 'catmullrom', 0.45);

export function createPaperFlight(projects: ProjectItem[], scene: THREE.Scene, redraw: () => void) {
  let disposed = false;
  const loader = new THREE.TextureLoader();
  const back = new THREE.MeshStandardMaterial({ color: 0xf6f2e9, roughness: 1, side: THREE.BackSide });
  const prints = projects.map((project) => {
    const geometry = new THREE.PlaneGeometry(1, 1, 14, 9);
    const face = new THREE.MeshStandardMaterial({ roughness: 1 });
    const sheet = new THREE.Mesh(geometry, face);
    sheet.add(new THREE.Mesh(geometry, back));
    sheet.visible = false;
    sheet.userData.projectId = project.id;
    scene.add(sheet);
    return { project, sheet, geometry, face, requested: false, lastBend: -1 };
  });
  const point = new THREE.Vector3();
  let orbit = 0;
  const orbitSeconds = 22;

  function update(progress: number, warm: boolean, width: number, mobile: boolean, elapsedSeconds: number) {
    const count = mobile ? 2 : prints.length;
    const reveal = THREE.MathUtils.smoothstep(progress, 0, 0.45);
    if (progress === 0) orbit = 0;
    else orbit = (orbit + elapsedSeconds * reveal / orbitSeconds) % 1;

    prints.forEach((print, i) => {
      if (i >= count) { print.sheet.visible = false; return; }
      if (warm && !print.requested) {
        print.requested = true;
        loader.load(print.project.image.replace('-1600.webp', '-640.webp'), (texture) => {
          if (disposed) { texture.dispose(); return; }
          texture.colorSpace = THREE.SRGBColorSpace;
          const ratio = texture.image.width / texture.image.height;
          texture.repeat.set(Math.min(1, 1.5 / ratio), Math.min(1, ratio / 1.5));
          texture.offset.set((1 - texture.repeat.x) / 2, (1 - texture.repeat.y) / 2);
          print.face.map = texture;
          print.face.needsUpdate = true;
          redraw();
        });
      }
      const entry = THREE.MathUtils.smoothstep(progress, i * 0.055, i * 0.055 + 0.22);
      const t = (1 + orbit + 0.34 * reveal - i / count) % 1;
      print.sheet.visible = entry > 0 && !!print.face.map;
      if (!print.sheet.visible) return;

      stream.getPoint(t, point);
      const span = Math.min(width * (mobile ? 0.34 : 0.2), 11) * entry;
      print.sheet.position.set(point.x * width * 0.5, point.y + Math.sin(i * 2) * 1.15, point.z);
      print.sheet.scale.set(span, span / 1.5, span);
      // A turn exposes the unprinted back. The lead sheet opens toward the viewer at rest.
      const phase = t * Math.PI * 2;
      const bank = (1 - Math.cos(phase)) * 0.5;
      const turn = Math.exp(-((t - 0.56) ** 2) / 0.012);
      print.sheet.rotation.set(-0.15 + bank * 0.22, -0.18 + 2.65 * turn,
        0.06 + bank * Math.sin(phase + i) * 0.22);
      if (t === print.lastBend) return;
      print.lastBend = t;
      const vertices = print.geometry.attributes.position;
      const flex = 0.035 + bank * 0.12;
      for (let v = 0; v < vertices.count; v++) {
        const x = vertices.getX(v), y = vertices.getY(v);
        // Phase travels diagonally: the leading corner lifts before the trailing edge.
        vertices.setZ(v, flex * (0.22 + (x + 0.5) ** 2) * Math.sin(4 * x + 2 * y - 2 * phase + i));
      }
      vertices.needsUpdate = true;
      print.geometry.computeVertexNormals();
    });
  }

  return {
    update,
    dispose() {
      disposed = true;
      back.dispose();
      prints.forEach(({ face, geometry, sheet }) => {
        scene.remove(sheet);
        geometry.dispose();
        face.map?.dispose();
        face.dispose();
      });
    },
  };
}
