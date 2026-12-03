/** The three lenses' faces (see fonts.ts); imported only where the lenses render. */
import { Martian_Mono, Newsreader, UnifrakturMaguntia } from "next/font/google";

export const boardFont = Martian_Mono({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-board",
  display: "swap",
  fallback: ["Consolas", "Menlo", "monospace"],
});

// The board is the default lens, so only its face is preloaded; the gazette's load when it opens.
export const serifFont = Newsreader({
  subsets: ["latin", "latin-ext"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
  preload: false,
  fallback: ["Georgia", "Times New Roman", "serif"],
});

export const mastheadFont = UnifrakturMaguntia({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-masthead",
  display: "swap",
  preload: false,
  fallback: ["Georgia", "serif"],
});

export const lensFontVariables = `${boardFont.variable} ${serifFont.variable} ${mastheadFont.variable}`;
