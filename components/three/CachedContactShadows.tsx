"use client";

/**
 * drei's ContactShadows, split in two so it looks the same but costs far less:
 * - everything that never moves (track, walls, supports, venue) is drawn into a cached depth image, again only
 *   when that part of the scene changes (something appears/disappears or finishes loading);
 * - each frame the cache is copied and only the moving objects (machines, the pit) are drawn on top, then the
 *   same blur passes as drei.
 * Before, the whole venue (~200 draw calls) was redrawn from below every frame just for the shadow.
 *
 * Moving objects register themselves with useDynamicShadowCaster(ref).
 */
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CopyShader, HorizontalBlurShader, VerticalBlurShader } from "three-stdlib";

const dynamicCasters = new Set<THREE.Object3D>();

export function useDynamicShadowCaster(ref: RefObject<THREE.Object3D | null>, enabled = true) {
  useEffect(() => {
    const o = ref.current;
    if (!o || !enabled) return;
    dynamicCasters.add(o);
    return () => {
      dynamicCasters.delete(o);
    };
  }, [ref, enabled]);
}

/** visible meshes (and their geometry) outside the moving objects: changes when something static appears, hides, loads or is rebuilt */
function staticSignature(o: THREE.Object3D): number {
  if (!o.visible || dynamicCasters.has(o)) return 0;
  const mesh = o as THREE.Mesh;
  let n = mesh.isMesh ? o.id + mesh.geometry.id * 7919 : 0;
  for (const c of o.children) n += staticSignature(c);
  return n;
}

export default function CachedContactShadows({
  scale = 10,
  opacity = 1,
  blur = 1,
  far = 10,
  resolution = 512,
  color = "#000000",
  position,
}: {
  scale?: number;
  opacity?: number;
  blur?: number;
  far?: number;
  resolution?: number;
  color?: string;
  position?: [number, number, number];
}) {
  const ref = useRef<THREE.Group>(null);
  const shadowCamera = useRef<THREE.OrthographicCamera>(null);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const width = scale;
  const height = scale;
  const res = useMemo(() => {
    const target = () => {
      const t = new THREE.WebGLRenderTarget(resolution, resolution);
      t.texture.generateMipmaps = false;
      return t;
    };
    const renderTarget = target();
    const renderTargetBlur = target();
    const staticTarget = target();
    const planeGeometry = new THREE.PlaneGeometry(width, height).rotateX(Math.PI / 2);
    const blurPlane = new THREE.Mesh(planeGeometry);
    const depthMaterial = new THREE.MeshDepthMaterial();
    depthMaterial.depthTest = depthMaterial.depthWrite = false;
    depthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms = { ...shader.uniforms, ucolor: { value: new THREE.Color(color) } };
      shader.fragmentShader = shader.fragmentShader.replace("void main() {", "uniform vec3 ucolor;\nvoid main() {");
      shader.fragmentShader = shader.fragmentShader.replace("vec4( vec3( 1.0 - fragCoordZ ), opacity );", "vec4( ucolor * fragCoordZ * 2.0, ( 1.0 - fragCoordZ ) * 1.0 );");
    };
    const horizontalBlurMaterial = new THREE.ShaderMaterial(HorizontalBlurShader);
    const verticalBlurMaterial = new THREE.ShaderMaterial(VerticalBlurShader);
    const copyMaterial = new THREE.ShaderMaterial(CopyShader);
    copyMaterial.blending = THREE.NoBlending;
    verticalBlurMaterial.depthTest = horizontalBlurMaterial.depthTest = copyMaterial.depthTest = false;
    return { renderTarget, renderTargetBlur, staticTarget, planeGeometry, blurPlane, depthMaterial, horizontalBlurMaterial, verticalBlurMaterial, copyMaterial };
  }, [resolution, width, height, color]);
  useEffect(
    () => () => {
      for (const d of [res.renderTarget, res.renderTargetBlur, res.staticTarget, res.planeGeometry, res.depthMaterial, res.horizontalBlurMaterial, res.verticalBlurMaterial, res.copyMaterial]) d.dispose();
    },
    [res],
  );

  const sig = useRef(-1);
  const frame = useRef(0);
  const hidden = useMemo(() => [] as THREE.Object3D[], []);
  const layer = useMemo(() => new THREE.Layers(), []);

  const blurShadows = (b: number) => {
    const { blurPlane, horizontalBlurMaterial: h, verticalBlurMaterial: v, renderTarget, renderTargetBlur } = res;
    const cam = shadowCamera.current!;
    blurPlane.visible = true;
    blurPlane.material = h;
    h.uniforms.tDiffuse.value = renderTarget.texture;
    h.uniforms.h.value = b / 256;
    gl.setRenderTarget(renderTargetBlur);
    gl.render(blurPlane, cam);
    blurPlane.material = v;
    v.uniforms.tDiffuse.value = renderTargetBlur.texture;
    v.uniforms.v.value = b / 256;
    gl.setRenderTarget(renderTarget);
    gl.render(blurPlane, cam);
    blurPlane.visible = false;
  };

  useFrame(() => {
    const cam = shadowCamera.current;
    const group = ref.current;
    if (!cam || !group) return;
    const background = scene.background;
    const override = scene.overrideMaterial;
    group.visible = false;
    scene.background = null;
    scene.overrideMaterial = res.depthMaterial;

    // 1) the static part, only when it changed (checked every 10 frames; a cheap walk over the scene graph)
    if (frame.current++ % 10 === 0) {
      const s = staticSignature(scene);
      if (s !== sig.current) {
        sig.current = s;
        hidden.length = 0;
        for (const o of dynamicCasters) {
          if (o.visible) {
            o.visible = false;
            hidden.push(o);
          }
        }
        gl.setRenderTarget(res.staticTarget);
        gl.render(scene, cam);
        for (const o of hidden) o.visible = true;
      }
    }

    // 2) copy the cached static depth, 3) draw only the moving objects over it (layer 31 on their meshes)
    res.blurPlane.visible = true;
    res.blurPlane.material = res.copyMaterial;
    res.copyMaterial.uniforms.tDiffuse.value = res.staticTarget.texture;
    gl.setRenderTarget(res.renderTarget);
    gl.render(res.blurPlane, cam);
    res.blurPlane.visible = false;
    if (dynamicCasters.size) {
      for (const o of dynamicCasters) o.traverse((c) => c.layers.enable(31));
      layer.mask = cam.layers.mask;
      cam.layers.set(31);
      const autoClear = gl.autoClear;
      gl.autoClear = false;
      gl.render(scene, cam);
      gl.autoClear = autoClear;
      cam.layers.mask = layer.mask;
    }

    blurShadows(blur);
    blurShadows(blur * 0.4);
    gl.setRenderTarget(null);
    group.visible = true;
    scene.overrideMaterial = override;
    scene.background = background;
  });

  return (
    <group rotation-x={Math.PI / 2} position={position} ref={ref}>
      <mesh geometry={res.planeGeometry} scale={[1, -1, 1]} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial transparent map={res.renderTarget.texture} opacity={opacity} depthWrite={false} />
      </mesh>
      <orthographicCamera ref={shadowCamera} args={[-width / 2, width / 2, height / 2, -height / 2, 0, far]} />
    </group>
  );
}
