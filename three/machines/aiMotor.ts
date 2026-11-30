/**
 * Swap the procedural motor inside a machine model for the image-to-3D motor (public/models/props/motor.glb).
 * The new mesh is fitted to the old motor's box: longest axis onto longest axis, scaled to its size.
 * Works on a cloned machine scene; `restore` puts the original back.
 */
import * as THREE from "three";

export function swapMotor(machine: THREE.Object3D, motorScene: THREE.Object3D): () => void {
  const motor = machine.getObjectByName("Motor");
  if (!motor || !motor.parent) return () => {};
  machine.updateMatrixWorld(true);
  // box of the old motor in its parent's space
  const parent = motor.parent;
  const toParent = new THREE.Matrix4().copy(parent.matrixWorld).invert();
  const box = new THREE.Box3();
  motor.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toParent, m.matrixWorld)));
  });
  if (box.isEmpty()) return () => {};
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const model = motorScene.clone(true);
  model.updateMatrixWorld(true);
  const mbox = new THREE.Box3().setFromObject(model);
  const msize = mbox.getSize(new THREE.Vector3());
  const mcenter = mbox.getCenter(new THREE.Vector3());
  // the motor model's long axis (its shaft) goes along the old motor's long axis
  const axes = ["x", "y", "z"] as const;
  const longOld = axes.reduce((a, b) => (size[b] > size[a] ? b : a));
  const longNew = axes.reduce((a, b) => (msize[b] > msize[a] ? b : a));
  const wrap = new THREE.Group();
  wrap.name = "Motor_AI";
  model.position.sub(mcenter);
  const holder = new THREE.Group();
  holder.add(model);
  const unit = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  holder.quaternion.setFromUnitVectors(unit[longNew], unit[longOld]);
  wrap.add(holder);
  // scale: long axis to the old length, the cross-section to the old diameter
  holder.updateMatrixWorld(true);
  const rbox = new THREE.Box3().setFromObject(holder);
  const rsize = rbox.getSize(new THREE.Vector3());
  wrap.scale.set(size.x / rsize.x, size.y / rsize.y, size.z / rsize.z);
  wrap.position.copy(center);
  parent.add(wrap);
  motor.visible = false;
  return () => {
    parent.remove(wrap);
    motor.visible = true;
  };
}
