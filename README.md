# TombsPad

TombsPad is a browser music sequencer inspired by SimTunes (Maxis, 1996). Paint note symbols on a 3D altar and send Halloween critters across it. Each step plays the sound on the tile the critter lands on.

[Play TombsPad with the 3D mixer](https://nabotz.github.io/TombsPad/?hud=3d)

Built for the Resurrection category of [Kiroween 2026](https://kiroween.devpost.com/).

## Make your first loop

Press **Play demo** to hear the opening pattern. To build your own loop, choose **Start blank** and follow these steps.

1. Select **Paint** and a note symbol, then paint a trail on the altar.
2. Select **Critter**, choose Ghost, Pumpkin, Bat, or Spider, then place it on the trail with a direction.
3. Press **Play**. Critters move one tile per beat. Adjust the tempo to change how fast they move.

Open **Mixer** to change the sound of each channel. Use **Preview** to hear the selected instrument and **Notes** to see what each symbol plays at the current scale and octave. Percussion and effect kits show the sound assigned to each symbol.

Use **Templates** to open an editable pattern. Try a TombsPad original, *Dance of the Sugar Plum Fairy*, or *Moonlight Sonata*. On phones, open **More** to find Templates, Guide, Import, Export, and Share.

## Share and save a project

- **Share** opens a copyable link that restores the altar, critters, tempo, and scale.
- **Export → Grid Pattern** saves that pattern as a JSON file. **Export → Mixer Preset** saves the four mixer channels and the master volume as a separate file.
- **Import** previews a preset file or pasted share link before you load it. Applying a mixer preset keeps the current altar intact.

## Run locally

Use Node.js 22.13 or later on the 22.x line, Node.js 24.x, or Node.js 26 or later.

```bash
git clone https://github.com/nabotz/TombsPad.git
cd TombsPad
npm ci
npm run dev
```

Open the local URL printed by Vite. The development server opens the 3D mixer by default. Add `?hud=dom` to try the classic mixer locally.

These commands run the tests, check lint and formatting, and build the production site.

```bash
npm test
npm run lint
npm run build
```

## How we used Kiro

- **Specs.** We wrote requirements, designs, and implementation tasks for the sequencer state and share-link format before wiring them into the interface. [Core model spec](.kiro/specs/core-model) · [Sharing spec](.kiro/specs/sharing)
- **Steering and hooks.** The ownership map assigned files to teammates. The scope-guard hook blocked edits to another teammate's files during a Kiro session, and handoffs explicitly updated the map. [Ownership map](.kiro/ownership.json) · [Kiro hooks](.kiro/hooks)
- **Property-based tests.** The team used fast-check to verify that share links restore patterns on grids from 8 to 32 tiles per side. Earlier property tests also caught a decoder exception on malformed input. [Team Kiro log](docs/kiro-log/sendori.md)

## License and credits

TombsPad uses Three.js, the Web Audio API, and TypeScript. The code is under the [MIT License](LICENSE). See [audio credits](public/audio/CREDITS.md) for sample sources and licenses.

SimTunes is a trademark of Electronic Arts. This project is not affiliated with or endorsed by Electronic Arts or Maxis.
