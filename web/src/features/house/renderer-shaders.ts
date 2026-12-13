/**
 * Three.js shader source, requested in parallel with the renderer.
 * A separate entry lets the bundler emit the shaders as their own lazy chunk,
 * which keeps every 3D script below the 275 kB per-script budget.
 */
export { ShaderChunk } from "three/src/renderers/shaders/ShaderChunk.js";
