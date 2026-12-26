/** Rows drawn: the board itself plus the preview row below the waterline. */
export const PREVIEW_ROWS = 1;

export interface Layout {
  cell: number;
  x: number;
  y: number;
  width: number;
  waterline: number;
  height: number;
}

/** The largest whole-pixel board that fits a canvas of this size, centred. */
export function computeLayout(width: number, height: number, columns: number, rows: number): Layout {
  const margin = 4;
  const cell = Math.max(
    8,
    Math.floor(Math.min((width - margin * 2) / columns, (height - margin * 2) / (rows + PREVIEW_ROWS))),
  );
  const total = cell * (rows + PREVIEW_ROWS);
  const x = Math.floor((width - cell * columns) / 2);
  const y = Math.floor((height - total) / 2);
  return { cell, x, y, width: cell * columns, waterline: y + cell * rows, height: total };
}
