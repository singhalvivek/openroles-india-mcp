/**
 * Type, chosen per job:
 * - Anek Latin (Ek Type, Mumbai): the interface. A sturdy humanist sans with a width axis, so labels
 *   and the wordmark can be condensed without a second family.
 * - Martian Mono, condensed: the departure board. Every character the same width, like flaps.
 * - Newsreader (made for reading news on screen) and UnifrakturMaguntia: the gazette's columns and
 *   its nameplate, which follows Indian broadsheets' blackletter mastheads.
 * The lens faces are loaded only on the home page (lens-fonts.ts), so other pages fetch one family.
 */
import { Anek_Latin } from "next/font/google";

export const uiFont = Anek_Latin({
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  variable: "--font-ui",
  display: "swap",
  fallback: ["Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
});
