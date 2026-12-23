import { Matrix4, Vector3, type BufferGeometry, type SkinnedMesh } from 'three';

/** The carving is worn on the belt during the climb and raised in the
 * rider viewer. Bind a private copy to the palm so it breathes and turns
 * with the hand, even when another Liam is displayed as a trial ghost. */
export function holdCarving(mesh: SkinnedMesh, belt: BufferGeometry) {
  const palm = mesh.skeleton.bones.findIndex(b => b.name === 'PalmR');
  const point = new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[palm].clone().invert());
  const carved = belt.clone();
  const axis = new Vector3(0, 0, 1);
  const grip = new Vector3(-0.059, -0.086, -0.054).applyAxisAngle(axis, 0.424);
  const aim = new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, -1), new Vector3(1, 0, 0));
  carved.translate(0.088, -1.094, -0.133);
  carved.rotateY(0.85);
  carved.applyMatrix4(aim);
  carved.rotateZ(0.424);
  point.add(grip);
  carved.translate(point.x, point.y, point.z);
  const { skinIndex, skinWeight } = carved.attributes;
  for (let i = 0; i < skinIndex.count; i++) {
    skinIndex.setXYZW(i, palm, 0, 0, 0);
    skinWeight.setXYZW(i, 1, 0, 0, 0);
  }
  return carved;
}
