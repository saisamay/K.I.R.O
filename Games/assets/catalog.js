/* Original game designs. Shared modes intentionally reuse controls. */
globalThis.ARC_GAMES=[
 ['afterglow','Afterglow Run','Runner','☄','#643f92','Double-jump through a neon skyline.',{theme:'neon',speed:220,jumps:2}],
 ['moss','Moss Circuit','Runner','❧','#316e5e','A forgiving forest run with spaced obstacles.',{theme:'forest',speed:165,spawnMs:1900,jumps:1}],
 ['frost','Frostline','Runner','❄','#3a6e96','Fast ice-blue runner with dense obstacles.',{theme:'ice',speed:305,spawnMs:1050,jumps:2}],
 ['tile','Glyph Garden','Memory','✿','#844875','Turn over cards to match six pairs.',{pairs:6,seconds:60,symbols:['✿','♠','❖','✧','✺','☀']}],
 ['moon','Moon Archive','Memory','☾','#4c549a','Match eight cosmic pairs before the clock runs out.',{pairs:8,seconds:55,symbols:['☀','☽','♃','♄','☄','✦','☁','♆']}],
 ['echo','Echo Grid','Sequence','◈','#57539a','Repeat a growing pattern of lit cells.',{cells:4,goal:6,flash:480}],
 ['flare','Flare Code','Sequence','▧','#974760','Keep up with a faster sequence across six pads.',{cells:6,goal:7,flash:370}],
 ['firefly','Firefly Hunt','Reaction','✹','#84643b','Catch nine fireflies before the timer runs out.',{cells:9,goal:9,seconds:22,shift:1100}],
 ['fakes','Decoy Signal','Reaction','⚡','#7f454c','Tap the lightning, not the decoys. Three misses end the round.',{cells:9,goal:12,seconds:20,shift:760,decoys:true}],
 ['comet','Comet Catch','Catch','☄','#445796','Move the basket to catch nine falling comets.',{goal:9,seconds:26,rate:.82,hazard:false,theme:'space'}],
 ['harvest','Night Orchard','Catch','◉','#6e6251','Catch moonfruit and dodge falling thorns.',{goal:10,seconds:27,rate:.68,hazard:true,theme:'forest'}],
 ['dock','Precision Dock','Timing','⊙','#4f5f98','Stop the moving signal inside the target zone.',{goal:5,speed:1.38,zone:.22,seconds:25}],
 ['beat','Pulse Break','Timing','〰','#83508a','Land six hits in a moving, shrinking target zone.',{goal:6,speed:1.78,zone:.2,moving:true,seconds:24}],
 ['slide','Prism Slide','Puzzle','▣','#79609e','Slide the tiles back into numerical order.',{size:3,shuffle:16,seconds:85}],
 ['vault','Circuit Vault','Puzzle','▦','#3f6b79','Rebuild a larger 4×4 circuit before time runs out.',{size:4,shuffle:26,seconds:100}]
].map(([id,title,genre,icon,color,description,rules])=>({id,title,genre,icon,color,description,rules}));
