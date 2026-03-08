import Map "mo:core/Map";
import Array "mo:core/Array";
import Float "mo:core/Float";
import Int "mo:core/Int";
import Nat "mo:core/Nat";
import Order "mo:core/Order";
import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import Iter "mo:core/Iter";
import Text "mo:core/Text";

actor {
  type Position = {
    x : Float;
    y : Float;
    z : Float;
  };

  type BlockModification = {
    x : Int;
    y : Int;
    z : Int;
    blockType : Text;
  };

  type PlayerState = {
    position : Position;
    hotbarSlot : Nat;
    modifications : [BlockModification];
  };

  type World = {
    seed : Nat;
    dayNightCycle : Float;
    players : Map.Map<Principal, PlayerState>;
    worldMods : [BlockModification];
  };

  module ScoreEntry {
    public type Entry = {
      name : Text;
      score : Nat;
    };
    public func compare(a : Entry, b : Entry) : Order.Order {
      Nat.compare(b.score, a.score);
    };
    public func compareByName(a : Entry, b : Entry) : Order.Order {
      Text.compare(a.name, b.name);
    };
  };

  type EmptyLeaderboard = ();
  type ScoreEntry = ScoreEntry.Entry;

  let worlds = Map.empty<Text, World>();

  var leaderboard : [ScoreEntry] = [];

  public shared ({ caller }) func addWorld(name : Text, seed : Nat) : async () {
    if (worlds.containsKey(name)) {
      Runtime.trap("World already exists");
    };
    let newWorld : World = {
      seed;
      dayNightCycle = 0.0;
      players = Map.empty<Principal, PlayerState>();
      worldMods = [];
    };
    worlds.add(name, newWorld);
  };

  public query ({ caller }) func getSeed(worldName : Text) : async Nat {
    switch (worlds.get(worldName)) {
      case (null) { Runtime.trap("World not found") };
      case (?world) { world.seed };
    };
  };

  public shared ({ caller }) func savePlayerState(worldName : Text, state : PlayerState) : async () {
    switch (worlds.get(worldName)) {
      case (null) { Runtime.trap("World not found") };
      case (?world) {
        world.players.add(caller, state);
        worlds.add(worldName, world);
      };
    };
  };

  public shared ({ caller }) func saveLeaderboardEntry(name : Text, score : Nat) : async () {
    let newEntry : ScoreEntry = { name; score };
    leaderboard := (leaderboard.concat([newEntry])).sort();
  };

  public query ({ caller }) func getTopScores(limit : Nat) : async [ScoreEntry] {
    let topEntries = leaderboard.values().take(limit);
    topEntries.toArray().sort(ScoreEntry.compareByName);
  };

  public shared ({ caller }) func updateCycle(worldName : Text, cycle : Float) : async () {
    if (cycle < 0.0 or cycle > 1.0) { Runtime.trap("Cycle must be between 0.0 and 1.0") };
    switch (worlds.get(worldName)) {
      case (null) { Runtime.trap("World not found") };
      case (?world) {
        worlds.add(worldName, { world with dayNightCycle = cycle });
      };
    };
  };

  public query ({ caller }) func getCycle(worldName : Text) : async Float {
    switch (worlds.get(worldName)) {
      case (null) { Runtime.trap("World not found") };
      case (?world) { world.dayNightCycle };
    };
  };
};
