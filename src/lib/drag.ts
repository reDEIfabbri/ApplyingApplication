/** Pointer movement (CSS px) below which a press still counts as a tap: fingers wobble more than mice. */
export const tapSlop = (e: PointerEvent) => (e.pointerType === 'mouse' ? 3 : 10);

/**
 * Tracks a pointer drag started by `e`. `onMove` receives the offset from the
 * start in screen pixels; `onEnd` reports whether the pointer actually moved
 * (a press without movement is a click / tap) and whether the gesture was
 * cancelled – by the browser taking it over for scrolling, or by a second
 * finger touching down (a pinch).
 */
export function drag(
  e: PointerEvent,
  onMove: (dx: number, dy: number, ev: PointerEvent) => void,
  onEnd?: (moved: boolean, cancelled: boolean) => void,
) {
  const sx = e.clientX;
  const sy = e.clientY;
  const id = e.pointerId;
  const slop = tapSlop(e);
  let moved = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    const dx = ev.clientX - sx;
    const dy = ev.clientY - sy;
    if (!moved && Math.hypot(dx, dy) < slop) return;
    moved = true;
    onMove(dx, dy, ev);
  };
  const finish = (cancelled: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('pointerdown', other, true);
    onEnd?.(moved, cancelled);
  };
  const up = (ev: PointerEvent) => ev.pointerId === id && finish(false);
  const cancel = (ev: PointerEvent) => ev.pointerId === id && finish(true);
  const other = (ev: PointerEvent) => ev.pointerId !== id && finish(true);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('pointerdown', other, true);
}

/**
 * Runs `action` for a press: at once for a mouse (as before), but for touch and
 * pen only on a tap – lifting the finger without moving – so that starting to
 * scroll or pinch never creates anything.
 */
export function onTap(e: PointerEvent, action: () => void) {
  if (e.pointerType === 'mouse') {
    action();
    return;
  }
  drag(
    e,
    () => {},
    (moved, cancelled) => {
      if (!moved && !cancelled) action();
    },
  );
}
