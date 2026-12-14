# 3D house feature

This feature renders the simulated 3D house, its guided interior views and its simulated room controls.

`house-model.ts` holds the framework-independent room layout, viewpoints, camera limits and simulated device state. The fictional public floor plan also appears in the offline `Providence.html` preview. `house-scene.ts` builds the Three.js scene and is loaded lazily with the renderer, so the 3D code never enters the initial bundle. When WebGL is unavailable, or a viewer chooses it, the feature shows a 2D floor plan with the same controls.

Every control is simulated. The feature never contacts Home Assistant or a device. The public model uses fictional dimensions and finishes. See the [3D house reference](../../../../docs/HOUSE-3D.md) for the local modelling process. Three.js is MIT licensed; see [THREE-LICENSE.txt](../../../../THREE-LICENSE.txt).

The scene imports Three.js from `three/src/*` instead of the package entry point so the renderer and shaders split into lazy chunks below the 275 kB per-script budget. These internal paths are not a supported API, so re-check the imports and chunk sizes on every Three.js upgrade. The scene draws only while the camera, a light or a device animation is changing, so an idle kiosk does no GPU work. The production build lists the Three.js MIT notice in `dist/3rdpartylicenses.txt`.
