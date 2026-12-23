import type { EdgeInputs, InputState } from '../types';

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'F3',
  'F4',
  'F5',
]);

/**
 * Manages continuous held inputs and edge-triggered one-shot actions.
 * Clears held keys on window blur or tab visibility change so controls never stick.
 */
export class InputManager {
  private held = new Set<string>();
  private queuedEdges: EdgeInputs = {
    pause: false,
    reset: false,
    camera: false,
    mute: false,
    start: false,
    togglePerf: false,
    toggleAiDebug: false,
    toggleInputMonitor: false,
    boxPit: false,
    cycleTyre: false,
  };
  private attached = false;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (PREVENT_DEFAULT_CODES.has(code)) {
      e.preventDefault();
    }

    const wasDown = this.held.has(code);
    this.held.add(code);

    if (!wasDown) {
      if (code === 'Escape' || code === 'KeyP') {
        this.queuedEdges.pause = true;
      } else if (code === 'KeyR') {
        this.queuedEdges.reset = true;
      } else if (code === 'KeyC') {
        this.queuedEdges.camera = true;
      } else if (code === 'KeyM') {
        this.queuedEdges.mute = true;
      } else if (code === 'F3') {
        this.queuedEdges.togglePerf = true;
      } else if (code === 'F4') {
        this.queuedEdges.toggleAiDebug = true;
      } else if (code === 'F5') {
        this.queuedEdges.toggleInputMonitor = true;
      } else if (code === 'KeyB') {
        this.queuedEdges.boxPit = true;
      } else if (code === 'KeyT') {
        this.queuedEdges.cycleTyre = true;
      } else if (code === 'Enter' || code === 'Space') {
        this.queuedEdges.start = true;
      }
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.clearAll();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearAll();
    }
  };

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    // Capture phase prevents focused UI buttons from swallowing turning/race keys.
    window.addEventListener('keydown', this.onKeyDown, { capture: true, passive: false });
    window.addEventListener('keyup', this.onKeyUp, { capture: true });
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown, { capture: true });
    window.removeEventListener('keyup', this.onKeyUp, { capture: true });
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.clearAll();
  }

  clearAll(): void {
    this.held.clear();
    this.queuedEdges.pause = false;
    this.queuedEdges.reset = false;
    this.queuedEdges.camera = false;
    this.queuedEdges.mute = false;
    this.queuedEdges.start = false;
    this.queuedEdges.togglePerf = false;
    this.queuedEdges.toggleAiDebug = false;
    this.queuedEdges.toggleInputMonitor = false;
    this.queuedEdges.boxPit = false;
    this.queuedEdges.cycleTyre = false;
  }

  consumeEdges(): EdgeInputs {
    const out: EdgeInputs = { ...this.queuedEdges };
    this.queuedEdges.pause = false;
    this.queuedEdges.reset = false;
    this.queuedEdges.camera = false;
    this.queuedEdges.mute = false;
    this.queuedEdges.start = false;
    this.queuedEdges.togglePerf = false;
    this.queuedEdges.toggleAiDebug = false;
    this.queuedEdges.toggleInputMonitor = false;
    this.queuedEdges.boxPit = false;
    this.queuedEdges.cycleTyre = false;
    return out;
  }

  readState(): InputState {
    return {
      throttle: this.held.has('KeyW') || this.held.has('ArrowUp'),
      brake: this.held.has('KeyS') || this.held.has('ArrowDown'),
      left: this.held.has('KeyA') || this.held.has('ArrowLeft'),
      right: this.held.has('KeyD') || this.held.has('ArrowRight'),
      handbrake: this.held.has('Space'),
      boost: this.held.has('ShiftLeft') || this.held.has('ShiftRight'),
    };
  }
}
