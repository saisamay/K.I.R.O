'use strict';
const {createServer}=require('node:http'), fs=require('node:fs/promises'), path=require('node:path');
const {makeDraft}=require('./AI-Game-Builder/studio.cjs');
const assetFolders=['Android-App/app/src/main/assets','Games/assets','Game-SDK/assets','AI-Game-Builder/assets'].map(x=>path.resolve(__dirname,x));
function send(res,code,data){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))}
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/api/studio'&&req.method==='POST'){
   let body=''; for await(const chunk of req){body+=chunk;if(body.length>5000){send(res,413,{error:'Request too large'});return}}
   let input;try{input=JSON.parse(body)}catch{send(res,400,{error:'Invalid JSON'});return}
   if(typeof input?.prompt!=='string'||!input.prompt.trim()||input.prompt.length>400){send(res,400,{error:'Use a prompt of 1–400 characters'});return}
   send(res,200,await makeDraft(input));return;
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){send(res,405,{error:'Method not allowed'});return}
  const name=url.pathname==='/'?'scroll.html':url.pathname.slice(1);
  if(!/^[a-zA-Z0-9-]+\.(html|js|css)$/.test(name)){send(res,404,{error:'Not found'});return}
  let data;
  for(const assets of assetFolders){try{data=await fs.readFile(path.join(assets,name));break}catch(e){if(e.code!=='ENOENT')throw e}}
  if(!data){send(res,404,{error:'Not found'});return}
  res.writeHead(200,{'Content-Type':types[path.extname(name)],'X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:data);
 }catch{if(!res.headersSent)send(res,500,{error:'Server error'});else res.end()}
});
if(require.main===module)server.listen(Number(process.env.PORT)||8080,'127.0.0.1',()=>console.log('Afterglow: http://127.0.0.1:'+server.address().port));
module.exports={server};
