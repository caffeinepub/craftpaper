import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { BLOCK, CHUNK_HEIGHT, CHUNK_SIZE, getBlock } from "./terrain";
import type { ChunkMap } from "./terrain";

export interface PlayerControls {
  positionRef: React.MutableRefObject<THREE.Vector3>;
  velocityRef: React.MutableRefObject<THREE.Vector3>;
  onGroundRef: React.MutableRefObject<boolean>;
}

const PLAYER_HEIGHT = 1.7;
const PLAYER_RADIUS = 0.3;
const GRAVITY = -25;
const JUMP_VELOCITY = 8;
const WALK_SPEED = 5;
const SPRINT_SPEED = 10;

// Check if a world position is solid
function isSolid(chunks: ChunkMap, x: number, y: number, z: number): boolean {
  const by = Math.floor(y);
  if (by < 0) return true;
  if (by >= CHUNK_HEIGHT) return false;
  const block = getBlock(chunks, Math.floor(x), by, Math.floor(z));
  return (
    block !== BLOCK.AIR &&
    block !== BLOCK.WATER &&
    block !== BLOCK.LEAVES &&
    block !== BLOCK.GLASS
  );
}

function isPositionFree(
  chunks: ChunkMap,
  x: number,
  y: number,
  z: number,
): boolean {
  // Check a capsule: feet at y, head at y + PLAYER_HEIGHT
  const offsets = [-PLAYER_RADIUS, PLAYER_RADIUS];
  for (const dx of offsets) {
    for (const dz of offsets) {
      if (isSolid(chunks, x + dx, y, z + dz)) return false;
      if (isSolid(chunks, x + dx, y + PLAYER_HEIGHT - 0.1, z + dz))
        return false;
    }
  }
  return true;
}

export function usePlayerController(
  chunksRef: React.MutableRefObject<ChunkMap>,
  isLocked: boolean,
) {
  const positionRef = useRef(new THREE.Vector3(8, 30, 8));
  const velocityRef = useRef(new THREE.Vector3(0, 0, 0));
  const onGroundRef = useRef(false);
  const keysRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      e.stopPropagation();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useFrame((state, delta) => {
    if (!isLocked) return;

    const dt = Math.min(delta, 0.1); // cap delta to prevent huge jumps
    const keys = keysRef.current;
    const pos = positionRef.current;
    const vel = velocityRef.current;

    // Get camera yaw (ignore pitch for movement)
    const camera = state.camera;
    const yaw = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ").y;

    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

    const isSprinting = keys.ShiftLeft || keys.ShiftRight;
    const speed = isSprinting ? SPRINT_SPEED : WALK_SPEED;

    let moveX = 0;
    let moveZ = 0;

    if (keys.KeyW || keys.ArrowUp) {
      moveX += forward.x;
      moveZ += forward.z;
    }
    if (keys.KeyS || keys.ArrowDown) {
      moveX -= forward.x;
      moveZ -= forward.z;
    }
    if (keys.KeyA || keys.ArrowLeft) {
      moveX -= right.x;
      moveZ -= right.z;
    }
    if (keys.KeyD || keys.ArrowRight) {
      moveX += right.x;
      moveZ += right.z;
    }

    // Normalize movement
    const movLen = Math.sqrt(moveX * moveX + moveZ * moveZ);
    if (movLen > 0) {
      moveX = (moveX / movLen) * speed;
      moveZ = (moveZ / movLen) * speed;
    }

    // Jump
    if (keys.Space && onGroundRef.current) {
      vel.y = JUMP_VELOCITY;
      onGroundRef.current = false;
    }

    // Apply gravity
    vel.y += GRAVITY * dt;

    // Horizontal velocity (no acceleration smoothing for simplicity)
    vel.x = moveX;
    vel.z = moveZ;

    // Move with collision
    const chunks = chunksRef.current;

    // X movement
    const newX = pos.x + vel.x * dt;
    if (isPositionFree(chunks, newX, pos.y, pos.z)) {
      pos.x = newX;
    } else {
      vel.x = 0;
    }

    // Z movement
    const newZ = pos.z + vel.z * dt;
    if (isPositionFree(chunks, pos.x, pos.y, newZ)) {
      pos.z = newZ;
    } else {
      vel.z = 0;
    }

    // Y movement
    const newY = pos.y + vel.y * dt;
    if (vel.y < 0) {
      // Falling - check feet
      if (isPositionFree(chunks, pos.x, newY, pos.z)) {
        pos.y = newY;
        onGroundRef.current = false;
      } else {
        // Hit ground
        pos.y = Math.floor(pos.y) + 0.001;
        vel.y = 0;
        onGroundRef.current = true;
      }
    } else if (vel.y > 0) {
      // Jumping - check head
      if (isPositionFree(chunks, pos.x, newY, pos.z)) {
        pos.y = newY;
        onGroundRef.current = false;
      } else {
        vel.y = 0;
      }
    }

    // Clamp Y (don't fall through world)
    if (pos.y < 1) {
      pos.y = 1;
      vel.y = 0;
      onGroundRef.current = true;
    }

    // Update camera position (eye level = pos.y + PLAYER_HEIGHT - 0.1)
    const eyeY = pos.y + PLAYER_HEIGHT - 0.1;
    camera.position.set(pos.x, eyeY, pos.z);

    // Ensure chunk around player is loaded
    const cx = Math.floor(pos.x / CHUNK_SIZE);
    const cz = Math.floor(pos.z / CHUNK_SIZE);

    // If player fell out of loaded chunks, reset
    if (!chunks.has(`${cx},${cz}`)) {
      // Teleport to a safe height
      pos.y = 35;
      vel.set(0, 0, 0);
    }
  });

  return { positionRef, velocityRef, onGroundRef };
}
