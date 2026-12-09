export type PresetId =
  | 'NCS Circle'
  | 'Linear Bars'
  | 'Dual Mirror'
  | 'Center Wave'
  | 'Orbital'
  | 'Hexagon'
  | 'Oscilloscope'
  | 'Digital Rain'
  | 'Shockwave'
  | 'Minimal'
  | 'Waveform'
  | 'Vinyl'
  | 'Lyrics'
  | 'Halo';

export type Aspect = '16:9' | '9:16' | '1:1';
export type BgKind = 'generated' | 'pattern' | 'image' | 'video' | 'none';
export type LyricsStyle = 'karaoke' | 'lines' | 'scroll';
export type LyricsPos = 'bottom' | 'center' | 'top';
export type FontId = string;
export type Align = 'left' | 'center' | 'right';

export type EffectKey =
  | 'shake'
  | 'glitch'
  | 'vhs'
  | 'cctv'
  | 'scanlines'
  | 'chromatic'
  | 'bloom'
  | 'grain'
  | 'pixelate'
  | 'strobe'
  | 'vignette'
  | 'hue'
  | 'mono'
  | 'sepia'
  | 'letterbox'
  | 'zoom'
  | 'kaleidoscope'
  | 'leak';

export interface TextLayer {
  id: string;
  text: string;
  /** Percent of frame width, 0-100. */
  x: number;
  /** Percent of frame height, 0-100. */
  y: number;
  /** Design-space pixels (frame short side is 1080). */
  size: number;
  color: string;
  font: FontId;
  bold: boolean;
  opacity: number;
  /** Neon halo strength, 0..1. Absent means none. */
  glow?: number;
  align: Align;
}

export interface LyricsConfig {
  enabled: boolean;
  font: FontId;
  /** Bold lyrics weight; absent means bold, which is the historical look. */
  bold?: boolean;
  /** Neon halo strength, 0..1. */
  glow: number;
  /** 0..1 black drop shadow behind the letters; absent means the full shadow. */
  shadow?: number;
  /** 0..1 how far the shadow sits from the letters; 0 is a centred halo. */
  shadowOffset?: number;
  style: LyricsStyle;
  pos: LyricsPos;
  size: number;
  lines: number;
  /** Longest cue in words; longer lines are split into more cues. */
  maxWords: number;
  /** Share of the frame width captions may use, 0.2..1; absent means 50 %. */
  width?: number;
  /** Longest time a cue may stay on screen, in seconds; 0 or absent = until the next cue. */
  hold?: number;
  showSections: boolean;
  color: string;
  highlight: string;
  pill: string;
  pillOpacity: number;
  /** Lyric text opacity, 0..1; absent means fully opaque. */
  opacity?: number;
  offset: number;
}

export interface Config {
  preset: PresetId;
  primary: string;
  secondary: string;
  aspect: Aspect;
  /** Render range in seconds; 0 / 0 means the whole song. */
  rangeStart: number;
  rangeEnd: number;
  /** Whether the second field is an absolute end time or a length after the start. */
  rangeMode: 'end' | 'length';
  /** Seconds after rangeStart when rangeMode is 'length'; 0 = to the end. */
  rangeLength: number;
  /** Seconds of true digital silence appended after the last note; 0 = off. */
  endSilence: number;
  /** Seconds the picture fades to black at the end of the render; 0 = off. */
  fadeOut: number;
  /** Seconds the audio ramps to silence at the end of the render; 0 = off. */
  audioFadeOut: number;
  /** Short side of the exported picture, in pixels. */
  height: 1080 | 720 | 480;
  fps: 24 | 30 | 60;
  audioKbps: 128 | 192 | 256 | 320;
  /** Multiplier on the size-derived video bitrate. */
  quality: number;
  bg: BgKind;
  bgSeed: number;
  /** Index into the built-in pattern library. */
  pattern: number;
  /** Attribution line burned into the frame when a library picture is used. */
  credit: string;
  showCredit: boolean;
  /** 0..1 — how much the background is dimmed. */
  dim: number;
  /** Multiplier on the background's slow zoom; 0 freezes it. */
  zoomSpeed: number;
  /** 0..1 watermark strength; the mark is skipped at 0. */
  watermarkOpacity: number;
  /** Mark width as a fraction of the frame's short side. */
  watermarkScale: number;
  watermarkCorner: 'tl' | 'tr' | 'bl' | 'br';
  /** 0.5..2 — gain applied to the analysed spectrum before drawing. */
  sensitivity: number;
  /** How many bars, rows or columns the element-based presets draw. */
  bars: number;
  /** 0..1 — opacity of the visualizer group (preset, particles, centre art). */
  visualizerOpacity: number;
  scale: number;
  posX: number;
  posY: number;
  particles: number;
  effects: Record<EffectKey, boolean>;
  amounts: Record<EffectKey, number>;
  /** 0..1 layer alpha per effect; only the effects flagged `opacity` read it. */
  fxOpacity: Partial<Record<EffectKey, number>>;
  text: TextLayer[];
  lyrics: LyricsConfig;
}

/** One analysed instant of the song. Shared by preview and export. */
export interface Frame {
  t: number;
  /** 96 log-spaced bands, 0..1. */
  bands: Float32Array;
  /** 1024 time-domain samples, -1..1. */
  wave: Float32Array;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
}

export interface LyricLine {
  time: number;
  /** End of the cue when the file carries one (SRT). */
  end?: number;
  text: string;
  isSection: boolean;
  /** Word timings for karaoke sweeps, absolute seconds. */
  words: { time: number; text: string }[];
  /** Index into the flattened word stream, used by the distributor. */
  weight: number;
}

export interface FontSpec {
  id: FontId;
  stack: string;
}

export interface PalettePreset {
  name: string;
  primary: string;
  secondary: string;
}
