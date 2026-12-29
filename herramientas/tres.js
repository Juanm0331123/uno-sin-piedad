// Lo que el juego usa de three.js. Con esto se arma publico/ring/tres.js:
//   npm i three@0.188.0 esbuild && npx esbuild herramientas/tres.js --bundle --minify --format=esm --outfile=publico/ring/tres.js
export {
  AddEquation, AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, CustomBlending, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler,
  ExtrudeGeometry, Group, HemisphereLight, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, NeutralToneMapping, NoToneMapping, OneFactor, OneMinusSrcAlphaFactor, PCFShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Scene, ShaderMaterial, ShadowMaterial,
  Shape, ShapePath, SphereGeometry, Texture, TorusGeometry, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer,
} from 'three';
export { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
