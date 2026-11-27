// Минимальная замена three/examples/jsm/utils/BufferGeometryUtils.js (r162, MIT):
// GLTFLoader нужна только toTrianglesDrawMode.
import { TrianglesDrawMode, TriangleFanDrawMode, TriangleStripDrawMode } from './three.module.min.js';

export function toTrianglesDrawMode(geometry, drawMode) {
  if (drawMode === TrianglesDrawMode) return geometry;
  if (drawMode !== TriangleFanDrawMode && drawMode !== TriangleStripDrawMode) return geometry;
  let index = geometry.getIndex();
  if (index === null) {
    const position = geometry.getAttribute('position');
    if (!position) return geometry;
    const ids = []; for (let i = 0; i < position.count; i++) ids.push(i);
    geometry.setIndex(ids); index = geometry.getIndex();
  }
  const n = index.count - 2, out = [];
  for (let i = 0; i < n; i++) {
    if (drawMode === TriangleFanDrawMode) out.push(index.getX(0), index.getX(i + 1), index.getX(i + 2));
    else if (i % 2 === 0) out.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    else out.push(index.getX(i + 2), index.getX(i + 1), index.getX(i));
  }
  const g = geometry.clone(); g.setIndex(out); g.clearGroups(); return g;
}
