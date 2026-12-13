# 3D house feature

This feature renders the simulated 3D house, its guided interior views and its simulated room controls.

`house-model.ts` holds the framework-independent room layout, viewpoints, camera limits and simulated device state ported from the legacy `Providence.html`. `house-scene.ts` builds the Three.js scene and is loaded lazily with the renderer, so the 3D code never enters the initial bundle. When WebGL is unavailable, or a viewer chooses it, the feature shows a 2D floor plan with the same controls.

Every control is simulated. The feature never contacts Home Assistant or a device. Room sizes and finishes are approximate. See the [3D house reference](../../../../docs/HOUSE-3D.md) for sources and confidence. Three.js is MIT licensed; see [THREE-LICENSE.txt](../../../../THREE-LICENSE.txt).
