"""Offline English word timestamps for AI Motion Studio."""
import json
import re
import sys
from pathlib import Path

from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio


def transcribe(model, audio, offset=0):
    segments, _ = model.transcribe(audio, language="en", word_timestamps=True,
                                   condition_on_previous_text=False, beam_size=5)
    return [
        {"word": word.word.strip(), "start": float(word.start + offset),
         "end": float(word.end + offset), "probability": float(word.probability)}
        for segment in segments for word in (segment.words or []) if word.word.strip()
    ]


def recover_ending(words, tail):
    # A final short utterance can be lost at a decoder window boundary.
    # Only replace a shorter ending after both passes agree on words and timing.
    def phrase(items, index):
        return [re.sub(r"[^a-z0-9]", "", item["word"].lower())
                for item in items[index:index + 3]]

    for i in range(len(words) - 3, -1, -1):
        for j in range(len(tail) - 2):
            if (abs(words[i]["start"] - tail[j]["start"]) < 0.45
                    and phrase(words, i) == phrase(tail, j)
                    and len(tail) - j > len(words) - i + 1
                    and (i == 0 or words[i - 1]["start"] <= tail[j]["start"])):
                return words[:i] + tail[j:]
    return words


def main():
    model_dir = Path(__file__).resolve().parents[2] / ".tools" / "whisper-base.en"
    if not (model_dir / "model.bin").exists():
        raise SystemExit("Install the local speech model using the narration setup guide.")
    model = WhisperModel(str(model_dir), device="cpu", compute_type="int8",
                         local_files_only=True, cpu_threads=4)
    audio = decode_audio(sys.argv[1], sampling_rate=16000)
    words = transcribe(model, audio)
    start = max(0, len(audio) // 16000 - 14)
    if start:
        tail = transcribe(model, audio[start * 16000:], start)
        words = recover_ending(words, tail)
    print(json.dumps(words))


if __name__ == "__main__":
    main()
