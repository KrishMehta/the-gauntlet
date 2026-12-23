import * as T from 'three';

type Cell = { count: number; start: number; bounds: T.Box3 };
const matrix = new T.Matrix4(),
  frustum = new T.Frustum(),
  pt = new T.Vector3();

function bind(mesh: T.Mesh, geometry: T.BufferGeometry, cells: Cell[]) {
  const first = cells[0].start,
    last = cells[cells.length - 1];
  const box = new T.Box3();
  for (const cell of cells) box.union(cell.bounds);
  const local = new T.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) local.setAttribute(name, a);
  local.setIndex(new T.BufferAttribute(geometry.index!.array.subarray(first, last.start + last.count), 1));
  local.boundingBox = box;
  local.boundingSphere = box.getBoundingSphere(new T.Sphere());
  mesh.geometry = local;
  // A depth pass has its own camera. Re-evaluate the range for both the sun
  // and the player, so off-camera objects continue casting visible shadows.
  const clip = (camera: T.Camera) => {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(matrix);
    let lo = 0,
      hi = cells.length - 1;
    while (lo <= hi && !frustum.intersectsBox(cells[lo].bounds)) lo++;
    while (lo <= hi && !frustum.intersectsBox(cells[hi].bounds)) hi--;
    if (lo > hi) {
      local.setDrawRange(0, 0);
      return;
    }
    local.setDrawRange(cells[lo].start - first, cells[hi].start + cells[hi].count - cells[lo].start);
  };
  mesh.onBeforeRender = (_r, _s, camera) => clip(camera);
  mesh.onBeforeShadow = (_r, _o, _camera, sun) => clip(sun);
}

/** Spatially sort indexed triangles into strips without duplicating vertices.
 * Omitting a whole cell requires *all three vertices* to be outside the view.
 * Long stone faces use a handful of strips sharing their vertex buffers. */
export function partition(mesh: T.Mesh) {
  const g = mesh.geometry,
    src = g.index?.array;
  if (!src || src.length < 8000 || g.groups.length) return [mesh];
  if (!g.boundingBox) g.computeBoundingBox();
  const extent = g.boundingBox!.getSize(pt).toArray(),
    low = g.boundingBox!.min.toArray();
  const [a, b] = [0, 1, 2].sort((i, j) => extent[j] - extent[i]);
  const wall = mesh.name === 'Gneiss wall';
  const nx = wall ? 6 : src.length > 109000 && extent[b] > 13 ? 3 : 1;
  const ny = Math.max(1, Math.min(32, Math.ceil(extent[a] / (wall ? 4 : 2.76))));
  if (nx * ny < 2) return [mesh];
  const cells: Cell[] = Array.from({ length: nx * ny }, () => ({ start: 0, count: 0, bounds: new T.Box3() }));
  const ids = new Uint16Array(src.length / 3);
  const p = g.attributes.position.array;
  const factorA = ny / ((extent[a] + 0.0001) * 3),
    factorB = nx / ((extent[b] + 0.0001) * 3);
  for (let t = 0; t < src.length; t += 3) {
    const x = src[t] * 3,
      y = src[t + 1] * 3,
      z = src[t + 2] * 3;
    const i = Math.floor((p[x + a] + p[y + a] + p[z + a] - 3 * low[a]) * factorA);
    const j = Math.floor((p[x + b] + p[y + b] + p[z + b] - 3 * low[b]) * factorB);
    const k = j * ny + i;
    const cell = cells[k];
    cell.count += 3;
    ids[t / 3] = k;
    cell.bounds.expandByPoint(pt.fromArray(p, x));
    cell.bounds.expandByPoint(pt.fromArray(p, y));
    cell.bounds.expandByPoint(pt.fromArray(p, z));
  }
  let count = 0;
  for (const cell of cells) {
    cell.start = count;
    count += cell.count;
    cell.count = 0;
  }
  const sorted = src.slice();
  for (let t = 0; t < src.length; t += 3) {
    const cell = cells[ids[t / 3]],
      j = cell.start + cell.count;
    sorted[j] = src[t];
    sorted[j + 1] = src[t + 1];
    sorted[j + 2] = src[t + 2];
    cell.count += 3;
  }
  g.setIndex(new T.BufferAttribute(sorted, 1));
  const output: T.Mesh[] = [];
  for (let i = 0; i < nx; i++) {
    const span = cells.slice(i * ny, (i + 1) * ny).filter(s => s.count > 0);
    if (!span.length) continue;
    const copy = output.length ? mesh.clone(false) : mesh;
    bind(copy, g, span);
    output.push(copy);
  }
  return output;
}
