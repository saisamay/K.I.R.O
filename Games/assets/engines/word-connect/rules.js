/* Word Connect: curated letter wheels, target words and a bonus vocabulary. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiroWordConnectRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LEVELS = [
    { letters: 'STONE', words: ['one', 'note', 'tone', 'sent', 'nest', 'toes', 'ones', 'stone'] },
    { letters: 'PLANET', words: ['plan', 'lane', 'late', 'lean', 'neat', 'plant', 'plate', 'plane', 'petal', 'planet'] },
    { letters: 'GARDEN', words: ['age', 'dare', 'dear', 'gear', 'near', 'read', 'grand', 'grade', 'range', 'anger', 'garden'] },
    { letters: 'CASTLE', words: ['sea', 'tea', 'cast', 'lace', 'late', 'tale', 'least', 'slate', 'steal', 'scale', 'castle'] },
    { letters: 'ORANGE', words: ['age', 'gone', 'gear', 'near', 'earn', 'rage', 'organ', 'anger', 'range', 'orange'] },
    { letters: 'MONSTER', words: ['more', 'some', 'note', 'stone', 'notes', 'tones', 'stern', 'mentor', 'sermon', 'tensor', 'monster'] },
    { letters: 'PICTURE', words: ['pie', 'tie', 'cure', 'pure', 'rice', 'trip', 'true', 'price', 'erupt', 'curt', 'picture'] },
    { letters: 'DOLPHIN', words: ['dip', 'hip', 'hop', 'pin', 'pod', 'nod', 'hold', 'lion', 'plod', 'pond', 'dolphin'] },
    { letters: 'MAGICIAN', words: ['gain', 'main', 'magi', 'mini', 'magic', 'mania', 'manic', 'acing', 'magician'] },
    { letters: 'TREASURE', words: ['sure', 'user', 'rest', 'rust', 'east', 'seat', 'tear', 'rate', 'true', 'erase', 'truer', 'treasure'] }
  ];

  const DICTIONARY = new Set(('ace act age ago aid ail aim air ale all and ant ape apt arc are arm art ash ask ate awe bad bag ban bar bat bay bed bee beg bet bid big bin bit bog bow box boy bud bug bun bus but buy cab cad can cap car cat cog con cop cot cow cry cub cue cup cut dab dad dam day den dew did die dig dim din dip doe dog dot dry dub due dug duo ear eat eel egg ego elf elk elm end era eve eye fad fan far fat fed fee few fib fig fin fir fit fix flu fly foe fog for fox fry fun fur gag gap gas gel gem get gig gin got gum gun gut guy gym had ham has hat hay hem hen her hid him hip his hit hoe hog hop hot how hub hue hug hum hut ice icy ill ink inn ion ire its ivy jab jam jar jaw jay jet jig job jog jot joy jug jut keg key kid kin kit lab lad lag lap law lay led leg let lid lie lip lit lob log lot low lug mad man map mar mat maw may men met mid mix mob mop mow mud mug mum nab nag nap net new nib nil nip nod nor not now nub nun nut oak oar oat odd ode off oil old one opt orb ore our out owe owl own pad pal pan par pat paw pay pea peg pen pet pew pie pig pin pit ply pod pop pot pro pry pub pug pun pup put rag ram ran rat raw ray red rib rid rig rim rip rob rod rot row rub rug rum run rut sac sad sag sap sat saw say sea see set sew she shy sip sir sit six ski sky sly sob sod son sow soy spa spy sty sub sue sum sun tab tag tan tap tar tax tea tee ten the tie tin tip toe ton too top toy try tub tug two urn use van vat vet via vie vow wad wag wan war was wax way web wed wee wet who why wig win wit woe wok won woo wow wry yak yam yap yes yet yew you zap zip zoo').split(' '));

  const EXTRA = ('stone note tone sent nest toes ones planet plan lane late lean neat plant plate plane petal garden age dare dear gear near read grand grade range anger castle sea tea cast lace tale least slate steal scale orange gone earn rage organ monster more some stern mentor sermon tensor picture pie tie cure pure rice trip true price erupt curt dolphin dip hip hop pin pod nod hold lion plod pond magician gain main magi mini magic mania manic acing treasure sure user rest rust east seat tear rate erase truer').split(' ');
  EXTRA.forEach((word) => DICTIONARY.add(word));

  function normalise(value) { return String(value || '').toLowerCase().replace(/[^a-z]/g, ''); }

  function counts(text) {
    const map = new Map();
    for (const letter of normalise(text)) map.set(letter, (map.get(letter) || 0) + 1);
    return map;
  }

  function canForm(word, letters) {
    const clean = normalise(word);
    if (clean.length < 2) return false;
    const available = counts(letters);
    const needed = counts(clean);
    for (const [letter, count] of needed) if ((available.get(letter) || 0) < count) return false;
    return true;
  }

  function isTarget(word, level) {
    const clean = normalise(word);
    return level.words.includes(clean);
  }

  function isBonus(word, level) {
    const clean = normalise(word);
    if (clean.length < 3) return false;
    if (level.words.includes(clean)) return false;
    return DICTIONARY.has(clean) && canForm(clean, level.letters);
  }

  function targetCount(difficulty) {
    return difficulty === 'easy' ? 5 : difficulty === 'medium' ? 7 : 10;
  }

  function levelFor(level, difficulty) {
    const base = LEVELS[(Math.max(1, level) - 1) % LEVELS.length];
    const count = Math.min(base.words.length, targetCount(difficulty));
    /* Keep longer words in the target set so the final word is a discovery. */
    const ordered = base.words.slice().sort((a, b) => a.length - b.length);
    const selected = ordered.slice(0, Math.max(4, count - 1));
    const longest = ordered[ordered.length - 1];
    if (!selected.includes(longest)) selected.push(longest);
    return { letters: base.letters, words: selected.sort((a, b) => a.length - b.length || a.localeCompare(b)) };
  }

  function shuffleLetters(letters, random) {
    const rnd = random || Math.random;
    const list = normalise(letters).split('');
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const value = list[i]; list[i] = list[j]; list[j] = value;
    }
    return list;
  }

  function scoreFor(found, bonus, hints, difficulty) {
    const base = found * (difficulty === 'hard' ? 130 : difficulty === 'medium' ? 110 : 90);
    const extra = bonus * 25;
    return Math.max(20, base + extra - hints * 30);
  }

  return { LEVELS, DICTIONARY, normalise, counts, canForm, isTarget, isBonus, targetCount, levelFor, shuffleLetters, scoreFor };
});
