# Authoring and production reference

This reference covers the engine, component contracts, and production workflows. The two example episodes are Consistent Hashing and Bloom Filter.

## Setup on Windows

Use Node.js 22.13 or later on the 22.x line, Node.js 24 LTS, or Node.js 26 or later. Use npm 10 or later. Rendering requires WebGL 2 and renderable half-float color targets. Windows verification used Node.js 22.23.5 and Chromium with SwiftShader.

```powershell
npm install
npx playwright install chromium
npm run dev
```

Open the local URL Vite prints. The preview starts paused at frame 0 with a 540 × 960 canvas. Use Play, Restart, Previous frame, Next frame, or the scrubber to navigate. Scene marker jumps to the first frame of a scene. Choreography cue jumps to a named event within a scene. Playback speed and Loop control the preview clock. Rendering controls change the preset, bloom, grid, and safe-area guides. Download frame PNG saves the current canvas at its native resolution. Playback ends at frame 3179 unless Loop is enabled.

| Preset     | Canvas      | Bloom input resolution | Composer MSAA   |
| ---------- | ----------- | ---------------------- | --------------- |
| Draft      | 360 × 640   | 50% per axis           | Up to 2 samples |
| Preview    | 540 × 960   | 50% per axis           | Up to 2 samples |
| Production | 1080 × 1920 | Native                 | Up to 4 samples |
| Landscape  | 1920 × 1080 | Native                 | Up to 4 samples |

The device pixel ratio is fixed at 1. Portrait presets share framing and composition. Landscape widens the camera and recalculates the safe area. Typography and line widths use output height as the reference scale.

## Project structure

```text
assets/fonts/             Local TTFs, glyph coverage, and OFL licenses
e2e/rendering.spec.ts      Chromium controls, screenshots, and capture
output/diagnostic/        Eleven production PNGs and inspection contact sheet
src/
  animation/              Easing, interpolation, absolute tracks, seeded random
  config/                 Video, timeline, render presets, palette, materials
  engine/                 Lifecycle, renderer, compositing, camera, timeline,
                          scene routing, transitions, resource scopes
  layout/                 Safe areas, coordinate conversion, bounds projection
  primitives/             Procedural grid, Troika typography, Line2 thick lines
  preview/                Preview clock, controls, and CSS
  scenes/                 Scene contract and diagnostic composition
  types/                  Browser API and Troika declarations
  main.ts                 Preview assembly and automation API
tests/                    Unit tests for timing, math, layout, and lifecycle
index.html                Vite HTML entry
vite.config.ts            Build and Vitest configuration
playwright.config.ts      Headless Chromium configuration
eslint.config.js          ESLint flat configuration
tsconfig.json             Strict TypeScript configuration
package.json              Exact direct dependency versions and npm scripts
package-lock.json         npm dependency lock
```

## Frame evaluation and timing

The authoritative time is `frameIndex / fps`. `Timeline` validates safe integer indices, unique identifiers, full coverage, and contiguous half-open intervals. `timeToFrame()` floors a timestamp between frame ticks. Fractional durations are valid when the total frame count is a whole number.

| Scene ID           | Start | End, exclusive |
| ------------------ | ----: | -------------: |
| `hook`             |     0 |            300 |
| `modulo-routing`   |   300 |            720 |
| `cache-misses`     |   720 |           1260 |
| `ring-morph`       |  1260 |           1620 |
| `clockwise-lookup` |  1620 |           2220 |
| `failover`         |  2220 |           2760 |
| `virtual-nodes`    |  2760 |           3180 |

`FrameContext.sceneProgress` uses `clamp(localFrame / (length - 1))` and reaches 1 on the last included frame. A one-frame interval has progress 1 on its one included frame. `elapsedProgress` divides by the full interval length. Wall time selects a frame for interactive playback, which can skip presentation frames when rendering is slow. Explicit frame requests are serialized and evaluate the supplied index.

Each scene assigns its complete state from the supplied frame. The diagnostic uses a modulo calculation for its ten-second cycle. Its text, line reveal, rotation, zoom, and particle matrices can be evaluated in any order. The render queue waits for scene evaluation and Troika synchronization before drawing.

## Scenes and transitions

Register a factory against an ID in the timeline before initializing the engine. The engine can take a custom `Timeline`, camera mode, seed, render settings, and fallback scene. A factory is mounted lazily on its first seek. The engine attaches the scene's world and overlay groups, calls resize after mounting, and retains its resources until replacement or disposal.

```typescript
import { BoxGeometry, Mesh } from "three";
import { PALETTE } from "./config/palette";
import { litMaterial } from "./config/materials";
import { MotionGraphicsEngine } from "./engine/MotionGraphicsEngine";

const engine = new MotionGraphicsEngine(canvas);

engine.registerScene({
  id: "hook",
  create() {
    let cube: Mesh;
    return {
      initialize({ world, resources }) {
        cube = new Mesh(
          resources.use(new BoxGeometry(0.8, 0.8, 0.8)),
          resources.use(litMaterial(PALETTE.inactive)),
        );
        world.add(cube);
      },
      evaluate({ sceneProgress }) {
        cube.rotation.y = Math.PI * sceneProgress;
      },
    };
  },
});

await engine.initialize();
await engine.seek(120);
```

Register geometries, materials, textures, render targets, and disposable primitives with `resources.use()`. Register shared resources in every participating scope. A scene's `dispose()` can release listeners or external resources. `replaceScene()` stages the replacement before retiring the old instance. Await `engine.dispose()` at the end of the engine's lifetime.

`registerTransition({ from, to, startFrame, endFrame, create })` accepts adjacent registered scene IDs and a non-overlapping range spanning their boundary. It receives outgoing and incoming views and their evaluations at the same global frame. Their local frames can fall outside their respective intervals. `ownerId` follows half-open timeline ownership. Transitions have their own world group, overlay group, and resources. They can return a camera pose. Recompute transition state at every evaluation. The engine resets participant group transforms and visibility between evaluations.

## Animation and deterministic random

Easing belongs to the incoming segment. In this example, `backOut` applies as the track approaches frame 30. Tracks hold the first and last values beyond the supplied keys. Generic tracks accept an interpolator. The animation utilities include vector, linear-light color, and quaternion interpolation.

```typescript
import { createNumberTrack } from "./animation/animationTrack";
import { deriveSeed, SeededRandom } from "./animation/seededRandom";

const scale = createNumberTrack([
  { frame: 0, value: 0 },
  { frame: 30, value: 1.1, easing: "backOut" },
  { frame: 60, value: 1, easing: "cubicInOut" },
]);
const random = new SeededRandom(
  deriveSeed(seed, "request-particle", particleIndex),
);
const phase = random.range(0, 2 * Math.PI);
const direction = random.vector3().normalize();

// In evaluate(context)
mesh.scale.setScalar(scale.evaluate(context.localFrame));
```

Mulberry32 supplies reproducible draws. FNV-1a derives independent 32-bit streams from typed scene, subsystem, and object identifiers. Cache generated parameters during setup and evaluate their trajectories analytically. `range` uses a half-open upper bound and `int` includes both bounds.

## Camera and safe area

`CameraRig` defaults to an orthographic camera at (0, 0, 20) with a nine-unit portrait width and a 0.1–100 clipping range. `frameBox()` returns a front-facing fit for world-space bounds. Use `interpolateCameraPose()` with an absolute animation fraction for camera transitions. The perspective rig accepts a configurable FOV.

Production portrait margins are 100 px left, 230 px right, 240 px top, and 420 px bottom. The 750 × 1260 safe rectangle is centered at (475, 870). Landscape margins are 120 px on both sides, 96 px top, and 120 px bottom. These are project design margins. `LayoutManager.safeCenterOnPlane()` anchors composition on a plane. `clips()` checks every corner of the projected world bounds, including the near and far clip planes. A scene can return `essentialBounds` for the preview diagnostics. Update world matrices before computing bounds. The HTML debug guides mark the safe center in cyan and canvas center in amber.

## Typography, thick lines, and bloom

Inter and JetBrains Mono are bundled with their SIL Open Font Licenses. Inter came from Google Fonts and JetBrains Mono Regular from its v2.304 release. `coverage.json` records cmap ranges from the bundled files. Unsupported code points become `?` so the text pipeline stays local. Add a bundled font and matching coverage data when a scene needs additional glyphs. Troika's reusable SDF cache lives for the page lifetime.

```typescript
import { Vector3 } from "three";
import { PALETTE } from "./config/palette";
import { ThickLine } from "./primitives/ThickLine";
import { Typography } from "./primitives/Typography";

const title = resources.use(
  new Typography({
    text: "Request routing",
    style: "section",
    color: PALETTE.textPrimary,
    align: "center",
    maxWidthPx: 700,
  }),
);
overlay.add(title.object);
await title.sync();

// In evaluate(), await changed text before returning.
await title.sync(`REQUEST ${requestNumber}`);

const guide = resources.use(
  new ThickLine(2, {
    color: PALETTE.textSecondary,
    width: 4,
    dashed: true,
  }),
);
guide.setPoints([new Vector3(-2, 0, 0), new Vector3(2, 0, 0)]);
world.add(guide);

// In onResize(viewport)
guide.resize(viewport);
// In evaluate(context)
guide.setReveal(context.sceneProgress);
```

The typography presets use production-reference sizes of 76, 52, 42, 34, 28, and 26 px. `sync()` waits for geometry and reuses it for repeated content. Use `setOpacity()` for fades. `ThickLine` allocates a point capacity once and updates its position and distance buffers in place. Use `setPoints()` to refresh the path. Width is in screen-space pixels, and a reveal follows the polyline length up through its partial end segment.

Use `litMaterial()` for standard geometry, `diagramMaterial()` for unlit elements or translucent overlays, and `emissiveMaterial()` for unlit HDR indicators. Call `enableBloom(mesh)` on each emitter and `enableBloomOcclusion(mesh)` on opaque geometry that should mask emitters. The grid and text stay outside the bloom source. Update grid spacing, opacity, fade radius, color, and visibility with `BackgroundGrid.configure()`.

The bloom composer draws selected depth and emission passes into UnrealBloomPass. The main composer renders the world, adds the halo in linear color, compresses highlights with an exposure-controlled shoulder, and converts to sRGB via OutputPass. A separate overlay render gives text its sRGB color directly. At default exposure the canvas edge matches `#0B0E14`. Use `render: { postProcessing: false }` for direct-render development, or disable bloom alone to retain the output pipeline. Shadows default to off and support 512- and 1024-pixel maps. Mark participating meshes with `castShadow` and `receiveShadow`.

## Automation and single-frame capture

The typed `window.__MOTION_GRAPHICS__` object exposes `mode`, `ready`, `initializationError`, `renderFrame()`, `captureFrame()`, `getFrameInfo()`, `getActiveCues()`, `getCanvasInfo()`, `getDiagnostics()`, `setRenderPreset()`, and `setExportMode()`. Readiness follows the first complete frame. Export mode pauses playback, locks the preview controls, and hides the guides and diagnostics.

```typescript
await page.goto("http://127.0.0.1:5173");
await page.waitForFunction(() => window.__MOTION_GRAPHICS__?.ready);

await page.evaluate(async () => {
  const api = window.__MOTION_GRAPHICS__;
  await api.setExportMode(true);
  await api.setRenderPreset("production");
  await api.renderFrame(540);
});

const metadata = await page.evaluate(() =>
  window.__MOTION_GRAPHICS__.getFrameInfo(),
);
await page
  .locator("canvas")
  .screenshot({ path: "output/frame-0540-preview.png" });
```

A Playwright element screenshot follows the canvas's CSS dimensions. For a native 1080 × 1920 PNG, call `await api.captureFrame(540)` in the browser and save the Blob. It snapshots the WebGL back buffer immediately after evaluation, using the renderer's transient drawing buffer.

## Verification

```powershell
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run build
npm run preview
npm run format
```

Regenerate the eleven production PNGs in `output/diagnostic` on Windows.

```powershell
$env:CAPTURE_DIAGNOSTIC = '1'
npm run test:e2e
Remove-Item Env:CAPTURE_DIAGNOSTIC
```

The browser suite compares exact same-environment canvas screenshot bytes for frame 120 after seeking to 450, 20, and 590. It also compares logical state independently. GPU drivers, renderer backends, and operating systems can differ in raster output. The tests use Chromium's software WebGL backend. Interactive preview can use the machine's normal GPU. This phase supports single-frame PNG capture. Sequence export and encoding are planned for production.

## Pinned dependencies

| Package                                     | Version |
| ------------------------------------------- | ------- |
| Three.js and its matching type declarations | 0.187.0 |
| Troika Three Text                           | 0.54.0  |
| Vite                                        | 8.4.1   |
| Vitest                                      | 5.1.2   |
| Playwright Test                             | 1.65.2  |
| TypeScript                                  | 5.9.3   |
| Node.js type declarations                   | 22.20.7 |
| ESLint                                      | 10.16.0 |
| `@eslint/js`                                | 10.0.1  |
| `typescript-eslint`                         | 8.75.0  |
| Prettier                                    | 3.10.2  |

## Phase 2 simulation

`src/algorithms` implements hashing, modulo routing, a consistent hash ring, ownership intervals, virtual tokens, and routing comparisons. `src/simulation` assembles immutable fixtures and derives the lesson's routing and redistribution data. Both run directly in Node.js and use plain records, arrays, and numbers.

| Module                                 | Entry points                                                                                                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/algorithms/index.ts`              | `fnv1a32`, `createHashedKey`, `createInjectedKey`, hash-space conversions, `routeModuloKey`, `routeModuloKeys`, `lowerBound`, `ConsistentHashRing`, `ownsHash`, `aggregateOwnership`, `createVirtualTokens`, `compareRouting` |
| `src/simulation/index.ts`              | `createSimulation`, independent scenario functions, snapshot factories, presentation adapters, and `sampleClockwiseArc`                                                                                                       |
| `scripts/inspectSimulation.ts`         | Inspection tables and JSON export                                                                                                                                                                                             |
| `tests/algorithms`, `tests/simulation` | Algorithm boundaries, fixtures, determinism, and membership invariants across 10,000 keys                                                                                                                                     |

### Hash space and routing

`fnv1a32()` uses the FNV-1a offset basis `2166136261` and prime `16777619` over UTF-8 bytes. It is a non-cryptographic hash. `createHashedKey()` hashes the stable key ID with the default or supplied `HashFunction`. `createInjectedKey()` takes an explicitly chosen integer hash for a fixture. A key hash stays fixed as the routing topology changes. [FNV specification](https://www.rfc-editor.org/rfc/rfc9923.html)

The ring contains **2³²** possible hashes from 0 through 4,294,967,295. Angle conversions divide by 2³², so the maximum maps just below a full turn. `degreesToHash()` normalizes the angle and floors the corresponding hash, with quantization below one hash step. Angles travel clockwise from 12 o'clock. At 90° the position is at 3 o'clock, and positive Cartesian y points up. `ringCoordinates()` and `sampleClockwiseArc()` return plain `{ x, y }` objects.

Modulo routing indexes into the caller's ordered server array using the hash remainder. The ring sorts tokens numerically and uses lower-bound binary search to pick the first token with a hash greater than or equal to the key hash. Lookup wraps to the first token after the last. An empty server collection or ring produces an unassigned route. The ring rejects duplicate server IDs, token IDs, and token hashes. Distinct keys can share a hash and resolve to the same successor.

### Ownership, virtual nodes, and topology updates

A token owns the circular interval `(previousTokenHash, tokenHash]`. The interval records its exclusive start, inclusive end, wrap flag, number of hashes, and fraction of the ring. A single token owns the full hash space, represented by `coversEntireRing`. The interval sizes sum to 2³² for every nonempty ring. `aggregateOwnership()` groups intervals by physical server. Hash-space fraction, fixture key count, and measured traffic are distinct quantities.

`createVirtualTokens(serverId, count, hashFunction)` creates stable IDs of the form `serverId#replicaIndex` starting at index 0. `ConsistentHashRing` returns new rings when a caller adds or removes a server or token. Removing a physical server removes all its tokens. Adding a server preserves existing token IDs and hashes. A caller can choose another configuration or hash function if token construction collides.

### Snapshots and redistribution

`createSimulation().snapshots` exposes `MODULO_BEFORE_FAILURE`, `MODULO_AFTER_FAILURE`, `RING_INITIAL`, `RING_AFTER_B_FAILURE`, `VIRTUAL_RING_INITIAL`, and `VIRTUAL_RING_AFTER_D_JOIN`. Each contains a complete key population and one assignment per key. Ring snapshots include sorted tokens and ownership intervals. The scenario functions generate snapshots independently and freeze their collections and records. `sceneRegistry` follows the seven existing timeline IDs.

The modulo example uses twelve injected integer hashes. The ring and virtual-node examples share five keys whose hashes come from explicitly chosen angles. Each dataset illustrates its own scenario. Their percentages are illustrative and unsuitable for benchmarking the algorithms against each other. The nine-token setup restores B and replaces the earlier token configuration. The registry labels that transition a `topology-reset`. D's later join preserves all nine existing tokens.

`compareRouting()` joins by key ID and emits changes in before-assignment order. It rejects duplicate or missing assignments, invalid references, and added or removed key IDs. It counts physical destination changes, successor token changes, and key hash changes independently. A route moving from or to unassigned counts as a physical destination change. Previous server availability follows topology membership. The cold-cache model flags changed routes between assigned servers under the assumption that the previous cache holds the value and the destination starts cold. A miss can cause a database fetch. Actual load depends on traffic, replication, warming, expiration, and request coalescing. Routing results describe logical destinations. Replication, storage, retry behavior, and durability are separate concerns.

### Data for future scenes

```typescript
import { createSimulation, sampleClockwiseArc } from "./simulation/index.ts";

const { sceneRegistry } = createSimulation();
const initial = sceneRegistry["clockwise-lookup"].layout;
const serverPosition = initial.tokens.find((token) => token.serverId === "A");
const keyPosition = initial.keys.find((key) => key.id === "K1");
const arc = sceneRegistry.failover.afterLayout.lookupPaths.find(
  (path) => path.keyId === "K1",
);
const pointOnArc = arc && sampleClockwiseArc(arc, 0.5, 4);

const { affectedKeyIds, summary, formerOwnershipIntervals } =
  sceneRegistry.failover.redistribution;

const { afterLayout, redistribution } = sceneRegistry["virtual-nodes"];
const tokensForD = afterLayout.tokens.filter((token) => token.serverId === "D");
const captured = redistribution.newlyCapturedOwnershipIntervals;
```

The modulo adapter exposes the divisor, ordered server mapping, remainders, expressions, assignments, and buckets. Ring adapters include unit-circle positions, directed lookup arcs, sectors, and key and token counts. Topology-change data exposes previous and updated assignments, added and removed servers and tokens, and unchanged tokens. The failover and scaling registry entries carry both layouts for comparing lookup paths.

### Complexity and inspection

Hashing is linear in UTF-8 byte length. Modulo arithmetic is O(1). Single-key modulo routing validates the server list in O(S), and the batch runs in O(S + K). Ring construction and immutable topology updates take O(S + T log T) for S servers and T tokens. Successor lookup takes O(log T) for a nonempty ring. Batch routing takes O(K log(T + 1) + K), including key validation. Ownership, aggregation, presentation, and comparison are linear in their input sizes.

```powershell
npm run inspect:simulation
npm run inspect:simulation -- --json
npm run test -- tests/algorithms tests/simulation
```

The JSON option writes `output/simulation-report.json` with the snapshots, scenarios, and scene registry. The CLI uses Node's built-in type stripping. `npm run typecheck` also compiles the simulation with Node types and an ECMAScript library. [Node.js TypeScript execution](https://nodejs.org/download/release/v22.13.0/docs/api/typescript.html)

## Phase 3 visual components

Start Vite with `npm run dev` and open [the local showcase](http://localhost:5173/showcase), or choose **Component showcase** beside the preview title. The development route runs on the same engine and uses its own six-second inspection interval.

The showcase panel selects a component group and state. Use the existing timeline scrubber for progress, Play or Pause for motion, Restart to return to the first frame, and the frame-step buttons for individual samples. The hashing and integrated ring showcases also expose independent path reveal. The rendering panel controls the preset, bloom, grid, safe-area guides, and native PNG download. Showcase artwork is centered horizontally on the canvas and scales uniformly to fit the available safe-area width.

### Component contracts

Import the public components from `src/components/index.ts`. Each component exposes a stable `object` group, explicit evaluation inputs, and a disposal method. Supply placement, opacity, visibility, effect progress, and semantic status on each evaluation. Components that use time receive the engine's `FrameContext`. Await evaluation for components that render Troika text. Assigning a state after an unrelated seek resets the component to the same logical inputs.

| Module                 | Main interfaces                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core`                 | `VisualAssets`, `VisualComponent`, `Placement`, infrastructure and diagram material factories                                                      |
| `infrastructure`       | `ServerNode`, `ServerVisualState`, `DatabaseNode`, `DatabaseVisualState`, `ProcessorBox`, `ProcessorState`, `RoutingBucket`, `BucketVisualState`   |
| `hashing`              | `HashRing`, `NumberLine`, `LineToRingMorph`, `KeyMarker`, `VirtualNode`, `LookupArc`, `OwnershipSector` and their state types                      |
| `connections`          | `ConnectionLine`, `DirectionalArrow`, `AssociationLine`, `ErrorTether`, `RequestParticle`, `ParticleStream`, `Trajectory` and its sampling helpers |
| `effects`              | `ShatterEffect`, `shatterVisibility`, `GlowHalo`, `scalePing`, `statusPulse`, `timedProgress`, `deterministicShake`                                |
| `typography`           | `SectionHeading`, `TechnicalLabel`, `FormulaDisplay`, `SplitFlapDigit`, `AnimatedCounter`, `MetricCard`, `StatusLabel`                             |
| `layout`, `integrated` | `safeWorldArea`, `fitRingRadius`, `layoutRow`, `interpolateRows`, `placeRingLabels`, `publishedBounds`, `RingComposition`                          |

Create one `VisualAssets` library per composition. The library caches immutable procedurally generated geometry, and each component retains its geometry through its resource scope. Mutable materials are dedicated to the component that changes them. Phase 1's semantic palette is extended by `config/visualTokens.ts` for material finishes, line widths, spacing, and typography. Attach the library and components to the scene resource scope so scene replacement releases their GPU resources. Call `resize(viewport)` to propagate each preset's line resolution.

### Use the components from a scene

The following examples assume a `SceneInitContext` named `context` and the current `FrameContext` named `frame`.

```typescript
import {
  AnimatedCounter,
  DatabaseNode,
  KeyMarker,
  LookupArc,
  OwnershipSector,
  ParticleStream,
  RingComposition,
  ServerNode,
  ShatterEffect,
  VisualAssets,
  cubicTrajectory,
  safeWorldArea,
  shatterVisibility,
} from "./components";
import { createSimulation } from "./simulation";
import type { Object3D } from "three";

const assets = context.resources.use(new VisualAssets());
const add = <T extends { object: Object3D; dispose(): void }>(component: T) => {
  context.world.add(component.object);
  return context.resources.use(component);
};
const failover = createSimulation().scenarios.ringFailure;

const server = add(new ServerNode(assets, { id: "B", mode: "ring" }));
const database = add(new DatabaseNode(assets, { radius: 0.7 }));
const key = add(new KeyMarker(assets, failover.before.keys[0]!));
const lookup = add(new LookupArc(assets, { dashed: true }));
const sector = add(new OwnershipSector(assets));
const fracture = add(new ShatterEffect(assets, context.seed, "B"));
const stream = add(new ParticleStream(assets, context.seed, "cache-requests"));
const metric = add(new AnimatedCounter(assets));
const ring = add(
  new RingComposition(assets, [failover.before, failover.after]),
);

// Evaluate only the components used in the current composition.
const progress = frame.sceneProgress;
const path = failover.afterLayout.lookupPaths[0]!;
await key.evaluate({ radius: 2.1, status: "reassignment" });
lookup.evaluate({ path, radius: 2.1, lane: -0.18, revealProgress: progress });
await sector.evaluate({
  interval: failover.redistribution.formerOwnershipIntervals[0]!,
  radius: 2.1,
  signal: "failure",
  progress,
});

await server.evaluate({
  status: progress === 1 ? "ghost" : progress === 0 ? "healthy" : "failed",
  opacity: progress === 1 ? 1 : shatterVisibility(progress).intact,
});
fracture.evaluate({ progress, distance: 1.3 });
await database.evaluate({ status: "pressure", pulse: progress }, frame);

stream.evaluate(
  {
    trajectory: cubicTrajectory(
      { x: -2, y: 0, z: 0 },
      { x: -1, y: 1, z: 0 },
      { x: 1, y: -1, z: 0 },
      { x: 2, y: 0, z: 0 },
    ),
  },
  frame,
);
await metric.evaluate({
  value: failover.redistribution.summary.reassignedKeys,
  total: failover.redistribution.summary.totalKeys,
  format: "fraction",
  caption: "KEYS REASSIGNED",
});

const area = safeWorldArea(context.viewport);
await ring.evaluate({
  snapshotId: failover.after.id,
  width: area.width,
  height: area.height - 3,
  redistribution: failover.redistribution,
  previousSnapshotId: failover.before.id,
  focusKey: path.keyId,
  showPaths: true,
  showIntervals: "changes",
});
```

Choose a component-level progress source in each scene, attach the relevant objects to the composition, and reserve vertical safe-area space for headings and metrics.

`ProcessorBox` accepts formula text or fixed-width segments and exposes input and output anchors. `RoutingBucket` keeps a stable physical-server ID while the caller supplies the changing array index and key cells. `layoutRow()` fits server and bucket rows into available space, and `interpolateRows()` matches positions by stable ID. Formula highlights alter material color independently of the synchronized text. The split-flap exposes old and new digits with a single visible face. Counters accept explicit completed values or a caller-controlled interpolation.

### Ring and motion details

`HashRing` exposes anchors for hashes, degrees, normalized positions, keys, tokens, and interval endpoints. The morph bends one fixed set of samples into a clockwise circle. Its last visual vertex closes the seam. The maximum hash anchors immediately before closure. `LookupArc` consumes the Phase 2 path, can reveal into radial lanes, and shows a point for an exact token match. `OwnershipSector` uses the Phase 2 interval fraction, including full-ring ownership and wraparound.

`RingComposition` pools components across the supplied snapshots by key or token ID. It places labels in deterministic radial and tangential lanes with leader lines. When the available label area fills up, lower-priority labels yield space. Mathematical anchors stay on the ring. The dense fixture shows all 17 labels at the shipped presets. The virtual-node landscape composition places its physical servers alongside the ring.

The particle stream batches requests into a single instanced mesh with seeded timing, scale, trajectory variation, and brightness. It applies one opacity to the stream and uses size to taper individual requests. Redirection can pin the old in-flight positions until those particles expire while subsequent births take the new path. Shatter uses seeded tetrahedra with analytical rotation and fade. The caller chooses the intact server and ghost states. Database warning and shake are caller-controlled visual states.

### Capture and inspect

```typescript
const api = window.__MOTION_GRAPHICS__;
await api.setExportMode(true);
await api.setRenderPreset("production");
await api.showcase!.selectShowcase("consistent");
await api.showcase!.setShowcaseState({ variant: "after", reveal: 1 });
await api.showcase!.renderShowcaseFrame(300);
const png = await api.captureFrame();
```

Regenerate the review PNGs on Windows.

```powershell
$env:CAPTURE_COMPONENTS = '1'
npm run test:e2e -- e2e/showcase.spec.ts
Remove-Item Env:CAPTURE_COMPONENTS
npm run contact-sheets:components
```

The files are in `output/component-review`, including contact sheets and preview timing samples in `performance.json`. Integrated portrait compositions are captured at 1080 × 1920. Typography is captured at production and at a 360-pixel portrait width. The association showcase has a landscape capture. Timing samples use Chromium SwiftShader and include CPU evaluation and draw submission. Interactive hardware results vary.

## Phase 4 production animation

The [production preview](http://localhost:5173/) uses these fixed frame windows at 60 FPS. End frames in the table are exclusive.

| Scene            | Start |  End | Key event                                              |
| ---------------- | ----: | ---: | ------------------------------------------------------ |
| Hook             |     0 |  300 | B fails at frame 180                                   |
| Modulo routing   |   300 |  720 | Hash 4 gives remainder 1 and routes to B               |
| Cache misses     |   720 | 1260 | The divisor drops from 3 to 2 and eight keys move      |
| Ring morph       |  1260 | 1620 | The line bends into a closed ring at frame 1499        |
| Clockwise lookup |  1620 | 2220 | Five lookups establish the three ownership ranges      |
| Failover         |  2220 | 2760 | Two paths extend to C while all five hashes stay fixed |
| Virtual nodes    |  2760 | 3180 | D joins at frame 2940 and takes ownership of K1        |

`src/choreography/production.ts` defines the named visual intervals. `src/scenes/production` evaluates them from absolute frame indices and uses the existing simulation reports for ownership, placement, and counts. Ring geometry and anchors carry across the morph, lookup, failover, and virtual-node scenes. The virtual-node scene uses an explicit reset to introduce its own fixture.

The review includes 50 native [keyframes](../output/production-review/keyframes), [scene contact sheets](../output/production-review/contact-sheets), a [master storyboard](../output/production-review/contact-sheets/contact-master.png), [short motion reviews](../output/production-review/motion), [narration cues](../output/production-review/voiceover-cues.md), and the [implementation report](../output/production-review/implementation-report.md). The cue sheet also comes as [JSON](../output/production-review/voiceover-cues.json). Narration timings within each scene are approximate.

```powershell
npm run cues:production
$env:CAPTURE_PRODUCTION = '1'
npm run test:e2e -- e2e/production.spec.ts
Remove-Item Env:CAPTURE_PRODUCTION
npm run contact-sheets:production
```

To reuse a running preview, set `$env:E2E_PREVIEW_URL` to its local address before running Playwright. Capture checks all four native presets. The [timing sample](../output/production-review/performance.json) reports warmed CPU scene evaluation and render submission in Chromium with SwiftShader.

## Phase 5 visual review

The production preview uses the refined cut. The [initial audit](../output/quality-review/initial-audit.md), [final audit](../output/quality-review/final-audit.md), and [refinement log](../output/quality-review/refinement-log.md) document the changes and verification. The preserved [baseline](../output/quality-review/before) and the [refined capture](../output/quality-review/after) include native keyframes, scene contact sheets, and 360 × 640 mobile storyboards. The [comparison folder](../output/quality-review/comparisons) pairs the same frames and presets.

Run Vite in one terminal and run the review against its URL from a second terminal.

```powershell
npm run review:production
npm run review:production -- --url http://localhost:5173/ --frames 1363-1393,3084
npm run cues:production
```

Use inclusive frame ranges and comma-separated selections. To capture a baseline into a separate root, use `--stage before --output output/my-review`. Use the same `--output` directory with the default after stage to build comparisons. The command protects an existing baseline folder.

For a complete silent draft at 360 × 640 and 60 FPS, add `--draft-video`. The `--video-only` option makes the draft and full-timeline validation report without repeating the contact sheets or timing samples. FFmpeg must be available on PATH or supplied through `--ffmpeg` or `FFMPEG_PATH`. The draft is written to [the quality-review preview folder](../output/quality-review/preview). The browser test suite also accepts `CAPTURE_REVIEW_ROOT` when capturing into a disposable directory.

Review mobile framing at the actual 360 × 640 canvas size and compare the [boundary sheet](../output/quality-review/after/contact-sheets/boundaries.png) with the [baseline cuts](../output/quality-review/before/contact-sheets/boundaries.png). The [cue sheet](../output/quality-review/voiceover-cues.md) lists exact scene cuts, revised internal cues, and provisional phrase windows.

For final production, use `production` at 1080 × 1920, 60 FPS, device pixel ratio 1, and export mode. Use the preset's selective bloom and up to 4× composer MSAA. The timing and resource samples use Chromium SwiftShader. Hardware playback and word-level sync can be checked once a delivery GPU and recorded narration are available.

## Phase 6 production export

The [silent master](../output/production/consistent-hashing-silent.mp4) is a fast-start, limited-range BT.709 H.264 MP4. The [production report](../output/production/reports/production-report.md) lists the exact frame count, rendering time, and verification evidence. The lossless [PNG sequence](../output/production/frames), [cover candidates](../output/production/thumbnails), [render log](../output/production/logs/render.log), and [manifest](../output/production/render-manifest.json) are retained for future encodes.

### Windows setup

Use Node 22.13+ on the 22.x line, Node 24, or Node 26+, and npm 10+. Install project dependencies with `npm install`, then run `npx playwright install chromium`. Install a portable Windows FFmpeg build with `libx264`, `zscale`, and FFprobe. Add its `bin` folder to PATH or set `FFMPEG_PATH` and `FFPROBE_PATH` to the executables. The commands also recognize executables in `.tools`. An existing local `imageio-ffmpeg` installation can supply FFmpeg when it is otherwise unavailable.

```powershell
npm run build
npm run render:preflight
npm run render:benchmark
npm run render:production
npm run encode:production
npm run verify:production -- --delivery
npm run review:playback
```

`npm run export:production` builds, checks the environment, benchmarks and captures the smoke frames, renders the sequence, validates every PNG, encodes, verifies, and writes the comparison sheet, covers, and report. Use `--resume` to continue an interrupted pipeline and `--output` to select a new artifact directory. The browser renders from a private loopback server containing a snapshot of `dist`. It uses the existing `captureFrame()` API, which evaluates absolute frame time, waits for Troika, and snapshots the backing canvas after WebGL submission.

| Export preset | Native size | Output FPS | Native PNG count |
| ------------- | ----------- | ---------: | ---------------: |
| Draft         | 360 × 640   |         30 |            1,590 |
| Preview       | 540 × 960   |         60 |            3,180 |
| Production    | 1080 × 1920 |         60 |            3,180 |
| Landscape     | 1920 × 1080 |         60 |            3,180 |

`npm run render:draft` evaluates original timeline frames 0, 2, 4, …, 3178. `npm run render:preview` and `npm run render -- --preset landscape` use the full 60 FPS timeline. The preset is part of the fingerprint and defaults to its own output directory.

### Checkpoints and partial jobs

```powershell
npm run render:production -- --frame 2450 --output output/frame-inspection
npm run render:production -- --start-frame 1620 --end-frame 2219 --output output/lookup-inspection
npm run render:production -- --resume
```

Ranges are inclusive on the original 60 FPS timeline. A Draft range selects its included even frames. `--benchmark` uses its own representative sample. Windows uses hardware ANGLE D3D11 by default. Use `--gpu software` when hardware WebGL is unavailable and select a separate output directory. `--workers 1` is the supported worker count. `--retries` sets the retry count per failed capture, with a default of three. `--quiet` sends checkpoint details to `logs/render.log` and preserves the run summary.

On interruption, the renderer stops requesting frames, checkpoints progress, and closes its Chromium instance and private server. A resumed job validates each file's dimensions, CRCs, decompressed scanlines, alpha channel, fingerprint, frame index, and any saved SHA-256 digest. It adopts an intact frame already written before a checkpoint and repairs missing or corrupt frames. A different build or renderer fingerprint requires another directory. The benchmark estimates PNG storage from sampled file sizes and the renderer checks free disk space before capture. This production sequence occupies about 688 MiB.

### Encoding, verification, and narration

The master uses software libx264 `slow` at CRF 16. `npm run encode:production -- --profile balanced` also uses the original production PNGs and creates a separate CRF 19 `medium` file. `npm run encode:production -- --profile review` consumes the 540 × 960 preview sequence and uses CRF 23 `fast`. FFmpeg converts full-range sRGB pixels to limited-range BT.709 with `zscale`. FFprobe checks actual decoded frame count, PTS cadence, codec, dimensions, duration, stream mapping, and color metadata. The delivery review decodes matching indices back to sRGB for comparison and copies the cover images from the original PNGs.

Supply your own narration using `npm run audio:merge -- --input assets/audio/voiceover.wav`. Optional `--correct-duration`, `--normalize`, and `--alignment` enable pitch-preserving correction, measured loudness processing, and ElevenLabs phrase checks. Without a verified alignment and the explicit `--confirm-sync` option, the narrated file is labeled a review. See the [audio guide](../assets/audio/README.md) and [provisional narration cues](../output/quality-review/voiceover-cues.md).

### Troubleshooting and reuse

- For a browser crash or WebGL context loss, resume the same job to reopen Chromium and verify the saved frames. If hardware fails preflight, benchmark a separate software job before rendering the full sequence.
- For black frames, stale text, or unexpected dimensions, regenerate the native smoke sheet from the built production page and check its mode, bundled fonts, preset, and GPU support. Browser CSS dimensions have no effect on the export.
- For slow rendering or low disk space, use the benchmark on the target GPU and check `logs/render.log`. Retain the production preset for the master. Use Draft or Preview for faster reviews.
- For FFmpeg errors, check the actual executable paths, libx264 and zscale support, and the matching completed manifest. If color looks different in a player, compare the decoded PNGs and FFprobe metadata before changing the conversion.
- For mistimed narration, inspect the phrase alignment report and use a timed recording or explicit duration correction. Listen for natural pacing before confirming sync.

For another explainer, provide its production registry and timeline, keeping the frame index and preset semantics of the browser API. Set `PROJECT_ID`, benchmark frames, and cover choices in `scripts/export/config.ts`, and adapt the phrase cue data to the new narration. Keep distinct output roots for different timelines and delivery versions.

## Bloom Filter video

Open [Bloom Filter](http://localhost:5173/?video=bloom-filter) from the preview navigation. The original Consistent Hashing video remains at `/`. Bloom Filter runs for 58 seconds. It retells the wedding checklist as a bit-array lookup and shows both a definite miss and a false positive.

Scenes, cue windows, and deterministic demo hash positions live in `src/videos/bloom-filter/`. The fixture uses an eight-bit filter. Inserting Alex Rivera and Sam Lee sets bits 1, 2, 4, and 6. Jordan Lee checks bit 3 and skips storage. Alex Lee checks bits 1 and 6, then reaches storage.

```powershell
npm run cues:bloom-filter
npm run export:production -- --video bloom-filter
npm run export:production -- --video bloom-filter --resume
npm run render:draft -- --video bloom-filter
npm run encode:production -- --video bloom-filter --preset draft
npm run verify:production -- --video bloom-filter --preset draft
```

The 60 FPS production master and 30 FPS draft are written under `output/bloom-filter/production/` and `output/bloom-filter/draft/`. Their render manifests and frame directories are independent. The provisional narration cue sheet is `output/bloom-filter/voiceover-cues.md`. To integrate a recording, pass `--episode bloom-filter --input <path>` to `npm run audio:merge --`.
