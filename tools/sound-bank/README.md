# TombsPad sound bank generator

These Python scripts generate every sampled sound in `public/audio/`. The sounds are procedural synthesis written for TombsPad: harmonic sums, noise, filters and envelopes in NumPy. No third-party samples or recordings are used. The scripts were written on 2 December 2026, during the Kiroween 2026 submission period.

| File | What it makes |
| --- | --- |
| `tones.py` | Pitched instruments (bass, lead, arpeggio, harmony). Each one is a `Tone` in `TONES`, rendered at three root notes (`ROOTS`) and two articulations, `short` and `held`. |
| `percussion.py` | Drum and effect one-shots (`PERCUSSION`, `EFFECTS`), two takes each. |
| `preview.py` | An 8-bar demo arrangement built from the rendered samples. |
| `build_bank.py` | Renders everything to 48 kHz mono 16-bit WAV, checks pitch and loudness, and writes a ZIP plus the demo WAV. |

## Regenerate

Requires Python 3.9 or newer and NumPy (`pip install numpy`).

```
cd tools/sound-bank
python build_bank.py ../../sound-bank-out
```

The output folder must not already contain `TombsPad-sound-bank.zip` or `TombsPad-audio-preview.wav`. The ZIP holds `samples/<family>/<preset>/midi-<root>-<articulation>.wav` for pitched presets and `samples/<family>/<preset>/take-<n>.wav` for percussion and effects, plus `manifest.json`.

## From WAV to `public/audio/`

`public/audio/` ships 62 of the rendered samples, converted to Ogg Vorbis with the same folder layout minus the `samples/` prefix:

```
ffmpeg -i samples/lead/celesta/midi-69-short.wav -c:a libvorbis -q:a 5 public/audio/lead/celesta/midi-69-short.ogg
```

Quality 5 or 6 was used (see `public/audio/CREDITS.md`).

`whisper-choir`, `breathy-flute` and `tremolo-strings` were rendered with their `breath` field set to `0.0`, which removes the sustained breath hiss. In `tones.py` they currently have `breath` 0.23, 0.13 and 0.061, so set those to `0.0` before rendering to reproduce the shipped files.
