// Global tunables. Keep gameplay numbers here so they're easy to balance.
export const CONFIG = {
  stoneCount: 5,            // "seremban" = five; GDD does not specify, traditional default
  stoneRadius: 0.065,        // m; ~13 cm across, small enough that five fit in the palm

  // Real-world physics: 1 world unit = 1 metre, Earth gravity ~10 m/s^2.
  // Every falling stone (tosses, timbang, drops) uses this.
  gravity: -10,

  // The woven mat. Stones that end up beyond it are out of play.
  mat: { halfWidth: 1.6, halfDepth: 1.2 },

  // Stones on the mat: after landing they slide and slow down by friction,
  // and bump each other apart.
  ground: {
    friction: 0.5,          // sliding friction coefficient (decel = friction * g)
    landKeep: 0.5,          // share of sideways speed kept when a stone lands
    stopSpeed: 0.03,        // m/s below which a sliding stone stops
    restitution: 0.4,       // bounciness when two stones knock together
  },

  // Opening scatter (menabur): all stones start in the hand; hold & release
  // Space to throw them forward onto the mat. Stronger = wider.
  scatter: {
    enabled: true,
    edgeInset: 0.2,         // m: thrown from the player's edge of the mat, this far in
    windupBack: 0.28,       // m the hand pulls back (toward the player) at full charge
    swingForward: 0.4,      // m the hand swings forward when throwing
    swingTime: 0.34,        // s for the throwing swing
    releaseAt: 0.4,         // point in the swing where the stones leave the hand
    minSpeed: 0.4,          // m/s for a quick tap: stones stay bunched
    maxSpeed: 3.2,          // m/s fully charged: stones spread wide, and may leave the mat
    speedJitter: [0.55, 1.15], // each stone gets its own share of the speed
    angle: 1.0,             // rad: stones fan out up to ~57 degrees either side of forward
    lift: 0.5,              // m/s small upward pop as they leave the hand
    touchFactor: 1.15,      // stones closer than 115% of touching count as touching
  },

  hand: {
    height: 0.6,            // resting height above the mat
    followSmoothing: 0.25,  // 0..1, higher = snappier mouse follow
    pickRadius: 0.28,       // horizontal reach to pick a stone off the mat
    catchRadius: 0.35,      // horizontal reach to catch the falling ibu
    catchAbove: 0.45,       // catch window: ibu height above the palm...
    catchBelow: 0.2,        // ...and below the palm before it's a miss
    grabBuffer: 0.15,       // s: an E/click this early still counts once a stone is in reach
  },

  toss: {
    // Air time = 2 * sqrt(2h / g): 0.4 m -> 0.57 s, 1.0 m -> 0.89 s, 1.4 m -> 1.06 s
    height: 1.0,            // apex (m) above the hand for a normal-power toss of a normal stone
    minHeight: 0.4,         // clamp so a toss is never too low to react...
    maxHeight: 1.4,         // ...or so high it leaves the camera view
    minPower: 0.6,          // quick tap
    maxPower: 1.4,          // fully charged
    chargeTime: 0.8,        // seconds holding Space to reach maxPower
  },

  // Where stones can sit on the hand (offsets in m from the hand centre;
  // -z = toward the fingertips). See gameplay/HandSurface.js.
  handSurface: {
    palm: {                 // cupped palm: holds about five stones
      minX: -0.16, maxX: 0.16, minZ: -0.22, maxZ: 0.14,
      overhang: 0.15,       // share of a stone's radius allowed past the edge
      center: [0, -0.04],   // stones roll toward here
    },
    back: {                 // flat back of the hand + straight fingers
      minX: -0.17, maxX: 0.17, minZ: -0.4, maxZ: 0.15,
      overhang: 0.4,        // a stone can hang a bit over the edge and stay
    },
    contactGap: 0.95,       // stones closer than 95% of touching distance overlap
    settle: 0.13,           // m a stone landing on another can roll aside (about one stone
                            // width) to find room on the hand; if there's none, it falls
  },

  // Each stone gets a different size. Smaller = lighter = flies higher.
  // heightFactor = size^-1.5, so 0.85 -> ~1.28x and 1.15 -> ~0.81x the height.
  stoneSizes: [0.85, 0.92, 1.0, 1.08, 1.15],

  // Endless / Time Attack loop back to Buah Satu harder: reach shrinks per loop
  difficulty: {
    reachStep: 0.08,        // -8% pick/catch radius per loop
    minReach: 0.6,
  },

  // GDD Stage 2: toss all stones from the palm, catch them on the back of the hand
  timbang: {
    height: 0.8,            // apex above the hand
    spread: 0.3,            // random sideways speed per stone (m/s); higher = harder
    // Each stone is thrown to a different share of the toss height, so they
    // come down one after another instead of all at once (shuffled per toss).
    heightFactors: [0.65, 0.82, 1.0, 1.18, 1.35],
    catchBelow: 0.15,       // how far below the hand a stone can be and still be caught
  },

  scoring: {
    pick: 10,
    catch: 5,
    levelClear: 50,
    timbangPerStone: 20,
    timbangPerfect: 50,     // bonus for keeping all five on the back of the hand
  },

  colors: {
    background: 0xf3dfc1,
    mat: 0x8b5a2b,
    stone: 0xd9c9a3,
    ibu: 0xc0392b,          // the tossed "mother" stone gets tinted so players can track it
    highlight: 0xffd36b,
  },
};
