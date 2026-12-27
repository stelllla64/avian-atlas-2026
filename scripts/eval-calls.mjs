// Run from project root: node scripts/eval-calls.mjs [results.json] [clip ids...]
// No model requests leave loopback. Only PCM, not the reference name, enters the worker.
import {chromium} from '@playwright/test';
import {createServer} from 'node:http';
import {readdirSync, readFileSync, existsSync, writeFileSync} from 'node:fs';
import {extname} from 'node:path';
import {once} from 'node:events';
const [dest='calls-eval.json',...which]=process.argv.slice(2);
const files=readdirSync('public/audio').filter(x=>x.endsWith('.mp3')&&(!which.length||which.includes(x.slice(0,-4)))).sort();
const server=createServer((req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 if(p==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>BirdNET offline</title>');}
 if(!/^\/(?:birdnet|models\/birdnet|audio)\/[\w./-]+$/.test(p)||p.includes('..')||!existsSync('public'+p)){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',({'.js':'text/javascript','.json':'application/json','.txt':'text/plain','.mp3':'audio/mpeg'})[extname(p)]||'application/octet-stream');
 res.end(readFileSync('public'+p));
});
server.listen(0,'127.0.0.1');await once(server,'listening');
let browser;
try{
 const exe='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
 browser=await chromium.launch({executablePath:existsSync(exe)?exe:undefined,args:['--no-first-run','--disable-background-networking','--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
 const page=await browser.newPage({locale:'zh-CN'});
 page.on('pageerror',e=>console.error(e.message.slice(0,160)));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.evaluate(async()=>{
   const w=new Worker('/birdnet/birdnet-worker.js?tf=/birdnet/tf.min.js&root=%2Fmodels&labels=/birdnet/labels&lang=zh_cn');
   window.receive=(type)=>new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>reject(new Error('timeout: '+type)),120000);
     w.onerror=e=>reject(new Error(e.message));
     w.onmessage=e=>{if(e.data.message==='segments')window.seg=e.data.segments;if(e.data.message===type){clearTimeout(timer);resolve(e.data)}};
   });
   window.predict=async(name)=>{
     const buf=await (await fetch('/audio/'+name)).arrayBuffer();
     const ctx=new AudioContext();
     const decoded=await ctx.decodeAudioData(buf);
     const duration=Math.min(decoded.duration,60);
     const off=new OfflineAudioContext(1,Math.max(1,Math.ceil(duration*48000)),48000);
     const src=off.createBufferSource();src.buffer=decoded;src.connect(off.destination);src.start(0,0,duration);
     const pcm=(await off.startRendering()).getChannelData(0).slice();await ctx.close();
     const done=window.receive('pooled');
     w.postMessage({message:'predict',pcmAudio:pcm,overlapSec:1.5,sensitivity:1},[pcm.buffer]);
     const {pooled}=await done;
     const rows=pooled.map(p=>({...p,scores:[]}));for(const seg of window.seg)for(const p of seg.preds)rows[p.index].scores.push(p.confidence);
     return {duration,rows:rows.filter(p=>p.confidence>=0.001||Math.max(...p.scores)>=0.01).sort((a,b)=>b.confidence-a.confidence)};
   };
   await window.receive('loaded');
 });
 console.log('loaded, N='+files.length);
 const results={};
 for(const file of files){
   const r=await page.evaluate(file=>window.predict(file),file);
   results[file.slice(0,-4)]=r;
   console.log(Object.keys(results).length,file,r.rows[0]?.scientificName,r.rows[0]?.confidence.toFixed(3));
   if(Object.keys(results).length%10===0)writeFileSync(dest,JSON.stringify(results));
 }
 writeFileSync(dest,JSON.stringify(results));
}finally{await browser?.close();server.close()}
