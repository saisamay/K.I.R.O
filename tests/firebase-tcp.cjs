'use strict';
// Test-only TCP hosting of the Functions HTTPS handler for restricted dev
// environments that don't support the emulator's Unix worker sockets.
const requireFn=require('node:module').createRequire(require('node:path').resolve(__dirname,'../Backend/functions/package.json'));
const express=requireFn('express');
const {api}=require('../Backend/functions/index.cjs');
const app=express();
app.use('/api/online',express.json({limit:16000,verify:(req,_res,buffer)=>{req.rawBody=buffer}}),api);
app.use(express.static(require('node:path').resolve(__dirname,'../Backend/public')));
app.listen(5000,'127.0.0.1');
