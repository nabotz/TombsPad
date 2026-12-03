"""Render the original eight-bar TombsPad sound-bank audition."""

import math

import numpy as np


SAMPLE_RATE = 48_000
SECONDS_PER_BEAT = 0.5
BEATS_PER_BAR = 4
PROGRESSION = (
    "Am(add9)", "Dm/F", "Fmaj7", "E7(b9)",
    "Am(add9)", "Bm7(b5)", "E7(b9)", "Am",
)

BASS = (
    (33, 45, 40, 43), (41, 50, 45, 43), (41, 48, 45, 43), (40, 47, 40, 44),
    (33, 45, 40, 43), (35, 47, 41, 38), (40, 47, 40, 44), (33, 45, 40, 33),
)
VOICINGS = (
    (60, 64, 71), (62, 65, 69), (60, 64, 69), (62, 68, 77),
    (60, 69, 76), (62, 65, 69), (62, 68, 77), (60, 69, 76),
)
LEAD = (
    ((0.5, 76), (1.25, 71), (1.75, 72), (2.75, 69)),
    ((0.25, 74), (1.25, 77), (2.5, 76), (3.0, 74)),
    ((0.5, 81), (1.5, 79), (2.0, 76), (2.75, 72)),
    ((0.5, 71), (1.5, 74), (2.0, 77)),
    ((0.75, 81), (1.5, 76), (2.25, 72), (3.0, 71)),
    ((0.5, 74), (1.5, 77), (2.25, 81), (3.0, 77)),
    ((0.5, 83), (1.25, 81), (2.0, 77)),
    ((0.75, 72), (1.5, 71), (2.25, 69)),
)


def render_preview(play_pitched, play_unpitched):
    """Return a stereo float64 mix at 48 kHz from the supplied mono sample players.

    Pitched callback arguments are preset slug, MIDI note, duration in seconds,
    and articulation ("short" or "held"). Unpitched callbacks receive the preset
    slug and a zero-based variation index.
    """
    bar_count = len(PROGRESSION)
    track_seconds = bar_count * BEATS_PER_BAR * SECONDS_PER_BEAT + 1.4
    mix = np.zeros((round(track_seconds * SAMPLE_RATE), 2), dtype=np.float64)

    def mix_note(mono, beat, gain, pan=0.0):
        start = round(beat * SECONDS_PER_BEAT * SAMPLE_RATE)
        frame_count = min(len(mono), len(mix) - start)
        if frame_count <= 0:
            return
        audio = np.asarray(mono[:frame_count], dtype=np.float64) * gain
        angle = (pan + 1.0) * math.pi / 4.0
        mix[start : start + frame_count, 0] += audio * math.cos(angle)
        mix[start : start + frame_count, 1] += audio * math.sin(angle)

    def pitched(slug, midi, beat, seconds, articulation, gain, pan=0.0):
        mix_note(play_pitched(slug, midi, seconds, articulation), beat, gain, pan)

    def unpitched(slug, variant, beat, gain, pan=0.0):
        mix_note(play_unpitched(slug, variant), beat, gain, pan)

    for bar, (bass, voicing, melody) in enumerate(zip(BASS, VOICINGS, LEAD, strict=True)):
        beat = bar * BEATS_PER_BAR
        bass_preset = "hollow-wood-bass" if bar < 4 else "soft-sub"
        lead_preset = "breathy-flute" if bar < 4 else "celesta"
        lead_articulation = "held" if bar < 4 else "short"
        for offset, midi, seconds, gain in zip(
            (0.0, 1.5, 2.0, 3.5), bass, (0.55, 0.22, 0.5, 0.19),
            (0.45, 0.25, 0.38, 0.16), strict=True,
        ):
            articulation = "held" if offset in (0.0, 2.0) else "short"
            pitched(bass_preset, midi, beat + offset, seconds, articulation, gain, -0.04)

        # Reuse the same voices across the cadence so their semitone resolutions are audible.
        inner_presets = ("reed-organ", "thin-violin", "glass-pad")
        for slug, midi, pan in zip(inner_presets, voicing, (-0.33, 0.21, 0.45), strict=True):
            pitched(slug, midi, beat, 0.94, "held", 0.12, pan)
            if bar in (3, 6):
                pitched(slug, midi, beat + 3.0, 0.45, "held", 0.19, pan)
            elif bar < bar_count - 1:
                pitched(slug, midi, beat + 2.0, 0.64, "held", 0.085, pan)

        if bar in (2, 5, 7):
            pitched("choir-pad", voicing[0] - 12, beat + 0.25, 1.12, "held", 0.10, -0.49)
        for index, (offset, midi) in enumerate(melody):
            gain = 0.28 if index == 0 else 0.22
            pitched(lead_preset, midi, beat + offset, 0.31, lead_articulation, gain, 0.13)

    for step in range(bar_count * 16):
        if step >= (bar_count - 1) * 16 + 12:
            break
        beat = step / 4.0
        bar, bar_step = divmod(step, 16)
        variant = (step // 3) % 2

        if bar_step in (0, 8):
            unpitched("kick", variant, beat, 0.33 if bar_step == 0 else 0.23)
        if bar_step in (4, 12):
            unpitched("rimshot", variant, beat, 0.19, -0.19)
        if bar_step == 14 and bar in (1, 2, 5):
            unpitched("bone-tap", variant, beat, 0.13, 0.43)

        # Accent periods of six and eight sixteenth notes coincide every 24 steps.
        shaker_step = step % 6
        if shaker_step in (0, 3):
            unpitched("shaker", variant, beat, 0.14 if shaker_step == 0 else 0.055, -0.40)
        pluck_step = step % 8
        if pluck_step in (0, 3):
            midi = VOICINGS[bar][(step // 8 + int(pluck_step == 3)) % 3]
            gain = 0.16 if pluck_step == 0 else 0.09
            pitched("glass-pluck", midi, beat, 0.25, "short", gain, 0.51)

    unpitched("candle-hiss", 0, 0.1, 0.07, -0.56)
    unpitched("portal-breath", 1, 27.5, 0.075, 0.39)

    dry = mix.copy()
    for seconds, gain in ((0.049, 0.08), (0.077, 0.047), (0.131, 0.028)):
        frames = round(seconds * SAMPLE_RATE)
        mix[frames:] += dry[:-frames, ::-1] * gain

    fade_frames = round(0.18 * SAMPLE_RATE)
    mix[-fade_frames:] *= np.linspace(1.0, 0.0, fade_frames)[:, np.newaxis]
    peak = float(np.max(np.abs(mix)))
    if peak > 0.0:
        mix *= 0.89 / peak
    return mix
