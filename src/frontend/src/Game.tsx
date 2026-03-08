import { PointerLockControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import {
  BLOCK,
  BLOCK_COLORS,
  BLOCK_NAMES,
  CHUNK_SIZE,
  HOTBAR_BLOCKS,
  buildChunkMesh,
  chunkKey,
  createThreeGeometry,
  generateChunk,
  getBlock,
  setBlock,
} from "./terrain";
import type { ChunkMap } from "./terrain";
import { usePlayerController } from "./usePlayer";

// biome-ignore lint/suspicious/noExplicitAny: drei PointerLockControls internal type
// biome-ignore lint/complexity/noBannedTypes: needed for ref type compatibility
type PLCRef = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// ─── Constants ──────────────────────────────────────────────────────────────
const RENDER_DISTANCE = 4;
const DAY_DURATION = 600;

// ─── Day/Night sky colors ────────────────────────────────────────────────────
function getSkyColor(t: number): THREE.Color {
  if (t < 0.2) {
    const f = t / 0.2;
    return new THREE.Color().lerpColors(
      new THREE.Color(0x020510),
      new THREE.Color(0xff7733),
      f,
    );
  }
  if (t < 0.3) {
    const f = (t - 0.2) / 0.1;
    return new THREE.Color().lerpColors(
      new THREE.Color(0xff7733),
      new THREE.Color(0x87ceeb),
      f,
    );
  }
  if (t < 0.7) {
    return new THREE.Color(0x87ceeb);
  }
  if (t < 0.8) {
    const f = (t - 0.7) / 0.1;
    return new THREE.Color().lerpColors(
      new THREE.Color(0x87ceeb),
      new THREE.Color(0xff5500),
      f,
    );
  }
  if (t < 0.9) {
    const f = (t - 0.8) / 0.1;
    return new THREE.Color().lerpColors(
      new THREE.Color(0xff5500),
      new THREE.Color(0x020510),
      f,
    );
  }
  return new THREE.Color(0x020510);
}

function getSunIntensity(t: number): number {
  if (t < 0.2 || t > 0.9) return 0.1;
  if (t < 0.3) return (t - 0.2) / 0.1;
  if (t > 0.8) return 1 - (t - 0.8) / 0.1;
  return 1.0;
}

// ─── Chunk Mesh Component ───────────────────────────────────────────────────
interface ChunkMeshProps {
  chunkData: Uint8Array;
  cx: number;
  cz: number;
  revision: number;
}

function ChunkMeshComponent({ chunkData, cx, cz, revision }: ChunkMeshProps) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision intentionally drives rebuild
  const geometry = useMemo(() => {
    const mesh = buildChunkMesh(chunkData, cx, cz);
    if (!mesh) return null;
    return createThreeGeometry(mesh);
  }, [chunkData, cx, cz, revision]);

  const material = useMemo(
    () =>
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.FrontSide,
      }),
    [],
  );

  if (!geometry) return null;
  return <mesh geometry={geometry} material={material} />;
}

// ─── Block Outline ───────────────────────────────────────────────────────────
interface BlockOutlineProps {
  position: THREE.Vector3 | null;
}

function BlockOutline({ position }: BlockOutlineProps) {
  const geoRef = useRef(new THREE.BoxGeometry(1.01, 1.01, 1.01));
  const matRef = useRef(new THREE.LineBasicMaterial({ color: 0x000000 }));

  if (!position) return null;
  return (
    <lineSegments position={position}>
      <edgesGeometry args={[geoRef.current]} />
      <primitive object={matRef.current} />
    </lineSegments>
  );
}

// ─── Scene (inside Canvas) ──────────────────────────────────────────────────
interface SceneProps {
  chunksRef: React.MutableRefObject<ChunkMap>;
  onChunkUpdate: (key: string) => void;
  isLocked: boolean;
  selectedBlock: number;
  onTimeUpdate: (t: number) => void;
  controlsRef: React.MutableRefObject<PLCRef>;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  renderedChunks: Map<string, { data: Uint8Array; revision: number }>;
}

function Scene({
  chunksRef,
  onChunkUpdate,
  isLocked,
  selectedBlock,
  onTimeUpdate,
  controlsRef,
  playerPosRef,
  renderedChunks,
}: SceneProps) {
  const { gl } = useThree();
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const timeRef = useRef(0.35);
  const targetBlockRef = useRef<THREE.Vector3 | null>(null);
  const [targetBlock, setTargetBlock] = useState<THREE.Vector3 | null>(null);

  const { positionRef } = usePlayerController(chunksRef, isLocked);

  // Sync playerPosRef with player position each frame
  useFrame(() => {
    playerPosRef.current.copy(positionRef.current);
  });

  // Set pixel ratio for performance
  useEffect(() => {
    gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }, [gl]);

  useFrame((state, delta) => {
    // Update day/night cycle
    timeRef.current = (timeRef.current + delta / DAY_DURATION) % 1;
    const t = timeRef.current;
    onTimeUpdate(t);

    const skyColor = getSkyColor(t);
    gl.setClearColor(skyColor, 1);

    if (sunRef.current) {
      const angle = t * Math.PI * 2;
      sunRef.current.position.set(
        Math.cos(angle) * 80,
        Math.sin(angle) * 80,
        40,
      );
      sunRef.current.intensity = getSunIntensity(t) * 1.2;
    }

    // DDA ray march for block targeting
    const dir = new THREE.Vector3();
    state.camera.getWorldDirection(dir);
    dir.normalize();
    const origin = state.camera.position.clone();

    let hit: THREE.Vector3 | null = null;
    const step = 0.1;
    for (let i = 1; i < 52; i++) {
      const p = origin.clone().addScaledVector(dir, step * i);
      const bx = Math.floor(p.x);
      const by = Math.floor(p.y);
      const bz = Math.floor(p.z);
      const bt = getBlock(chunksRef.current, bx, by, bz);
      if (bt !== BLOCK.AIR) {
        hit = new THREE.Vector3(bx + 0.5, by + 0.5, bz + 0.5);
        break;
      }
    }

    if (
      hit?.x !== targetBlockRef.current?.x ||
      hit?.y !== targetBlockRef.current?.y ||
      hit?.z !== targetBlockRef.current?.z
    ) {
      targetBlockRef.current = hit;
      setTargetBlock(hit ? hit.clone() : null);
    }
  });

  // Block interaction via mousedown
  useEffect(() => {
    const canvas = gl.domElement;

    const handleMouseDown = (e: MouseEvent) => {
      if (!isLocked) return;
      const camera = controlsRef.current?.object;
      if (!camera) return;

      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      dir.normalize();
      const origin = camera.position.clone();

      const stepSize = 0.05;
      const maxSteps = 100;

      if (e.button === 0) {
        // Break block
        for (let i = 1; i < maxSteps; i++) {
          const p = origin.clone().addScaledVector(dir, stepSize * i);
          const bx = Math.floor(p.x);
          const by = Math.floor(p.y);
          const bz = Math.floor(p.z);
          const bt = getBlock(chunksRef.current, bx, by, bz);
          if (bt !== BLOCK.AIR) {
            setBlock(chunksRef.current, bx, by, bz, BLOCK.AIR);
            onChunkUpdate(
              chunkKey(
                Math.floor(bx / CHUNK_SIZE),
                Math.floor(bz / CHUNK_SIZE),
              ),
            );
            break;
          }
        }
      } else if (e.button === 2) {
        // Place block
        let prevX = 0;
        let prevY = 0;
        let prevZ = 0;
        let hasPrev = false;
        for (let i = 1; i < maxSteps; i++) {
          const p = origin.clone().addScaledVector(dir, stepSize * i);
          const bx = Math.floor(p.x);
          const by = Math.floor(p.y);
          const bz = Math.floor(p.z);
          const bt = getBlock(chunksRef.current, bx, by, bz);
          if (bt !== BLOCK.AIR) {
            if (hasPrev) {
              const playerPos = positionRef.current;
              const playerBx = Math.floor(playerPos.x);
              const playerBz = Math.floor(playerPos.z);
              const playerBy = Math.floor(playerPos.y);
              if (
                prevX === playerBx &&
                prevZ === playerBz &&
                (prevY === playerBy || prevY === playerBy + 1)
              ) {
                break;
              }
              setBlock(chunksRef.current, prevX, prevY, prevZ, selectedBlock);
              onChunkUpdate(
                chunkKey(
                  Math.floor(prevX / CHUNK_SIZE),
                  Math.floor(prevZ / CHUNK_SIZE),
                ),
              );
            }
            break;
          }
          prevX = bx;
          prevY = by;
          prevZ = bz;
          hasPrev = true;
        }
      }
    };

    canvas.addEventListener("mousedown", handleMouseDown);
    return () => canvas.removeEventListener("mousedown", handleMouseDown);
  }, [
    gl,
    isLocked,
    selectedBlock,
    chunksRef,
    onChunkUpdate,
    controlsRef,
    positionRef,
  ]);

  return (
    <>
      <ambientLight intensity={0.3} />
      <directionalLight
        ref={sunRef}
        position={[50, 80, 30]}
        intensity={1.2}
        castShadow={false}
      />

      {Array.from(renderedChunks.entries()).map(([key, { data, revision }]) => {
        const parts = key.split(",");
        const rcx = Number.parseInt(parts[0]);
        const rcz = Number.parseInt(parts[1]);
        return (
          <ChunkMeshComponent
            key={key}
            chunkData={data}
            cx={rcx}
            cz={rcz}
            revision={revision}
          />
        );
      })}

      <BlockOutline position={targetBlock} />
    </>
  );
}

// ─── HUD ────────────────────────────────────────────────────────────────────
interface HUDProps {
  selectedSlot: number;
  onSlotSelect: (i: number) => void;
  timeOfDay: number;
}

function HUD({ selectedSlot, onSlotSelect, timeOfDay }: HUDProps) {
  const getTimeLabel = (t: number): string => {
    if (t < 0.2) return "🌙 Night";
    if (t < 0.3) return "🌅 Dawn";
    if (t < 0.7) return "☀️ Day";
    if (t < 0.8) return "🌇 Dusk";
    return "🌙 Night";
  };

  return (
    <div className="game-hud">
      <div className="crosshair" data-ocid="hud.crosshair" />
      <div className="day-indicator">{getTimeLabel(timeOfDay)}</div>
      <div className="pause-indicator">
        ESC — pause · LMB — break · RMB — place
      </div>

      <div className="hotbar">
        {HOTBAR_BLOCKS.map((blockType, i) => {
          const [r, g, b] = BLOCK_COLORS[blockType];
          const colorHex = `rgb(${r},${g},${b})`;
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: hotbar slots are positional
              key={i}
              type="button"
              className={`hotbar-slot${selectedSlot === i ? " active" : ""}`}
              data-ocid={`hotbar.item.${i + 1}`}
              onClick={() => onSlotSelect(i)}
              style={{ pointerEvents: "all", cursor: "pointer" }}
            >
              <div
                className="hotbar-block-preview"
                style={{ background: colorHex }}
              />
              <div className="hotbar-label">{BLOCK_NAMES[blockType]}</div>
            </button>
          );
        })}
      </div>

      <div className="version-tag">CraftPaper v1.0</div>
    </div>
  );
}

// ─── Start Screen ────────────────────────────────────────────────────────────
interface StartScreenProps {
  onPlay: () => void;
}

function StartScreen({ onPlay }: StartScreenProps) {
  return (
    <div className="start-screen">
      <div className="start-screen-bg" />
      <div className="start-card">
        <div className="start-logo">CraftPaper</div>
        <div className="start-tagline">
          A voxel world — yours to build, explore, and craft
        </div>

        <button
          type="button"
          className="start-play-btn"
          onClick={onPlay}
          data-ocid="game.start_button"
        >
          ▶ Play CraftPaper
        </button>

        <div className="controls-grid">
          <div className="control-item">
            <span className="control-key">WASD</span>
            <span className="control-desc">Move</span>
          </div>
          <div className="control-item">
            <span className="control-key">MOUSE</span>
            <span className="control-desc">Look around</span>
          </div>
          <div className="control-item">
            <span className="control-key">SPACE</span>
            <span className="control-desc">Jump</span>
          </div>
          <div className="control-item">
            <span className="control-key">SHIFT</span>
            <span className="control-desc">Sprint</span>
          </div>
          <div className="control-item">
            <span className="control-key">LMB</span>
            <span className="control-desc">Break block</span>
          </div>
          <div className="control-item">
            <span className="control-key">RMB</span>
            <span className="control-desc">Place block</span>
          </div>
          <div className="control-item">
            <span className="control-key">1-9</span>
            <span className="control-desc">Select block</span>
          </div>
          <div className="control-item">
            <span className="control-key">ESC</span>
            <span className="control-desc">Pause</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Game Component ─────────────────────────────────────────────────────
export default function Game() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [timeOfDay, setTimeOfDay] = useState(0.35);
  const [renderedChunks, setRenderedChunks] = useState<
    Map<string, { data: Uint8Array; revision: number }>
  >(new Map());

  const chunksRef = useRef<ChunkMap>(new Map());
  const controlsRef = useRef<PLCRef>(null);
  const playerPosRef = useRef(new THREE.Vector3(8, 30, 8));
  const worldSeed = useRef(42);
  const lastChunkKeyRef = useRef("");

  // Generate initial chunks around spawn
  useEffect(() => {
    const seed = worldSeed.current;
    const newChunks = new Map<string, Uint8Array>();
    const newRendered = new Map<
      string,
      { data: Uint8Array; revision: number }
    >();

    for (let dx = -RENDER_DISTANCE; dx <= RENDER_DISTANCE; dx++) {
      for (let dz = -RENDER_DISTANCE; dz <= RENDER_DISTANCE; dz++) {
        const key = chunkKey(dx, dz);
        const data = generateChunk(dx, dz, seed);
        newChunks.set(key, data);
        newRendered.set(key, { data, revision: 0 });
      }
    }

    chunksRef.current = newChunks;
    setRenderedChunks(newRendered);
  }, []);

  // Update chunks as player moves
  useEffect(() => {
    if (!isPlaying) return;

    const id = setInterval(() => {
      const pos = playerPosRef.current;
      const cx = Math.floor(pos.x / CHUNK_SIZE);
      const cz = Math.floor(pos.z / CHUNK_SIZE);
      const newKey = `${cx},${cz}`;

      if (newKey === lastChunkKeyRef.current) return;
      lastChunkKeyRef.current = newKey;

      const seed = worldSeed.current;
      const keysNeeded = new Set<string>();
      for (let dx = -RENDER_DISTANCE; dx <= RENDER_DISTANCE; dx++) {
        for (let dz = -RENDER_DISTANCE; dz <= RENDER_DISTANCE; dz++) {
          keysNeeded.add(chunkKey(cx + dx, cz + dz));
        }
      }

      const currentChunks = chunksRef.current;
      let didChange = false;
      for (const k of keysNeeded) {
        if (!currentChunks.has(k)) {
          const parts = k.split(",");
          const ncx = Number.parseInt(parts[0]);
          const ncz = Number.parseInt(parts[1]);
          const data = generateChunk(ncx, ncz, seed);
          currentChunks.set(k, data);
          didChange = true;
        }
      }

      if (didChange) {
        setRenderedChunks((prev) => {
          const next = new Map(prev);
          for (const k of keysNeeded) {
            const data = currentChunks.get(k);
            if (data && !next.has(k)) {
              next.set(k, { data, revision: 0 });
            }
          }
          for (const k of next.keys()) {
            if (!keysNeeded.has(k)) next.delete(k);
          }
          return next;
        });
      } else {
        // Still cull far chunks even if none generated
        setRenderedChunks((prev) => {
          let changed = false;
          for (const k of prev.keys()) {
            if (!keysNeeded.has(k)) {
              changed = true;
              break;
            }
          }
          if (!changed) return prev;
          const next = new Map(prev);
          for (const k of next.keys()) {
            if (!keysNeeded.has(k)) next.delete(k);
          }
          return next;
        });
      }
    }, 500);

    return () => clearInterval(id);
  }, [isPlaying]);

  const handleChunkUpdate = useCallback((key: string) => {
    setRenderedChunks((prev) => {
      const next = new Map(prev);
      const existing = next.get(key);
      const data = chunksRef.current.get(key);
      if (data) {
        next.set(key, { data, revision: (existing?.revision ?? 0) + 1 });
      }
      return next;
    });
  }, []);

  // Hotbar key shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const num = Number.parseInt(e.key);
      if (num >= 1 && num <= 9) {
        setSelectedSlot(num - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handlePlay = useCallback(() => {
    setIsPlaying(true);
    setTimeout(() => {
      controlsRef.current?.lock();
    }, 150);
  }, []);

  const handleResumeClick = useCallback(() => {
    controlsRef.current?.lock();
  }, []);

  const selectedBlock = HOTBAR_BLOCKS[selectedSlot] ?? BLOCK.GRASS;

  if (!isPlaying) {
    return <StartScreen onPlay={handlePlay} />;
  }

  return (
    <div
      style={{ width: "100vw", height: "100vh", position: "fixed", inset: 0 }}
    >
      <div
        data-ocid="game.canvas_target"
        style={{ width: "100%", height: "100%" }}
      >
        <Canvas
          camera={{ fov: 75, near: 0.1, far: 500, position: [8, 30, 8] }}
          style={{ width: "100%", height: "100%" }}
          gl={{ antialias: false, powerPreference: "high-performance" }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Suspense fallback={null}>
            <PointerLockControls
              ref={controlsRef}
              onLock={() => setIsLocked(true)}
              onUnlock={() => setIsLocked(false)}
            />
            <Scene
              chunksRef={chunksRef}
              onChunkUpdate={handleChunkUpdate}
              isLocked={isLocked}
              selectedBlock={selectedBlock}
              onTimeUpdate={setTimeOfDay}
              controlsRef={controlsRef}
              playerPosRef={playerPosRef}
              renderedChunks={renderedChunks}
            />
          </Suspense>
        </Canvas>
      </div>

      <HUD
        selectedSlot={selectedSlot}
        onSlotSelect={setSelectedSlot}
        timeOfDay={timeOfDay}
      />

      {!isLocked && (
        <button
          type="button"
          onClick={handleResumeClick}
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.5)",
            cursor: "pointer",
            zIndex: 20,
            border: "none",
            padding: 0,
            width: "100%",
          }}
        >
          <div
            style={{
              background: "rgba(15,20,30,0.9)",
              border: "1px solid rgba(100,200,120,0.3)",
              borderRadius: 12,
              padding: "24px 36px",
              textAlign: "center",
              color: "#fff",
              fontFamily: "JetBrains Mono, monospace",
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
              Game Paused
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)" }}>
              Click to resume
            </div>
          </div>
        </button>
      )}
    </div>
  );
}
