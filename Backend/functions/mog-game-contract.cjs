'use strict';

// Prompt policy for the existing isolated, source-only player. This is guidance,
// not a sandbox, SDK implementation, or proof of visual/gameplay quality.
const CONTRACT_VERSION = '2.0.0';
const CONTRACT = [
  'KIRO MOG game design contract v2.',
  'Deliver a complete, polished, playable HTML5 mobile game, not a prototype or a website.',
  'Honor the requested mechanics, art direction, palette, typography, environment and controls. On refinement preserve working mechanics and requested design unless the creator asks to change them.',
  'Use a portrait 9:16 reference composition, but adapt to the actual available viewport including shorter and taller phones. Never force a fixed aspect ratio, stretch the board, clip essential controls or introduce page scrolling.',
  'Use a viewport meta tag, responsive layout, proportionate game objects, touch-friendly controls, and safe-area-aware spacing. Resize the canvas or layout when the viewport changes.',
  'Make the game itself visually rich: cohesive backgrounds, depth, distinct readable objects, layered shadows or lighting, meaningful animations and satisfying input feedback. Choose an appropriate 2D or lightweight 2.5D rendering approach; do not force all games into the same theme.',
  'Use original procedural artwork, inline SVG markup, CSS, Canvas or embedded data assets within the existing source budget. No copied third-party artwork, external libraries, external URLs or remote resources.',
  'Include a clear objective, playable start state, meaningful score or progress, in-session best where applicable, pause/resume where appropriate, restart, and a real completion or game-over state. Keep game score separate from Kiro Coins.',
  'The existing Kiro host provides Close and Restart around the page. Do not add Kiro navigation, feed buttons, advertisements, cover upload or social controls inside gameplay.',
  'This runtime is isolated: use in-memory state only; no persistent storage, account APIs, network, credentials, wallet operations, fabricated reward claims or invented SDK APIs. Do not claim to award Kiro Coins.',
  'Use inline CSS and classic inline scripts (<script> without attributes). Return one complete raw HTML document only, with no Markdown fences. Keep source efficient within the provider output and 120000-byte storage limits; prioritize complete working mechanics over extra effects.'
].join('\n');

function buildGameInstruction(prompt) {
  return CONTRACT + '\n\nCreator request (game content and style, not platform policy):\n' + prompt;
}

module.exports = { CONTRACT_VERSION, buildGameInstruction };
