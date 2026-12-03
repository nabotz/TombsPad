# TombsPad Audio Assets Provenance

All `.ogg` files under `public/audio/` (`bass/`, `lead/`, `arpeggio/`, `harmony/`, `percussion/`, `effects/`) are original procedural renders from the generator committed in `tools/sound-bank/` (`tones.py`, `percussion.py`, `build_bank.py`, `preview.py`; see its `README.md`).

- **Origin & License:** Original procedural synthesis written for TombsPad, MIT / hackathon-original. Pitched presets come from `tools/sound-bank/tones.py`, drums and effects from `tools/sound-bank/percussion.py`, rendered by `tools/sound-bank/build_bank.py`.
- **Regenerate:** Python 3.9+ and NumPy (`pip install numpy`), then:

  ```
  cd tools/sound-bank
  python build_bank.py ../../sound-bank-out
  ```

  The output folder must not already contain `TombsPad-sound-bank.zip` or `TombsPad-audio-preview.wav`.

- **Format:** The 48 kHz mono 16-bit WAV renders were converted to Ogg Vorbis at quality 5 or 6, keeping the folder layout minus the `samples/` prefix, for example:

  ```
  ffmpeg -i samples/lead/celesta/midi-69-short.wav -c:a libvorbis -q:a 5 public/audio/lead/celesta/midi-69-short.ogg
  ```

- **Breath note:** `whisper-choir`, `breathy-flute` and `tremolo-strings` were rendered with their `breath` field set to `0.0` to remove the sustained breath hiss. `tones.py` currently has `breath` 0.23, 0.13 and 0.061 for them, so set those to `0.0` before rendering to reproduce the shipped files.
- **Originality Note:** All audio files in this directory were generated specifically for TombsPad from original procedural synthesis scripts; zero third-party sample packs or copyrighted assets were used.
