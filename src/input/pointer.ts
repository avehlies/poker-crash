import type { GameState } from '../core';
import { cellAt, columnAt, dragTo, startDrag, type BoardGeometry, type Drag } from './drag';
import type { Slide } from './slider';

export interface PointerTarget {
  /** Null while the board cannot be played. */
  state(): GameState | null;
  geometry(): BoardGeometry;
  select(col: number, row: number): void;
  /** A press on a cell; true if it was used up (no drag starts). */
  tap?(col: number, row: number): boolean;
  slideTo(slide: Slide): void;
  /** The press that may have been dragging has ended. */
  release?(): void;
}

/** Drag a tile sideways with a finger or mouse. */
export function listenPointer(element: HTMLElement, target: PointerTarget) {
  let drag: Drag | null = null;
  const local = (event: PointerEvent) => {
    const box = element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const end = (event: PointerEvent) => {
    if (drag?.pointerId !== event.pointerId) return;
    drag = null;
    target.release?.();
  };

  element.addEventListener('pointerdown', (event) => {
    const state = target.state();
    if (!state || drag || event.button !== 0) return;
    const { x, y } = local(event);
    const { columns, rows } = state.config;
    const cell = cellAt(target.geometry(), x, y, columns, rows);
    if (cell && target.tap?.(cell.col, cell.row)) {
      event.preventDefault();
      return;
    }
    if (cell) target.select(cell.col, cell.row);
    drag = startDrag(state, event.pointerId, cell);
    if (drag) element.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  element.addEventListener('pointermove', (event) => {
    const state = target.state();
    if (!state || drag?.pointerId !== event.pointerId) return;
    const slide = dragTo(drag, columnAt(target.geometry(), local(event).x, state.config.columns));
    if (slide) target.slideTo(slide);
  });
  element.addEventListener('pointerup', end);
  element.addEventListener('pointercancel', end);
  element.addEventListener('lostpointercapture', end);
  element.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    get dragging() {
      return drag !== null;
    },
    /** Forget a drag in progress, for example when the game pauses. */
    cancel() {
      drag = null;
      target.release?.();
    },
  };
}
