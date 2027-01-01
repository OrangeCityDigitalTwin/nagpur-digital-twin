/**
 * The screen rectangles of the station chips that are actually placed this frame.
 * The world label pills read this list so a pill never lands on a chip that was
 * stacked somewhere other than its base position.
 */
export interface ScreenRect {
  x0: number
  x1: number
  y0: number
  y1: number
}

/** One live list, rewritten every frame by the station signs. */
export const chipRects: { list: ScreenRect[] } = { list: [] }