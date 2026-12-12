'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const rules = require('../Games/assets/engines/color-flow/rules.js');
const {replayColorFlow, seededColorFlow} = require('../Backend/functions/verified-color-flow.cjs');
const fromRoot = name => path.join(__dirname, '..', name);
const asset = name => fromRoot('Games/assets/' + name);

async function run(){
  const browser = await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    for (const viewport of [{width:320,height:500}, {width:390,height:844}, {width:844,height:390}]) {
      const page = await browser.newPage({viewport,isMobile:true,hasTouch:true});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><main class="kc" id="stage"></main>');
      for(const name of ['shared/core.js','engines/color-flow/rules.js','engines/color-flow/engine.js']){
        await page.addScriptTag({path:asset(name)});
      }
      const round = {seed:0,level:3,difficulty:'easy',maxActions:512,maxHints:12};
      const expected = rules.generate(round.level,round.difficulty,seededColorFlow(round.seed));
      const load = verified => page.evaluate(verified => {
        window.game?.destroy();
        window.finished = null;
        const play = () => {};
        window.game = window.KiroEngines.get('color-flow').create({
          root:document.getElementById('stage'),difficulty:'hard',verified,
          saved:{level:99},setStatus:play,setScore:play,setLevel:play,save:play,
          sfx:{click:play,good:play,bad:play,win:play},finish:result=>{window.finished=result;},
          fail:detail=>{throw Error(detail);}
        });
        window.game.start();
        return window.game.serialize();
      },verified);
      const state = await load(round);
      assert.equal(state.seed,0,'zero server seed must not fall back to randomness');
      assert.equal(state.level,3,'verified play must ignore untrusted local save');
      assert.deepEqual(state.puzzle.endpoints,expected.endpoints);
      const tap = async (label) => await page.getByRole('button',{name:label,exact:true}).tap();
      const cell = async (index) => tap('Cell '+(index+1));
      const expectedTrace=['hint','undo'];
      await tap('Hint'); await tap('Undo');
      for (const route of expected.solution) {
        for(let i=0;i<route.length;i++){
          await cell(route[i]);
          expectedTrace.push([i===0?'start':'extend',route[i]]);
          if (i===0 && route===expected.solution[0]) {
            const bad=expected.solution.flat().find(index=>index!==route[i]&&!rules.neighbours(route[i],expected.size).includes(index)&&
              rules.endpointAt(expected.endpoints,index)<0);
            await cell(bad);
          }
        }
      }
      const result=await page.evaluate(()=>window.finished);
      assert.equal(result?.win,true);
      assert.deepEqual(result.proof,{actions:expectedTrace},'record actual accepted actions, never rejected tap attempts');
      const replay=replayColorFlow(rules,round,result.proof.actions);
      assert.equal(result.score,replay.points);
      assert.equal(result.level,round.level);
      assert.equal(replay.moves,31);
      assert.equal(replay.hints,0);
      const practice=await load(null);
      assert.equal(practice.level,99);
      assert.equal(practice.puzzle.size,8);
      // Practice finishes without a proof or reward request.
      for(const route of practice.puzzle.solution)for(const index of route)await cell(index);
      const local=await page.evaluate(()=>window.finished);
      assert.equal(local?.win,true);
      assert.equal(Object.hasOwn(local,'proof'),false);
      assert.deepEqual(errors,[]);
      console.log('PASS Color Flow issued seed, actual taps, exact replay, practice without proof:',viewport);
      await page.close();
    }
  } finally { await browser.close(); }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
