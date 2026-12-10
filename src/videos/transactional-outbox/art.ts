import { easing } from "../../animation/easing";
import { PALETTE } from "../../config/palette";
import inter from "../../../assets/fonts/Inter.ttf?url";

export const WIDTH = 540;
export const HEIGHT = 960;

export const tone = {
  cyan: PALETTE.cyan,
  green: PALETTE.healthy,
  amber: "#ffbf46",
  red: "#ff5779",
  neutral: "#b2c5dc",
  muted: "#728aa5",
};

const paths = {
  burger:
    "M4 10a8 6 0 0 1 16 0H4Zm-1 4h18m-17 3h16a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3ZM10 6.8h.01m4 0h.01",
  register: "M5 14h14l2 4v2H3v-2l2-4Zm2 0V8h10l1 6m-5-6V4h6v3h-6M9 17h6",
  rail: "M3 6h18M5 6v13m14-13v13M5 16h14m-5-7v4m-4-4v4",
  ticket: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3",
  database:
    "M3.5 5.5a8.5 3.2 0 1 0 17 0 8.5 3.2 0 1 0-17 0Zm0 0v13a8.5 3.2 0 0 0 17 0v-13m-17 6.5a8.5 3.2 0 0 0 17 0",
  order: "M4 4h16v16H4zM8 9h8m-8 6h4",
  crash: "m13 2-8 12h6l-1 8 9-12h-6l1-8Z",
  relay: "M4 8h15l-4-4m5 12H5l4 4M4 8l4 4m12 4-4-4",
  kafka:
    "M5.5 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm8-7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm0 14a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0ZM10 10l4-3m-4 7 4 3",
  check: "m5 12 4 4L19 6",
  cross: "m7 7 10 10m0-10L7 17",
  lock: "M5 11h14v10H5zm3 0V7a4 4 0 1 1 8 0v4m-4 4v2",
  retry:
    "M20 7v5h-5M4 17v-5h5M5 9a7.5 7.5 0 0 1 13-3l2 6m-16 0 2 6a7.5 7.5 0 0 0 13-3",
  leave: "M11 4H4v16h7m-2-8h12m-4-4 4 4-4 4",
} as const;

type Glyph = keyof typeof paths;
const glyphs = Object.fromEntries(
  Object.entries(paths).map(([name, path]) => [name, new Path2D(path)]),
) as Record<Glyph, Path2D>;

let font: Promise<unknown> | undefined;
export function loadOutboxFont() {
  font ??= new FontFace("Outbox Inter", "url(" + inter + ")", {
    weight: "100 900",
  })
    .load()
    .then((face) => document.fonts.add(face));
  return font;
}

export function reveal(time: number, start: number, duration = 0.48) {
  return easing.cubicOut((time - start) / duration);
}

export class OutboxArt {
  constructor(readonly ctx: CanvasRenderingContext2D) {}

  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: string | CanvasGradient,
    edge?: string,
  ) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
  }

  line(
    x: number,
    y: number,
    endX: number,
    endY: number,
    color: string,
    dashed = false,
  ) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setLineDash(dashed ? [4, 5] : []);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.restore();
  }

  text(
    text: string,
    x: number,
    y: number,
    size: number,
    color = PALETTE.textPrimary as string,
    align: CanvasTextAlign = "left",
    width = 300,
  ) {
    const ctx = this.ctx;
    ctx.font =
      (size > 43 ? "720 " : "630 ") + size + 'px "Outbox Inter", sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, width);
  }

  icon(glyph: Glyph, x: number, y: number, size: number, color: string) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(glyphs[glyph]);
    ctx.restore();
  }

  panel(x: number, y: number, w: number, h: number, color = tone.muted) {
    const gradient = this.ctx.createLinearGradient(x, y, x + w, y + h);
    gradient.addColorStop(0, "#1b2838");
    gradient.addColorStop(1, "#101823");
    this.rect(x, y, w, h, 13, gradient, color + "65");
  }

  fade(amount: number, draw: () => void, distance = 13) {
    if (amount <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha *= amount;
    ctx.translate(0, (1 - amount) * distance);
    draw();
    ctx.restore();
  }

  heading(first: string, second: string, firstIn: number, secondIn = firstIn) {
    this.fade(firstIn, () =>
      this.text(first, 270, 169, 51, PALETTE.textPrimary, "center", 308),
    );
    this.fade(secondIn, () => {
      this.ctx.shadowColor = tone.cyan + "72";
      this.ctx.shadowBlur = 28;
      this.text(second, 270, 226, 51, tone.cyan, "center", 308);
    });
  }

  card(
    y: number,
    glyph: Glyph,
    label: string,
    color = tone.neutral,
    badge?: string,
    effect = 0,
  ) {
    this.panel(84, y, 372, 78, effect > 0 ? color : tone.muted);
    if (effect > 0)
      this.rect(
        84,
        y,
        372,
        78,
        13,
        color +
          Math.round(effect * 60)
            .toString(16)
            .padStart(2, "0"),
        color + "c4",
      );
    this.rect(103, y + 17, 44, 44, 10, color + "16", color + "63");
    this.icon(glyph, 125, y + 39, 25, color);
    this.text(
      label,
      163,
      y + 40,
      28,
      PALETTE.textPrimary,
      "left",
      badge ? 168 : 260,
    );
    if (badge) this.text(badge, 424, y + 40, 22, color, "right", 89);
  }

  ticket(x: number, y: number, color: string, label: string, detail?: string) {
    this.rect(x, y, 156, 108, 10, "#141f2e", color + "8e");
    if (detail)
      this.text(detail, x + 14, y + 24, 22, PALETTE.textPrimary, "left", 127);
    this.text(label, x + 14, y + (detail ? 65 : 38), 32, color, "left", 128);
    this.line(x + 13, y + 91, x + 143, y + 91, color + "99", true);
  }

  ticketPacket(x: number, y: number, color: string) {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = color + "89";
    ctx.shadowBlur = 20;
    this.rect(x - 18, y - 22, 36, 44, 6, "#162736", color);
    ctx.shadowBlur = 0;
    this.icon("ticket", x, y, 23, color);
    ctx.restore();
  }

  arrow(x: number, top: number, bottom: number, color: string, dashed = false) {
    this.line(x, top, x, bottom, color, dashed);
    this.line(x, bottom, x - 5, bottom - 6, color);
    this.line(x, bottom, x + 5, bottom - 6, color);
  }

  crash(y: number, showText: boolean) {
    const radius = showText ? 102 : 27;
    this.line(104, y, 270 - radius, y, tone.red + "89");
    this.line(270 + radius, y, 436, y, tone.red + "89");
    this.icon("crash", showText ? 195 : 270, y, 24, tone.red);
    if (showText) this.text("Crash", 229, y + 1, 25, tone.red);
  }

  kitchen(y: number, burger = false) {
    this.panel(84, y, 372, 123);
    this.rect(103, y + 15, 44, 44, 10, "#26364b", "#5b768c");
    this.icon("rail", 125, y + 37, 25, tone.neutral);
    this.text("Kitchen", 163, y + 38, 28);
    this.rect(105, y + 70, burger ? 266 : 330, 36, 6, "#0e1721", "#3e5872");
    this.line(118, y + 79, burger ? 356 : 420, y + 79, "#7290aa");
    for (let index = 0; index < 3; index++) {
      const x = 148 + index * (burger ? 83 : 101);
      this.rect(x, y + 81, 20, 18, 4, "#101a25", "#536e89");
    }
    if (burger) this.icon("burger", 409, y + 87, 32, tone.muted);
  }
}

export function paintBackground(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = PALETTE.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const center = ctx.createRadialGradient(275, 485, 15, 275, 485, 454);
  center.addColorStop(0, "#152638");
  center.addColorStop(0.58, "#0d1520");
  center.addColorStop(1, PALETTE.background);
  ctx.fillStyle = center;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const grid = ctx.createRadialGradient(275, 468, 24, 275, 468, 345);
  grid.addColorStop(0, "#4b729941");
  grid.addColorStop(0.64, "#4b72991c");
  grid.addColorStop(1, "#4b729900");
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 4; x < WIDTH; x += 38) {
    ctx.moveTo(x + 0.5, 92);
    ctx.lineTo(x + 0.5, 864);
  }
  for (let y = 92; y < 864; y += 38) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(WIDTH, y + 0.5);
  }
  ctx.stroke();
}
