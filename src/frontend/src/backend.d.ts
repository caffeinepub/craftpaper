import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
export interface BlockModification {
    x: bigint;
    y: bigint;
    z: bigint;
    blockType: string;
}
export interface Position {
    x: number;
    y: number;
    z: number;
}
export interface ScoreEntry {
    name: string;
    score: bigint;
}
export interface PlayerState {
    hotbarSlot: bigint;
    position: Position;
    modifications: Array<BlockModification>;
}
export interface backendInterface {
    addWorld(name: string, seed: bigint): Promise<void>;
    getCycle(worldName: string): Promise<number>;
    getSeed(worldName: string): Promise<bigint>;
    getTopScores(limit: bigint): Promise<Array<ScoreEntry>>;
    saveLeaderboardEntry(name: string, score: bigint): Promise<void>;
    savePlayerState(worldName: string, state: PlayerState): Promise<void>;
    updateCycle(worldName: string, cycle: number): Promise<void>;
}
