/* Kiro launch catalogue v2. Fifteen distinct bundled engines.
 * Legacy titles remain in catalog.js and keep their stable IDs/history.
 * rewardVerification describes the required backend check; no result is proof. */
globalThis.ARC_GAMES_V2 = [
  {
    id: 'sudoku', title: 'Sudoku', genre: 'Puzzle', icon: '▦', color: '#3f4f9e',
    description: 'Restore a 9×9 grid with notes, hints and four difficulties.',
    instructions: 'Tap a cell, then a number. Row, column and box must each contain 1–9 once. Notes mark candidates. Hints fill the correct value. Three mistakes end expert runs early.',
    engine: 'v2', rewardVerification: 'server-puzzle', daily: true,
    difficulties: ['easy', 'medium', 'hard', 'expert']
  },
  {
    id: 'tic-tac-toe', title: 'Tic Tac Toe', genre: 'Strategy', icon: '⨯', color: '#8a4f6d',
    description: 'Play a friend locally or beat an unbeatable hard-mode computer.',
    instructions: 'Take turns placing X and O. Connect three in a row, column or diagonal. Hard mode uses minimax and cannot be beaten — hold the draw.',
    engine: 'v2', rewardVerification: 'replay'
  },
  {
    id: 'chess', title: 'Chess', genre: 'Strategy', icon: '♞', color: '#4a5a4a',
    description: 'Full legal chess with castling, en passant, promotion and an AI opponent.',
    instructions: 'Tap a piece, then a highlighted square. Castling, en passant and promotion are supported. The bundled AI is a lightweight original engine, not Stockfish.',
    engine: 'v2', rewardVerification: 'replay', difficulties: ['easy', 'medium', 'hard']
  },
  {
    id: 'hidden-objects', title: 'Hidden Objects', genre: 'Hidden', icon: '⌕', color: '#5b6d3f',
    description: 'Find hand-drawn objects in three detailed illustrated scenes.',
    instructions: 'Study the scene and tap each listed object. Wrong taps cost time. Use Hint for one reveal and Zoom to inspect the illustration.',
    engine: 'v2', rewardVerification: 'server-scene', difficulties: ['easy', 'normal', 'hard']
  },
  {
    id: 'multiplication-master', title: 'Multiplication Master', genre: 'Numbers', icon: '×', color: '#7a5a2f',
    description: 'Timed multiplication drills with combos, streaks and personal bests.',
    instructions: 'Answer as many questions as you can. Correct answers build a combo and raise your multiplier. Practice mode removes the clock and runs ten questions.',
    engine: 'v2', rewardVerification: 'server-questions', difficulties: ['easy', 'medium', 'hard', 'expert', 'practice']
  },
  {
    id: 'tower-stack', title: 'Tower Stack', genre: 'Arcade', icon: '▤', color: '#8b4a3c',
    description: 'Time each block to build a neon tower as high as you can.',
    instructions: 'A block slides across the top of the tower. Tap or press Space to drop it. Overlap keeps width; perfect drops keep full width and score bonuses.',
    engine: 'v2', rewardVerification: 'none'
  },
  {
    id: '2048', title: '2048', genre: 'Puzzle', icon: '⧉', color: '#8c6b2f',
    description: 'Merge numbered tiles to reach 2048 and keep going.',
    instructions: 'Swipe or use arrow keys. Equal tiles merge once per move. A new tile appears after each valid move. Keep going after 2048 for a higher score.',
    engine: 'v2', rewardVerification: 'seeded-replay'
  },
  {
    id: 'block-puzzle', title: 'Block Puzzle', genre: 'Puzzle', icon: '▥', color: '#3f6b8b',
    description: 'Drag polyomino blocks into an 8×8 grid and clear full lines.',
    instructions: 'Drag a piece from the tray onto empty cells, or tap the piece then a cell. Complete a row or column to clear it. The run ends when no piece fits.',
    engine: 'v2', rewardVerification: 'seeded-replay'
  },
  {
    id: 'water-sort', title: 'Water Sort', genre: 'Puzzle', icon: '◍', color: '#2f6f78',
    description: 'Pour coloured liquids until every tube holds a single colour.',
    instructions: 'Tap a tube to lift its top colour, then tap another tube to pour. You may pour onto the same colour or into an empty tube. Undo is free.',
    engine: 'v2', rewardVerification: 'replay', difficulties: ['easy', 'medium', 'hard']
  },
  {
    id: 'word-connect', title: 'Word Connect', genre: 'Word', icon: '✦', color: '#6f4a86',
    description: 'Trace letters on a wheel to uncover every hidden word.',
    instructions: 'Tap or drag across the letter wheel to build a word, then submit. Find every listed word. Bonus words are accepted. Hints reveal one word.',
    engine: 'v2', rewardVerification: 'server-puzzle'
  },
  {
    id: 'match-three', title: 'Match Three', genre: 'Arcade', icon: '◆', color: '#7a3f63',
    description: 'Swap gems, build cascades and clear the move-limited objective.',
    instructions: 'Tap two adjacent gems to swap them, or swipe a gem. A swap must create a line of three. Cascades raise your combo. Reach the target before moves run out.',
    engine: 'v2', rewardVerification: 'seeded-replay'
  },
  {
    id: 'snake', title: 'Snake', genre: 'Arcade', icon: '◉', color: '#3f7a4f',
    description: 'Grow the neon snake without hitting a wall or your own tail.',
    instructions: 'Swipe, use arrow keys, or the on-screen pad. Eat fruit to grow. The snake speeds up as it gets longer. Pause any time.',
    engine: 'v2', rewardVerification: 'none'
  },
  {
    id: 'bubble-shooter', title: 'Bubble Shooter', genre: 'Arcade', icon: '◯', color: '#4a5f9a',
    description: 'Aim, bounce and burst bubble clusters before the ceiling drops.',
    instructions: 'Drag to aim and release to fire, or tap a target. Balls bounce off side walls. Match three or more to pop them; disconnected bubbles fall too.',
    engine: 'v2', rewardVerification: 'seeded-replay'
  },
  {
    id: 'connect-four', title: 'Connect Four', genre: 'Strategy', icon: '◍', color: '#8a5a2f',
    description: 'Drop discs and connect four against a friend or the computer.',
    instructions: 'Choose a column to drop your disc. Connect four horizontally, vertically or diagonally. Hard mode searches five plies ahead.',
    engine: 'v2', rewardVerification: 'replay', difficulties: ['easy', 'medium', 'hard']
  },
  {
    id: 'color-flow', title: 'Color Flow', genre: 'Puzzle', icon: '≈', color: '#3f7a86',
    description: 'Connect matching endpoints with non-overlapping paths that fill the board.',
    instructions: 'Drag from one endpoint to its matching colour. Paths may not cross other colours. Fill every cell and connect every pair to win. Undo and reset are free.',
    engine: 'v2', rewardVerification: 'replay'
  }
].map((game) => ({
  ...game,
  community: false,
  legacy: false,
  description: game.description,
  rules: { engine: 'v2', verification: game.rewardVerification }
}));

globalThis.ARC_CATALOG_META = {
  version: 2,
  updatedAt: '2026-12-09',
  note: 'Launch catalogue v2. Legacy ARC_GAMES is retained for historical IDs and progress.'
};
