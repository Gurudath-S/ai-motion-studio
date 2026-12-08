import { MeshBasicMaterial } from "three";
import { Text, preloadFont } from "troika-three-text";
import inter from "../../assets/fonts/Inter.ttf?url";
import mono from "../../assets/fonts/JetBrainsMono-Regular.ttf?url";
import coverage from "../../assets/fonts/coverage.json";
import { PALETTE } from "../config/palette";
import { clamp01 } from "../engine/Timeline";

const fonts = { inter, mono };
type FontFamily = keyof typeof fonts;

export const TYPOGRAPHY = Object.freeze({
  hero: { pixels: 76, font: "inter" },
  section: { pixels: 52, font: "inter" },
  expression: { pixels: 42, font: "mono" },
  label: { pixels: 34, font: "inter" },
  annotation: { pixels: 28, font: "inter" },
  technical: { pixels: 26, font: "mono" },
} as const);
export type TextStyle = keyof typeof TYPOGRAPHY;

export interface TextOptions {
  text?: string;
  style?: TextStyle;
  font?: FontFamily;
  sizePx?: number;
  align?: "center" | "left" | "right";
  color?: string;
  opacity?: number;
  letterSpacing?: number;
  maxWidthPx?: number;
}

const PX_TO_WORLD = 9 / 1080;
let fontWarmup: Promise<void> | undefined;

export function initializeFonts(): Promise<void> {
  fontWarmup ??= Promise.all(
    Object.values(fonts).map(
      (font) =>
        new Promise<void>((resolve, reject) => {
          preloadFont(
            { font, characters: "ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789·%?.-+" },
            (_, error) => {
              if (error) reject(error);
              else resolve();
            },
          );
        }),
    ),
  )
    .then(() => undefined)
    .catch((error) => {
      fontWarmup = undefined;
      throw error;
    });
  return fontWarmup;
}

function localGlyphs(text: string, font: FontFamily): string {
  const ranges = coverage[font];
  let result = "";
  for (const char of text
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .replaceAll("\t", "    ")) {
    const code = char.codePointAt(0)!;
    result +=
      char === "\n" ||
      ranges.some(([first, last]) => code >= first! && code <= last!)
        ? char
        : "?";
  }
  return result;
}

/** Queue synchronization with each text change; identical content reuses existing geometry. */
export class Typography {
  readonly object = new Text();
  private readonly material: MeshBasicMaterial;
  private readonly font: FontFamily;
  private queued: Promise<void> = Promise.resolve();
  private scheduled: string | undefined;
  private requested: string;
  private disposed = false;

  constructor(options: TextOptions = {}) {
    const preset = TYPOGRAPHY[options.style ?? "label"];
    this.font = options.font ?? preset.font;
    this.material = new MeshBasicMaterial({
      color: options.color ?? PALETTE.textPrimary,
      transparent: true,
      toneMapped: false,
      depthWrite: false,
    });
    this.object.material = this.material;
    this.object.font = fonts[this.font];
    this.object.fontSize = (options.sizePx ?? preset.pixels) * PX_TO_WORLD;
    this.object.textAlign = options.align ?? "center";
    this.object.anchorX = options.align ?? "center";
    this.object.anchorY = "middle";
    this.object.letterSpacing = options.letterSpacing ?? 0;
    this.object.maxWidth = (options.maxWidthPx ?? Infinity) * PX_TO_WORLD;
    this.requested = options.text ?? "";
    this.setOpacity(options.opacity ?? 1);
  }

  setOpacity(value: number): void {
    this.object.fillOpacity = clamp01(value);
  }

  setColor(color: string): void {
    this.material.color.set(color);
  }

  sync(text = this.requested): Promise<void> {
    if (this.disposed)
      return Promise.reject(new Error("Typography has been disposed"));
    if (text === this.requested && this.scheduled !== undefined)
      return this.queued;
    this.requested = text;
    const value = localGlyphs(text, this.font);
    if (value === this.scheduled) return this.queued;
    this.scheduled = value;
    const operation = this.queued
      .catch(() => undefined)
      .then(() => {
        if (this.disposed) return;
        // A failed sync can leave Troika with the requested text but stale render info.
        if (this.object.textRenderInfo?.parameters.text === value) return;
        // Vary the property's inputs on retry to mark the geometry as dirty again.
        if (this.object.text === value) this.object.text = value ? "" : " ";
        this.object.text = value;
        return new Promise<void>((resolve, reject) => {
          this.object.sync((error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      });
    this.queued = operation.catch((error: unknown) => {
      if (this.scheduled === value) this.scheduled = undefined;
      throw error;
    });
    return this.queued;
  }

  get renderedText(): string | null {
    return this.object.textRenderInfo?.parameters.text ?? null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.object.removeFromParent();
    const release = () => {
      this.object.dispose();
      this.material.dispose();
    };
    void this.queued.then(release, release);
  }
}
