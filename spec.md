# CraftPaper

## Current State
New project. No existing code.

## Requested Changes (Diff)

### Add
- A Minecraft-inspired 3D voxel game called "CraftPaper" built with React Three Fiber
- Procedurally generated terrain using simplex/perlin noise (grass, dirt, stone, sand, water, trees)
- First-person player controller: WASD movement, mouse look, jump (Space)
- Block interaction: left-click to break blocks, right-click to place blocks
- Hotbar with multiple block types (grass, dirt, stone, wood, leaves, sand, glass)
- Day/night cycle with dynamic lighting
- Simple inventory/hotbar HUD
- Pointer lock for immersive mouse control
- Collision detection so player doesn't fall through ground
- Backend: save player position and world seed per user session

### Modify
- N/A (new project)

### Remove
- N/A (new project)

## Implementation Plan
1. Backend: store world seed and player state (position, inventory) in Motoko
2. Frontend: React Three Fiber canvas with pointer lock controls
3. Terrain generation: chunk-based voxel world using noise, render only visible faces (face culling)
4. Player controller: WASD + mouse look + jump with gravity using useFrame
5. Block interaction: raycasting to detect target block, break/place on click
6. Hotbar UI: selected block indicator, keyboard 1-9 shortcuts
7. Day/night cycle: directional light animation
8. Optimize: instanced meshes or chunk geometry merging to keep performance stable
