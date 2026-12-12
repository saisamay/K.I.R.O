// Place only public shell resources beneath the immutable path. HTML and APIs always revalidate.
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../public'),htmlFile=path.join(root,'scroll.html');
const html=fs.readFileSync(htmlFile,'utf8');
const assets=[...html.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css|svg|woff2))"/g)].map(match=>match[1]);
const covers=fs.readdirSync(path.join(root,'covers')).filter(file=>file.endsWith('.webp')).map(file=>'covers/'+file);
const engines=fs.readdirSync(path.join(root,'engines'),{withFileTypes:true})
 .filter(entry=>entry.isDirectory())
 .flatMap(entry=>fs.readdirSync(path.join(root,'engines',entry.name))
  .filter(file=>file==='engine.js'||file==='rules.js')
  .map(file=>'engines/'+entry.name+'/'+file));
const starterSources=['templates/dino-run.html','templates/snakes-ladders.html'];
const files=[...new Set([...assets,...covers,...engines,'console/console.js','starter-visuals.js','runner-source.js',...starterSources,'ui/figma-auth-back.svg','ui/figma-totp-shield.svg','ui/figma-totp-help.svg','ui/figma-totp-key.svg'])].sort();
const digest=createHash('sha256').update('kiro-starter-text-transport-v1');
for(const file of files)digest.update(file).update(createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest());
const prefix='shell/'+digest.digest('hex').slice(0,24)+'/';
for(const file of files){
 const target=path.join(root,prefix,file);
 fs.mkdirSync(path.dirname(target),{recursive:true});
 fs.copyFileSync(path.join(root,file),target);
}
// HTML previews can be augmented by hosting middleware. Fetch approved source
// as inert text and keep byte-for-byte parity with the original bundled file.
for(const file of starterSources){
 const target=path.join(root,prefix,file.replace(/\.html$/,'.source.txt'));
 fs.copyFileSync(path.join(root,file),target);
}
const versioned=html.replace(/((?:src|href)=")([\w./-]+\.(?:js|css|svg|woff2))"/g,(_,attr,file)=>attr+prefix+file+'"');
fs.writeFileSync(htmlFile,versioned.replace('<head>','<head><meta name="kiro-static" content="'+prefix+'">'));

const revision=process.env.VERCEL_GIT_COMMIT_SHA||'';
fs.writeFileSync(path.join(root,'kiro-build.json'),JSON.stringify({commit:/^[a-f0-9]{40}$/.test(revision)?revision:null,shell:prefix})+'\n');
