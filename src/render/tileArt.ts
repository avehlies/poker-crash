import { RANK_NAMES, RANK_STYLES } from './palette';

/** Suit shapes, drawn in a box of side `s` centred on (x, y). */
function suitPath(ctx: CanvasRenderingContext2D, suit: number, x: number, y: number, s: number) {
  const h = s / 2;
  const circle = (cx: number, cy: number, r: number) => {
    ctx.moveTo(cx + r, cy);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  };
  const stem = () => {
    ctx.moveTo(x, y);
    ctx.lineTo(x + h * 0.38, y + h);
    ctx.lineTo(x - h * 0.38, y + h);
    ctx.closePath();
  };
  ctx.beginPath();
  if (suit === 0) {
    // Spade: a point on top of two lobes, with a stem.
    ctx.moveTo(x, y - h);
    ctx.bezierCurveTo(x + h * 0.35, y - h * 0.45, x + h, y - h * 0.15, x + h, y + h * 0.25);
    ctx.bezierCurveTo(x + h, y + h * 0.75, x + h * 0.35, y + h * 0.75, x, y + h * 0.3);
    ctx.bezierCurveTo(x - h * 0.35, y + h * 0.75, x - h, y + h * 0.75, x - h, y + h * 0.25);
    ctx.bezierCurveTo(x - h, y - h * 0.15, x - h * 0.35, y - h * 0.45, x, y - h);
    ctx.closePath();
    stem();
  } else if (suit === 1) {
    ctx.moveTo(x, y + h * 0.95);
    ctx.bezierCurveTo(x - h * 1.6, y - h * 0.15, x - h * 0.75, y - h * 1.35, x, y - h * 0.4);
    ctx.bezierCurveTo(x + h * 0.75, y - h * 1.35, x + h * 1.6, y - h * 0.15, x, y + h * 0.95);
    ctx.closePath();
  } else if (suit === 2) {
    ctx.moveTo(x, y - h);
    ctx.lineTo(x + h * 0.78, y);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x - h * 0.78, y);
    ctx.closePath();
  } else {
    circle(x, y - h * 0.5, h * 0.47);
    circle(x - h * 0.52, y + h * 0.18, h * 0.47);
    circle(x + h * 0.52, y + h * 0.18, h * 0.47);
    stem();
  }
  ctx.fill();
}

/** Paints a whole sea-glass tile into a square canvas of side `size` pixels. */
export function drawTile(canvas: HTMLCanvasElement, rank: number, suit: number, size: number): void {
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const style = RANK_STYLES[rank];
  if (!ctx || !style) return;
  const gap = Math.max(1, size * 0.035);
  const body = size - gap * 2;

  ctx.beginPath();
  ctx.roundRect(gap, gap, body, body, size * 0.18);
  ctx.fillStyle = style.fill;
  ctx.fill();
  // A soft sheen and rim, like tumbled glass.
  const sheen = ctx.createLinearGradient(0, gap, 0, size - gap);
  sheen.addColorStop(0, 'rgba(255,255,255,0.30)');
  sheen.addColorStop(0.3, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(1, 'rgba(0,20,30,0.22)');
  ctx.fillStyle = sheen;
  ctx.fill();
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();

  ctx.fillStyle = style.ink;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  const label = RANK_NAMES[rank] ?? '';
  ctx.font = `800 ${Math.round(size * 0.52)}px system-ui, sans-serif`;
  ctx.fillText(label, size * 0.4, size * 0.56, size * 0.58);
  suitPath(ctx, suit, size * 0.69, size * 0.69, size * 0.38);
}
