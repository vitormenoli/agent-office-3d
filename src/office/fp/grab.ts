/** The character held by the mouse in the overview (mutable, read every frame). See DragLayer.tsx. */
export const grab = {
  /** Agent key or PLAYER_KEY; null: nothing held. */
  key: null as string | null,
  /** The pointer moved enough to be a drag, not a click. */
  moved: false,
  /** Time of the last drop, so the click that ends a drag doesn't select anything. */
  droppedAt: 0,
};

/** True for the click event fired by the release that ended a drag. */
export const wasDrag = (): boolean => grab.moved || performance.now() - grab.droppedAt < 80;
