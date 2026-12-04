// Frame_Manager size ownership and the UI pass once the canvas covers the Mixer_Area
// (three-hud-mixer task 13.4; Requirements 4.1, 4.2, 4.5, 4.6, 6.7).
//
// The renderer is a recording stand-in for the WebGLRenderer methods the Frame_Manager calls, so
// the test runs in Node. The Layout_Areas are the real `createLayoutArea`, fed elements that only
// report their bounding rects, so the skip decision comes from the real clipping code.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Object3D, PerspectiveCamera, type Vector2, type Vector4 } from 'three';
import {
  createFrameManager,
  type AltarPassLike,
  type FrameRenderer,
} from '../../../src/ui/three/FrameManager.js';
import { createLayoutArea } from '../../../src/ui/three/layoutAreas.js';

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

class RecordingRenderer implements FrameRenderer {
  autoClear = true;
  readonly shadowMap = { enabled: false };
  pixelRatio = 1;
  width = 300;
  height = 150;
  readonly setSizeCalls: [number, number, boolean | undefined][] = [];
  readonly setPixelRatioCalls: number[] = [];
  readonly rendered: Object3D[] = [];
  readonly shadowStates: boolean[] = [];
  clearDepthCalls = 0;

  getPixelRatio(): number {
    return this.pixelRatio;
  }
  setPixelRatio(value: number): void {
    this.setPixelRatioCalls.push(value);
    this.pixelRatio = value;
  }
  setSize(width: number, height: number, updateStyle?: boolean): void {
    this.setSizeCalls.push([width, height, updateStyle]);
    this.width = width;
    this.height = height;
  }
  getDrawingBufferSize(target: Vector2): Vector2 {
    return target.set(
      Math.floor(this.width * this.pixelRatio),
      Math.floor(this.height * this.pixelRatio),
    );
  }
  getViewport(target: Vector4): Vector4 {
    return target.set(0, 0, this.width, this.height);
  }
  getScissor(target: Vector4): Vector4 {
    return target.set(0, 0, this.width, this.height);
  }
  getScissorTest(): boolean {
    return false;
  }
  getRenderTarget(): null {
    return null;
  }
  setViewport(): void {}
  setScissor(): void {}
  setScissorTest(): void {}
  setRenderTarget(): void {}
  clear(): void {}
  clearDepth(): void {
    this.clearDepthCalls++;
  }
  render(scene: Object3D): void {
    this.rendered.push(scene);
    this.shadowStates.push(this.shadowMap.enabled);
  }
}

function altarPassStub(): AltarPassLike {
  return { renderAltarWithBloom: () => {}, dispose: () => {} };
}

/** An element that only reports a bounding rect, as `createLayoutArea` reads it. */
function boxElement(box: () => Box): Element {
  const rect = (): DOMRect => {
    const { left, top, width, height } = box();
    return {
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    };
  };
  return {
    isConnected: true,
    closest: () => null,
    getClientRects: () => [rect()],
    getBoundingClientRect: rect,
  } as unknown as Element;
}

describe('Frame_Manager size ownership', () => {
  it('sizes the drawing buffer with updateStyle false and caps the pixel ratio at 2', () => {
    const renderer = new RecordingRenderer();
    const fm = createFrameManager(
      {
        renderer,
        uiScene: new Object3D(),
        uiCamera: new PerspectiveCamera(),
        createAltarPass: altarPassStub,
        ownsSize: true,
        containerSize: () => ({ width: 800, height: 900 }),
        devicePixelRatio: () => 3,
      },
      [],
    );
    fm.syncSizes();
    expect(renderer.setSizeCalls).toEqual([[800, 900, false]]);
    expect(renderer.setPixelRatioCalls).toEqual([2]);
    fm.syncSizes(); // unchanged size and dpr: no second setSize
    expect(renderer.setSizeCalls).toHaveLength(1);
  });

  it('never calls setSize until ownership is taken, then calls it with updateStyle false', () => {
    const renderer = new RecordingRenderer();
    const fm = createFrameManager(
      {
        renderer,
        uiScene: new Object3D(),
        uiCamera: new PerspectiveCamera(),
        createAltarPass: altarPassStub,
        containerSize: () => ({ width: 640, height: 480 }),
        devicePixelRatio: () => 1.5,
      },
      [],
    );
    fm.renderFrame();
    expect(renderer.setSizeCalls).toEqual([]);
    expect(renderer.setPixelRatioCalls).toEqual([]);
    fm.setOwnsSize(true);
    fm.syncSizes();
    expect(renderer.setSizeCalls).toEqual([[640, 480, false]]);
    expect(renderer.setPixelRatioCalls).toEqual([1.5]);
  });
});

describe('Frame_Manager UI pass and the canvas box', () => {
  const stage: Box = { left: 0, top: 60, width: 1000, height: 500 };
  const reserve: Box = { left: 200, top: 600, width: 600, height: 300 };
  const savedWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = {
      innerWidth: 1000,
      innerHeight: 1000,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });

  afterEach(() => {
    (globalThis as { window?: unknown }).window = savedWindow;
  });

  function drawOnce(canvasBox: Box): { renderer: RecordingRenderer; uiScene: Object3D } {
    const renderer = new RecordingRenderer();
    const uiScene = new Object3D();
    const canvas = boxElement(() => canvasBox);
    const altar = createLayoutArea(
      'altar',
      boxElement(() => stage),
      canvas,
    );
    const mixer = createLayoutArea(
      'mixer',
      boxElement(() => reserve),
      canvas,
    );
    const fm = createFrameManager(
      {
        renderer,
        uiScene,
        uiCamera: new PerspectiveCamera(),
        createAltarPass: () => ({
          ...altarPassStub(),
          renderAltarWithBloom: () => expect(renderer.shadowMap.enabled).toBe(false),
        }),
        ownsSize: true,
        containerSize: () => ({ width: canvasBox.width, height: canvasBox.height }),
        devicePixelRatio: () => 1,
      },
      [altar, mixer],
    );
    fm.renderFrame(0);
    expect(fm.altarViewportHeightBufferPx()).toBe(stage.height);
    fm.dispose();
    altar.dispose();
    mixer.dispose();
    return { renderer, uiScene };
  }

  it('skips the UI pass while the canvas covers only the stage', () => {
    const { renderer, uiScene } = drawOnce(stage);
    expect(renderer.rendered).not.toContain(uiScene);
  });

  it('draws the UI pass once the canvas covers the stage and the dock', () => {
    const { renderer, uiScene } = drawOnce({ left: 0, top: 60, width: 1000, height: 900 });
    expect(renderer.rendered).toEqual([uiScene]);
    expect(renderer.clearDepthCalls).toBe(1);
    expect(renderer.shadowStates).toEqual([true]);
    expect(renderer.shadowMap.enabled).toBe(false);
  });
});
