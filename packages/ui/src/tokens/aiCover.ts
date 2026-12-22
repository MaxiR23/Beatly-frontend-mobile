// INFO: the AI playlist cover's tokens, copied from docs/design/ai/covers/Covers.dc.html: the title's and the bars logo's shares of the cover side, each of the eight families' ink, background and shapes (positions and sizes are shares of the cover side, 0..1; colors are the design's), and every entrance (delays and durations in ms; easings as cubic-bezier control points). `total` is the end of each family's latest window (ms). Each family's wash is the one color of its own that stands for it behind the playlist screen. The hue shift is applied in code to the wash, the background and the shape colors only, never to the ink (the title and the logo).
import { border } from "./border.ts";
import { motion } from "./motion.ts";
import { radius } from "./radius.ts";

export type AiCoverFamily =
  "energia" | "calma" | "fiesta" | "nostalgia" | "noche" | "melancolia" | "calle" | "verano";

export interface AiCoverStop {
  readonly color: string;
  readonly offset: number;
}

type Bezier = readonly [number, number, number, number];

// CSS ease-out and ease-in-out, which the mockup uses.
const easeOut: Bezier = [0, 0, 0.58, 1];
const easeInOut: Bezier = [0.42, 0, 0.58, 1];
const enter = motion.easing.enter;

// The opacity keyframes of a neon tube flickering on.
const flicker = [
  { at: 0, opacity: 0 },
  { at: 0.08, opacity: 1 },
  { at: 0.12, opacity: 0.15 },
  { at: 0.2, opacity: 1 },
  { at: 0.26, opacity: 0.3 },
  { at: 0.34, opacity: 1 },
  { at: 1, opacity: 1 },
] as const;

const ink = "#ffffff";

const bar = (left: number, top: number, height: number) => ({ left, top, height });

export const aiCover = {
  text: {
    // Share of the cover side: the title's font size and the inset of the title and the logo from the left, right and bottom.
    titleShare: 0.08,
    insetShare: 0.07,
    lineHeight: 1.15,
    // Em: a share of the title's font size.
    letterSpacing: -0.01,
    weight: "700",
    titleLines: 2,
  },
  // The Beatly bars logo top left (layout.logoBars' geometry): its box as shares of the cover side, its top inset, and its opacity over the ink.
  logo: { widthShare: 0.07, heightShare: 0.106, topShare: 0.06, opacity: 0.9 },
  // The text enters after the shapes begin: the title rises (share of its height) and fades, the logo fades.
  titleEnter: { delay: 550, duration: 600, from: 0.3, easing: enter },
  markEnter: { delay: 700, duration: 600 },
  // The CSS background pan, drawn as the gradient fading in.
  backgroundEnter: { duration: 1600, easing: enter },
  // The whole cover's fade under reduce motion.
  reducedFade: 300,
  families: {
    energia: {
      ink,
      wash: "#DC2626",
      angle: 135,
      stops: [
        { color: "#F97316", offset: 0 },
        { color: "#DC2626", offset: 0.55 },
        { color: "#7F1D1D", offset: 1 },
      ],
      total: 1600,
      line: {
        // Drawn in a 100 by 100 box, stretched to the cover.
        path: "M0 46 L28 46 L34 34 L41 62 L49 18 L56 52 L61 46 L100 46",
        // The dash length in the box's units (the design normalizes the line to a pathLength of 200; react-native-svg has no pathLength, and the line is about 197 long).
        pathLength: 200,
        underColor: "rgba(255,255,255,0.28)",
        underWidth: 7,
        color: "#ffffff",
        width: 3,
        delay: 100,
        duration: 1200,
        easing: easeOut,
      },
      dot: {
        color: "#ffffff",
        left: 0.46,
        top: 0.15,
        size: 0.06,
        delay: 700,
        duration: 900,
        // Hidden up to this share of the entrance, at the peak scale at peakAt, at rest at the end.
        hiddenUntil: 0.3,
        peakAt: 0.55,
        peakScale: 1.6,
        easing: easeOut,
      },
    },
    calma: {
      ink,
      wash: "#0F766E",
      angle: 160,
      stops: [
        { color: "#1E3A8A", offset: 0 },
        { color: "#0F766E", offset: 1 },
      ],
      total: 4000,
      // Each orb fades to transparent at this offset of its radial gradient.
      fadeAt: 0.68,
      grow: { duration: 1000, easing: enter },
      drift: { duration: 2600, easing: easeInOut },
      orbs: [
        {
          color: "rgba(94,234,212,0.6)",
          left: -0.25,
          top: -0.2,
          size: 1,
          growDelay: 50,
          driftDelay: 1200,
          driftX: 0.08,
          driftY: 0.06,
          driftScale: 1.06,
        },
        {
          color: "rgba(147,197,253,0.55)",
          left: 0.3,
          top: 0.05,
          size: 0.95,
          growDelay: 200,
          driftDelay: 1300,
          driftX: -0.07,
          driftY: 0.05,
          driftScale: 0.95,
        },
        {
          color: "rgba(196,181,253,0.5)",
          left: -0.05,
          top: 0.4,
          size: 0.9,
          growDelay: 350,
          driftDelay: 1400,
          driftX: 0.06,
          driftY: -0.07,
          driftScale: 1.05,
        },
      ],
    },
    fiesta: {
      ink,
      wash: "#7C3AED",
      angle: 135,
      stops: [
        { color: "#C026D3", offset: 0 },
        { color: "#7C3AED", offset: 0.55 },
        { color: "#4338CA", offset: 1 },
      ],
      total: 1600,
      ringWidth: border.widthFocused,
      grow: { duration: 1000, easing: enter },
      rings: [
        { color: "rgba(255,255,255,0.6)", left: 0.6, top: 0.13, size: 0.3, delay: 50 },
        { color: "rgba(255,255,255,0.4)", left: 0.45, top: -0.02, size: 0.6, delay: 150 },
        { color: "rgba(255,255,255,0.28)", left: 0.275, top: -0.195, size: 0.95, delay: 250 },
        { color: "rgba(255,255,255,0.18)", left: 0.075, top: -0.395, size: 1.35, delay: 350 },
      ],
    },
    nostalgia: {
      ink,
      wash: "#BE185D",
      angle: 180,
      stops: [
        { color: "#9A3412", offset: 0 },
        { color: "#BE185D", offset: 1 },
      ],
      total: 1600,
      sun: {
        left: 0.2,
        top: 0.22,
        size: 0.6,
        from: "#FDE68A",
        to: "#FB923C",
        // Share of its own height it rises from.
        rise: 0.7,
        duration: 1100,
        easing: enter,
      },
      stripes: [
        { color: "rgba(124,45,18,0.55)", top: 0.56, height: 0.05, delay: 350 },
        { color: "rgba(124,45,18,0.6)", top: 0.66, height: 0.06, delay: 450 },
        { color: "rgba(124,45,18,0.7)", top: 0.77, height: 0.23, delay: 550 },
      ],
      stripeEnter: { duration: 800, easing: enter },
    },
    noche: {
      ink,
      wash: "#FB7185",
      angle: 170,
      stops: [
        { color: "#1A0A10", offset: 0 },
        { color: "#050505", offset: 0.6 },
        { color: "#0B0612", offset: 1 },
      ],
      total: 1850,
      haze: {
        color: "rgba(139,92,246,0.45)",
        fadeAt: 0.65,
        // bottom -0.3 and height 0.8 put the top at 0.5.
        left: -0.2,
        top: 0.5,
        width: 1.4,
        height: 0.8,
        // The radial gradient's ellipse, in the haze's own box (farthest corner, centered at the bottom).
        cx: 0.5,
        cy: 1,
        rx: 0.7071,
        ry: 1.4142,
        delay: 200,
        duration: 1600,
        easing: easeOut,
      },
      flicker,
      ring: {
        color: "#FB7185",
        left: 0.38,
        top: 0.12,
        size: 0.48,
        width: 3,
        delay: 350,
        duration: 1300,
        // The glow, as wider rings behind (no colored shadow exists in RN on Android): spread in points beyond the ring.
        glow: [
          { color: "#F43F5E", spread: 4, opacity: 0.5 },
          { color: "rgba(244,63,94,0.6)", spread: 10, opacity: 0.4 },
        ],
      },
      line: {
        color: "#FB7185",
        left: 0.12,
        top: 0.4,
        width: 0.34,
        height: border.widthFocused,
        delay: 750,
        duration: 1100,
        glow: [
          { color: "#F43F5E", spread: 3, opacity: 0.5 },
          { color: "rgba(244,63,94,0.6)", spread: 8, opacity: 0.4 },
        ],
      },
    },
    melancolia: {
      ink,
      wash: "#475569",
      angle: 180,
      stops: [
        { color: "#7C8BA1", offset: 0 },
        { color: "#475569", offset: 0.55 },
        { color: "#1F2937", offset: 1 },
      ],
      total: 2300,
      light: {
        color: "rgba(253,230,138,0.45)",
        fadeAt: 0.65,
        left: 0.35,
        top: -0.1,
        size: 0.8,
        delay: 300,
        duration: 1800,
        easing: easeOut,
      },
      cloudFadeAt: 0.7,
      cloudEasing: enter,
      clouds: [
        {
          color: "rgba(255,255,255,0.7)",
          left: -0.15,
          top: 0.08,
          width: 0.85,
          height: 0.38,
          // Share of its own width it enters from.
          from: -0.45,
          delay: 0,
          duration: 1800,
        },
        {
          color: "rgba(255,255,255,0.6)",
          left: 0.35,
          top: 0.22,
          width: 0.8,
          height: 0.34,
          from: 0.45,
          delay: 150,
          duration: 1900,
        },
        {
          color: "rgba(255,255,255,0.45)",
          left: -0.05,
          top: 0.36,
          width: 0.7,
          height: 0.28,
          from: -0.45,
          delay: 300,
          duration: 2000,
        },
      ],
    },
    calle: {
      ink,
      wash: "#F59E0B",
      angle: 160,
      stops: [
        { color: "#1C1917", offset: 0 },
        { color: "#0A0A0A", offset: 1 },
      ],
      total: 1600,
      barWidth: 0.07,
      barRadius: radius.xs,
      barFrom: "#FDE047",
      barTo: "#F59E0B",
      bars: [
        bar(0.27, 0.34, 0.16),
        bar(0.37, 0.26, 0.32),
        bar(0.47, 0.18, 0.48),
        bar(0.57, 0.29, 0.26),
        bar(0.67, 0.21, 0.42),
        bar(0.77, 0.32, 0.2),
        bar(0.87, 0.25, 0.34),
      ],
      // scaleY keyframes (share of the entrance, scale), center origin.
      scaleKeyframes: [
        { at: 0, scale: 0 },
        { at: 0.45, scale: 1.25 },
        { at: 0.7, scale: 0.85 },
        { at: 1, scale: 1 },
      ],
      duration: 900,
      firstDelay: 50,
      stagger: 70,
      easing: [0.3, 1.4, 0.5, 1] as Bezier,
    },
    verano: {
      // The dark text.
      ink: "#1a1a1a",
      wash: "#FB923C",
      angle: 135,
      stops: [
        { color: "#FDE047", offset: 0 },
        { color: "#FB923C", offset: 0.6 },
        { color: "#F472B6", offset: 1 },
      ],
      total: 1600,
      ray: {
        color: "rgba(255,255,255,0.35)",
        // The rays' common origin, their length (of the cover side) and their thickness.
        left: 0.82,
        top: -0.1,
        length: 1.4,
        thickness: 0.07,
        duration: 900,
        easing: easeOut,
      },
      rays: [
        { degrees: 110, delay: 50 },
        { degrees: 128, delay: 120 },
        { degrees: 146, delay: 190 },
        { degrees: 164, delay: 260 },
        { degrees: 182, delay: 330 },
      ],
    },
  },
} as const;
