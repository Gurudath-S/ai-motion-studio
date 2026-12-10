# AI Motion Studio

Build technical explainers with a reusable Three.js engine, a library of motion graphics components, and a frame-by-frame production pipeline. Author scenes in TypeScript with an AI coding agent or by hand. Each video brings its own story, timeline, and data.

## What you can reuse

| Capability              | What it gives you                                                                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deterministic animation | Evaluate a scene at any frame using the timeline, seeded motion, and synchronized text. Scrub backward, jump to a cue, or render a single frame for review.                       |
| Visual components       | Compose servers, databases, request particles, connection lines, formulas, counters, and technical labels. Use the ring, sectors, and lookup arcs for diagrams that need them.    |
| Video preview           | Switch between videos, play or step through scenes, inspect the component showcase, toggle safe-area guides, and download a native PNG of the current frame.                      |
| Production export       | Render lossless PNG sequences with checkpoints, resume an interrupted job, and encode a final H.264 MP4 with FFmpeg. The CLI verifies frame count, timing, and encoding metadata. |
| Review and narration    | Generate contact sheets and cover candidates, prepare narration cue sheets, and merge a supplied voiceover while copying the video stream.                                        |

## How the studio grows

Every episode is a chance to add a visual pattern the next one can use. Keep the narration, cue timings, and demo data with the episode. When a pattern works across scenes or topics, give it reusable inputs and bring it into the component library.

- **Consistent Hashing** demonstrates infrastructure, routed requests, and mathematical diagrams. Its storage graphic, packets, connection lines, and technical labels were reused in Bloom Filter.
- **Bloom Filter** adds a configurable tile used for guest cards, checklist marks, hash blocks, bit cells, and closing rules. The checklist and bit array are assembled from tiles in the episode. They give a future video a starting point for explaining sets, flags, or bitmaps.
- **Transactional Outbox** adds illustrated tickets, status cards and a transaction boundary. All three episodes support narration-driven preview and synced MP4 export.

## Run locally

Use Node.js 22.13+ on the 22.x line, Node.js 24 LTS, or Node.js 26+, with npm 10+. The preview requires WebGL 2.

```powershell
npm ci
npx playwright install chromium
npm run dev
```

Open the URL Vite prints. These links use its default port.

| Preview                                                   | What to explore                                                 |
| --------------------------------------------------------- | --------------------------------------------------------------- |
| [Consistent Hashing](http://localhost:5173/)              | Routing, the hash ring, failover, and virtual nodes             |
| [Bloom Filter](http://localhost:5173/?video=bloom-filter) | A wedding checklist that becomes a bit-array lookup             |
| [Transactional Outbox](http://localhost:5173/?video=transactional-outbox) | A burger order that illustrates reliable event delivery |
| [Component showcase](http://localhost:5173/showcase)      | Individual graphics and integrated diagrams in development mode |
| [Engine diagnostic](http://localhost:5173/diagnostic)     | Rendering, timing, and preset checks                            |

## Sync a voiceover

Choose an ElevenLabs recording in **Narration sync** and select **Analyze narration**. Review the timed notes, adjust cues and export the synced MP4. See the [setup and workflow](docs/narration.md).

## Make another video

1. Define the episode’s scenes, timeline, and cue markers. Use [Bloom Filter’s episode folder](src/videos/bloom-filter/) as a worked example.
2. Compose scenes with [the shared visual components](src/components/). Use the frame index and episode data to determine each frame’s state so seeking works in either direction.
3. Register the preview in [the app entry point](src/main.ts) and set the timeline, review frames, and cover choices in [the export configuration](scripts/export/config.ts).
4. Review a mobile draft. Render the production master when the labels, motion, and cue timing read clearly.

## Export and verify

Install FFmpeg with `libx264` and `zscale`, plus FFprobe. Put both tools on PATH or set `FFMPEG_PATH` and `FFPROBE_PATH`. The preview’s **Download frame PNG** button saves the current frame. Build the silent master through the CLI. The local **Narration sync** panel can then export a narrated MP4.

```powershell
npm run export:production -- --video bloom-filter
npm run export:production -- --video bloom-filter --resume
npm run cues:bloom-filter
```

Exports, frames, and review artifacts go into the ignored `output/` directory. Use a separate `--output` directory when producing a new cut from changed source.

See the [authoring and production reference](docs/authoring-and-production.md) for scene contracts, component examples, browser automation, preset details, and the full render and narration workflow.
