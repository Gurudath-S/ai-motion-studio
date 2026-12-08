# Optional narration

Place your authorized, complete ElevenLabs recording here as `voiceover.wav`, or pass another FFmpeg-readable format with `--input`. See the [phrase and scene cue sheet](../../output/quality-review/voiceover-cues.md).

```powershell
npm run audio:merge -- --input assets/audio/voiceover.wav
npm run audio:merge -- --input assets/audio/voiceover.mp3 --correct-duration --normalize
npm run audio:merge -- --input assets/audio/voiceover.wav --alignment assets/audio/voiceover-alignment.json
```

The merge step analyzes the source and preserves its channel layout. Duration correction and measured loudness normalization are explicit options. The preparation step uses 48 kHz 24-bit PCM, pads with silence when needed, and trims only confirmed trailing silence. The video stream is copied and the narration is encoded to 48 kHz AAC.

ElevenLabs alignment can be supplied as the character arrays directly or under `alignment` or `normalized_alignment` in the JSON. The report compares matched phrases against the provisional cue windows. Listen to the result at 1× speed. Use `--confirm-sync` on the first delivery run after human review if the phrase alignment passes. The verification command for a narrated candidate is `npm run verify:production -- --audio --input output/production/consistent-hashing-narrated-review.mp4`. Pass a separate `--output` for its verification reports if you want to retain the silent report beside them.
