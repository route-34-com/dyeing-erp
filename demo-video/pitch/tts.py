"""Speak each scene's narration with the Indian-English neural voice and record its length."""
import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts

VOICE = "en-IN-PrabhatNeural"
RATE = "-4%"
HERE = Path(__file__).parent


def duration(path: Path) -> float:
    """Return an audio file's length in seconds."""
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


async def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    scenes = json.loads((HERE / "script.json").read_text(encoding="utf-8"))
    lengths = {}
    for scene in scenes:
        mp3 = out / f"{scene['id']}.mp3"
        for attempt in range(6):
            if mp3.exists() and mp3.stat().st_size > 2000:
                break
            try:
                await edge_tts.Communicate(scene["text"], VOICE, rate=RATE).save(str(mp3))
            except edge_tts.exceptions.EdgeTTSException as exc:
                mp3.unlink(missing_ok=True)
                print(scene["id"], "retry", attempt + 1, type(exc).__name__)
                await asyncio.sleep(3 + attempt * 3)
        lengths[scene["id"]] = round(duration(mp3), 2)
        print(scene["id"], lengths[scene["id"]])
    (out / "durations.json").write_text(json.dumps(lengths, indent=1), encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main(Path(sys.argv[1])))
