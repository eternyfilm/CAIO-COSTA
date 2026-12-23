// node render.js frames <pasta>   |   node render.js still <pasta> t1 t2 ...
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
(async()=>{const [mode,dir,...ts]=process.argv.slice(2),FPS=30,N=64*FPS,W=mode=='still'?1:4;fs.mkdirSync(dir,{recursive:true});
 const list=mode=='still'?ts.map(t=>[+t,`${t}.jpg`]):[...Array(N)].map((_,i)=>[i/FPS,String(i).padStart(5,'0')+'.jpg']).slice(+process.env.DE||0,+process.env.ATE||N); // DE/ATE = quadros, pra refazer so um trecho
 await Promise.all([...Array(W)].map(async(_,k)=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1920,height:1080}});
  p.on('pageerror',e=>console.log('ERRO',e.message));
  await p.goto('file://'+path.join(__dirname,'index.html')+'?render');await p.evaluate(()=>window.ready);
  const from=Math.floor(k*list.length/W),to=Math.floor((k+1)*list.length/W);
  for(let i=from;i<to;i++){await p.evaluate(t=>window.seek(t),list[i][0]);await p.screenshot({path:path.join(dir,list[i][1]),type:'jpeg',quality:98})}
  await b.close()}));
})();
