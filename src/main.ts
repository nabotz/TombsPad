import { initCanvas } from './render/scene/Canvas';
import { startAudio } from './audio/AudioEngine';

const container = document.getElementById('canvas-container') as HTMLElement;
initCanvas(container);

document.addEventListener(
  'pointerdown',
  () => {
    void startAudio();
  },
  { once: true },
);
