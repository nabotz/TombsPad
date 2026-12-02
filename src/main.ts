import { startApp } from './ui/startApp';
import { startAudio } from './audio/AudioEngine';

const container = document.getElementById('app');
if (!container) {
  throw new Error('TombsPad: #app element not found in index.html');
}
startApp(container);

document.addEventListener(
  'pointerdown',
  () => {
    void startAudio();
  },
  { once: true },
);
