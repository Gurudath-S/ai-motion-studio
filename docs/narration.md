# Narration sync

Run `npm run dev` and open an episode on localhost. The **Narration sync** panel runs in the local development studio. Preview works with the authored Three.js scenes. Export requires the episode’s silent production MP4 and FFmpeg with FFprobe.

## Use a recording

1. Choose one complete English voiceover, such as an ElevenLabs MP3 or WAV. The upload limit is 64 MiB including the optional timing file. The duration limit is ten minutes.
2. Optionally open **Use existing timestamps** and select ElevenLabs character alignment JSON, timed words, or a saved studio timing file. Supplying timestamps skips transcription. A saved studio file restores edited cue times with the same recording and episode.
3. Select **Analyze narration**. The studio transcribes on this computer, matches the words to the episode script in order, and generates timed notes for scenes and selected actions. Each entry includes a short authored label, a transcript excerpt, and a source frame.
4. Play or scrub the **Voiceover timeline**. Click a moment to jump there. The recording drives the animation. Clear **Follow narration** to use the original timeline again.
5. Check amber entries. **Review** indicates a weak match or unexpected extra words. **Estimated** means the studio interpolated the timing between other cues. Adjust the start in seconds. The first frame stays at zero and later times must increase. Changes snap to video frames.
6. **Save notes** downloads Markdown. **Save timing** downloads editable JSON for the next session. Save before refreshing or switching episodes.
7. Select **Export synced MP4**. The studio retimes the existing silent master between cues, encodes H.264 with AAC, checks frame count, timestamps and duration, and downloads the result. Speech keeps its recorded pace. The output rounds up to a whole frame.

Each analysis saves the decoded recording, timing JSON and notes in `output/<episode>/sync/<recording-id>/`. Each export creates its own subdirectory with the MP4, edited notes, timing map and verification report. These local artifacts are ignored by Git. The original scene definitions and silent master are reusable for another take.

Use the current silent master for the selected episode. A visually older master with the same duration and resolution can pass the format checks. Rebuild it after changing the source animation. If no master exists, run the usual production export and analyze the recording again.

```powershell
npm run export:production -- --video transactional-outbox
```

Use `--video bloom-filter` for Bloom Filter. Omit the video flag for Consistent Hashing. For an existing render with changed source, follow the [production guide](authoring-and-production.md) and keep a matching master in the default production folder.

## Private narration

The Outbox example ships with short timing cues. For full phrase matching and extra-speech checks, keep an optional `transactional-outbox-narration.md` in the project root. Use one fenced `text` block per scene, in timeline order. A leading bracketed tone direction is ignored. Git ignores root files named `*-narration.md`. The legacy Outbox CLI alignment check needs the full local narration.

## Set up local transcription on another machine

This checkout uses Python 3.12 and an isolated environment. From the project root on Windows, run the following once with internet access. The model and environment live under the ignored `.tools/` directory.

```powershell
python -m venv .tools/speech
.tools/speech/Scripts/python.exe -m pip install -r scripts/narration/requirements.txt
$env:HF_HUB_DISABLE_XET = '1'
.tools/speech/Scripts/python.exe -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-base.en',local_dir='.tools/whisper-base.en',allow_patterns=['config.json','model.bin','tokenizer.json','vocabulary.*','preprocessor_config.json'])"
```

On macOS or Linux use `.tools/speech/bin/python`. To use an existing environment set `STUDIO_SPEECH_PYTHON` to its Python executable. The recognizer loads the model locally. No ElevenLabs API key is required.

The English recognizer can mishear technical terms. The script and transcript appear separately in the notes so you can compare them. Matching uses the episode’s existing script and visual landmarks. A new story needs its own authored scenes and landmark definitions in [targets.ts](../scripts/narration/targets.ts). Large speed changes may repeat or skip source frames. Check short actions in playback before publishing.
