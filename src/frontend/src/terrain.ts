import * as THREE from "three";

// Block type constants
export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WATER: 5,
  WOOD: 6,
  LEAVES: 7,
  GLASS: 8,
  SNOW: 9,
} as const;

export type BlockType = (typeof BLOCK)[keyof typeof BLOCK];

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 64;

// Block colors (R, G, B 0-255)
export const BLOCK_COLORS: Record<number, [number, number, number]> = {
  [BLOCK.AIR]: [0, 0, 0],
  [BLOCK.GRASS]: [76, 153, 50],
  [BLOCK.DIRT]: [134, 96, 67],
  [BLOCK.STONE]: [128, 128, 128],
  [BLOCK.SAND]: [220, 200, 130],
  [BLOCK.WATER]: [50, 100, 200],
  [BLOCK.WOOD]: [101, 67, 33],
  [BLOCK.LEAVES]: [30, 120, 30],
  [BLOCK.GLASS]: [180, 210, 240],
  [BLOCK.SNOW]: [230, 240, 255],
};

export const BLOCK_NAMES: Record<number, string> = {
  [BLOCK.GRASS]: "Grass",
  [BLOCK.DIRT]: "Dirt",
  [BLOCK.STONE]: "Stone",
  [BLOCK.SAND]: "Sand",
  [BLOCK.WATER]: "Water",
  [BLOCK.WOOD]: "Wood",
  [BLOCK.LEAVES]: "Leaves",
  [BLOCK.GLASS]: "Glass",
  [BLOCK.SNOW]: "Snow",
};

// Hotbar block types
export const HOTBAR_BLOCKS: BlockType[] = [
  BLOCK.GRASS,
  BLOCK.DIRT,
  BLOCK.STONE,
  BLOCK.SAND,
  BLOCK.WOOD,
  BLOCK.LEAVES,
  BLOCK.GLASS,
  BLOCK.SNOW,
  BLOCK.WATER,
];

// --- Simple hash-based noise (no external deps) ---
function hash(input: number): number {
  let n = ((input >> 16) ^ input) * 0x45d9f3b;
  n = ((n >> 16) ^ n) * 0x45d9f3b;
  n = (n >> 16) ^ n;
  return n;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + t * (b - a);
}

function grad(hash2: number, x: number, y: number): number {
  const h = hash2 & 3;
  const u = h < 2 ? x : y;
  const v = h < 2 ? y : x;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

function noise2d(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = fade(xf);
  const v = fade(yf);

  const aa = hash((hash(xi + seed * 127) + yi + seed * 31) & 0xffff) & 0xff;
  const ab =
    hash((hash(xi + seed * 127) + (yi + 1) + seed * 31) & 0xffff) & 0xff;
  const ba = hash((hash(xi + 1 + seed * 127) + yi + seed * 31) & 0xffff) & 0xff;
  const bb =
    hash((hash(xi + 1 + seed * 127) + (yi + 1) + seed * 31) & 0xffff) & 0xff;

  return lerp(
    lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u),
    lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u),
    v,
  );
}

function octaveNoise(
  x: number,
  y: number,
  octaves: number,
  persistence: number,
  scale: number,
  seed: number,
): number {
  let value = 0;
  let amplitude = 1;
  let frequency = scale;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    value += noise2d(x * frequency, y * frequency, seed + i * 7) * amplitude;
    max += amplitude;
    amplitude *= persistence;
    frequency *= 2;
  }
  return value / max;
}

// World data storage
export type ChunkMap = Map<string, Uint8Array>;

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function getBlock(
  chunks: ChunkMap,
  wx: number,
  wy: number,
  wz: number,
): number {
  if (wy < 0 || wy >= CHUNK_HEIGHT) return BLOCK.AIR;
  const cx = Math.floor(wx / CHUNK_SIZE);
  const cz = Math.floor(wz / CHUNK_SIZE);
  const key = chunkKey(cx, cz);
  const chunk = chunks.get(key);
  if (!chunk) return BLOCK.AIR;
  const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  return chunk[lx + lz * CHUNK_SIZE + wy * CHUNK_SIZE * CHUNK_SIZE];
}

export function setBlock(
  chunks: ChunkMap,
  wx: number,
  wy: number,
  wz: number,
  blockType: number,
): void {
  if (wy < 0 || wy >= CHUNK_HEIGHT) return;
  const cx = Math.floor(wx / CHUNK_SIZE);
  const cz = Math.floor(wz / CHUNK_SIZE);
  const key = chunkKey(cx, cz);
  let chunk = chunks.get(key);
  if (!chunk) return;
  const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  chunk[lx + lz * CHUNK_SIZE + wy * CHUNK_SIZE * CHUNK_SIZE] = blockType;
}

function placeTree(
  chunk: Uint8Array,
  cx: number,
  cz: number,
  lx: number,
  groundY: number,
  lz: number,
): void {
  const trunkHeight =
    4 + (Math.abs(hash((cx * 16 + lx) * 1000 + cz * 16 + lz)) % 3);
  // Place trunk
  for (let dy = 0; dy < trunkHeight; dy++) {
    const wy = groundY + dy;
    if (wy >= 0 && wy < CHUNK_HEIGHT) {
      chunk[lx + lz * CHUNK_SIZE + wy * CHUNK_SIZE * CHUNK_SIZE] = BLOCK.WOOD;
    }
  }
  // Place leaves cube 3x3x3 at top
  const leafY = groundY + trunkHeight;
  for (let dy = 0; dy < 3; dy++) {
    for (let dlx = -2; dlx <= 2; dlx++) {
      for (let dlz = -2; dlz <= 2; dlz++) {
        const nx = lx + dlx;
        const nz = lz + dlz;
        const ny = leafY + dy;
        if (
          nx >= 0 &&
          nx < CHUNK_SIZE &&
          nz >= 0 &&
          nz < CHUNK_SIZE &&
          ny >= 0 &&
          ny < CHUNK_HEIGHT
        ) {
          const idx = nx + nz * CHUNK_SIZE + ny * CHUNK_SIZE * CHUNK_SIZE;
          if (chunk[idx] === BLOCK.AIR) {
            chunk[idx] = BLOCK.LEAVES;
          }
        }
      }
    }
  }
}

export function generateChunk(
  cx: number,
  cz: number,
  seed: number,
): Uint8Array {
  const chunk = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
  const seedN = Number(seed) || 42;

  for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wx = cx * CHUNK_SIZE + lx;
      const wz = cz * CHUNK_SIZE + lz;

      // Generate height using octave noise
      const n = octaveNoise(wx, wz, 6, 0.5, 0.008, seedN);
      const baseHeight = 20 + Math.floor(n * 18);
      const groundY = Math.max(4, Math.min(baseHeight, CHUNK_HEIGHT - 10));

      // Fill blocks
      for (let wy = 0; wy < CHUNK_HEIGHT; wy++) {
        const idx = lx + lz * CHUNK_SIZE + wy * CHUNK_SIZE * CHUNK_SIZE;

        if (wy === 0) {
          chunk[idx] = BLOCK.STONE;
        } else if (wy < groundY - 4) {
          chunk[idx] = BLOCK.STONE;
        } else if (wy < groundY - 1) {
          // Sand near sea level, dirt elsewhere
          if (groundY < 10) {
            chunk[idx] = BLOCK.SAND;
          } else {
            chunk[idx] = BLOCK.DIRT;
          }
        } else if (wy < groundY) {
          if (groundY < 10) {
            chunk[idx] = BLOCK.SAND;
          } else {
            chunk[idx] = BLOCK.DIRT;
          }
        } else if (wy === groundY) {
          // Surface block
          if (groundY < 8) {
            chunk[idx] = BLOCK.SAND;
          } else if (groundY > 40) {
            chunk[idx] = BLOCK.SNOW;
          } else {
            chunk[idx] = BLOCK.GRASS;
          }
        } else {
          chunk[idx] = BLOCK.AIR;
        }
      }

      // Place trees randomly (only on grass terrain)
      if (groundY >= 10 && groundY <= 38) {
        const treeRand =
          Math.abs(hash((wx + seedN * 13) * 997 + wz * 3571)) % 100;
        if (treeRand < 3) {
          placeTree(chunk, cx, cz, lx, groundY + 1, lz);
        }
      }
    }
  }

  return chunk;
}

// Face normals and quad vertices for each of 6 faces
// +X, -X, +Y, -Y, +Z, -Z
const FACE_NORMALS: [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

// For each face: 4 vertices (local offsets from block origin 0,0,0)
const FACE_VERTS: [number, number, number][][] = [
  // +X face
  [
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
    [1, 0, 1],
  ],
  // -X face
  [
    [0, 0, 1],
    [0, 1, 1],
    [0, 1, 0],
    [0, 0, 0],
  ],
  // +Y face
  [
    [0, 1, 0],
    [0, 1, 1],
    [1, 1, 1],
    [1, 1, 0],
  ],
  // -Y face
  [
    [0, 0, 1],
    [0, 0, 0],
    [1, 0, 0],
    [1, 0, 1],
  ],
  // +Z face
  [
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
    [0, 0, 1],
  ],
  // -Z face
  [
    [0, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [1, 0, 0],
  ],
];

const NEIGHBOR_OFFSETS: [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

function getLocalBlock(
  chunk: Uint8Array,
  lx: number,
  ly: number,
  lz: number,
): number {
  if (ly < 0 || ly >= CHUNK_HEIGHT) return BLOCK.AIR;
  if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE)
    return BLOCK.AIR;
  return chunk[lx + lz * CHUNK_SIZE + ly * CHUNK_SIZE * CHUNK_SIZE];
}

export interface ChunkMesh {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
}

export function buildChunkMesh(
  chunk: Uint8Array,
  cx: number,
  cz: number,
): ChunkMesh | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  let vi = 0;

  for (let ly = 0; ly < CHUNK_HEIGHT; ly++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const blockType =
          chunk[lx + lz * CHUNK_SIZE + ly * CHUNK_SIZE * CHUNK_SIZE];
        if (blockType === BLOCK.AIR) continue;

        const wx = cx * CHUNK_SIZE + lx;
        const wz = cz * CHUNK_SIZE + lz;
        const wy = ly;

        const [r, g, b] = BLOCK_COLORS[blockType] || [128, 128, 128];
        const rf = r / 255;
        const gf = g / 255;
        const bf = b / 255;

        for (let f = 0; f < 6; f++) {
          const [nx, ny, nz] = NEIGHBOR_OFFSETS[f];
          const neighborType = getLocalBlock(chunk, lx + nx, ly + ny, lz + nz);

          // Only show face if neighbor is air (or at chunk edge)
          if (neighborType !== BLOCK.AIR && neighborType !== BLOCK.WATER)
            continue;
          // Also hide water-water faces
          if (blockType === BLOCK.WATER && neighborType === BLOCK.WATER)
            continue;

          const faceVerts = FACE_VERTS[f];
          const [fnx, fny, fnz] = FACE_NORMALS[f];

          // Slight AO: darken bottom and side faces
          let shade = 1.0;
          if (f === 3)
            shade = 0.5; // -Y (bottom)
          else if (f === 0 || f === 1)
            shade = 0.75; // X faces
          else if (f === 4 || f === 5) shade = 0.75; // Z faces
          // f===2 is top (+Y) = full brightness

          for (let v = 0; v < 4; v++) {
            const [vx, vy, vz] = faceVerts[v];
            positions.push(wx + vx, wy + vy, wz + vz);
            normals.push(fnx, fny, fnz);
            colors.push(rf * shade, gf * shade, bf * shade);
          }

          // Two triangles per quad
          indices.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
          vi += 4;
        }
      }
    }
  }

  if (vi === 0) return null;

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    vertexCount: vi,
  };
}

export function createThreeGeometry(mesh: ChunkMesh): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(mesh.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  return geo;
}
