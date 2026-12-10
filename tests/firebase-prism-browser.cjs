const {verifyFromTestInbox}=require('./firebase-email-browser-helper.cjs');
const assert=require('node:assert/strict'), {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const click=n=>p.getByRole('button',{name:n,exact:true}).click();
  await p.goto('http://127.0.0.1:5000/scroll.html');
  const email='prism-'+Date.now()+'@example.test';
  await click('Create account');
  await p.getByLabel('Display name').fill('Prism Pilot');await p.getByLabel('Email',{exact:true}).fill(email);await p.getByLabel('Password',{exact:true}).fill('TestReach12345');
  await click('Sign up');
  await p.getByRole('heading',{name:'Verify your email'}).waitFor();
  await verifyFromTestInbox(email);
  await click('I verified my email');
  await click('Discover');await p.getByLabel('Search games').fill('prism');await p.getByRole('button',{name:/Prism Slide/}).click();
  await click('Level 1');
  const cells=p.locator('.cells button');await cells.first().waitFor();
  const board=(await cells.allTextContents()).map(x=>Number(x)||0);
  const seen=new Set([board.join()]), q=[[board,[]]];let solution;
  for(let i=0;i<q.length;i++){const [row,moves]=q[i];if(row.join()==='1,2,3,4,5,6,7,8,0'){solution=moves;break}const j=row.indexOf(0);
   for(let k=0;k<9;k++){if(Math.abs(j%3-k%3)+Math.abs((j/3|0)-(k/3|0))!==1)continue;const next=[...row];[next[k],next[j]]=[next[j],next[k]];if(!seen.has(next.join())){seen.add(next.join());q.push([next,[...moves,k]])}}
  }
  assert.ok(solution?.length);
  for(const k of solution)await cells.nth(k).click();
  await p.getByText('Puzzle solved. Legacy Prism rewards are closed; no coins were awarded.',{exact:true}).waitFor();
  await click('Close game');await click('Profile');await click('Activity');await p.getByText('No rewards shown.',{exact:true}).waitFor();
  await click('Log out');
  await p.getByLabel('Email',{exact:true}).fill(email);await click('Reset password');
  await p.getByText(/check its inbox for a reset link/).waitFor();
  const codes=await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-kiro/oobCodes').then(r=>r.json());
  assert.ok(codes.oobCodes.some(code=>code.email===email&&code.requestType==='PASSWORD_RESET'));
  console.log('PASS: connected browser Firebase signup → Discover → Prism → retired reward message → empty ledger and Firebase password reset');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
