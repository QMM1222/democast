// Run on an otherwise idle host after npm run build.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {act} from '../../dist/run.js';
import {Step} from '../../dist/schema.js';
const b=await chromium.launch({channel:'chromium',headless:!process.argv.includes('--headed')});
try{
 const results=[];
 for(const [width,height,deviceScaleFactor] of [[1920,1080,1],[1280,720,2],[1080,1920,1],[390,844,2]]){
  const p=await b.newPage({viewport:{width,height},deviceScaleFactor,hasTouch:true});
  await p.setContent(`<style>body{margin:0}canvas{width:100%;height:100vh;touch-action:none}</style><canvas></canvas>
  <script>window.log=[];for(const k of ['pointerdown','pointermove','pointerup','touchstart','touchend'])addEventListener(k,e=>{
    if(k!=='pointermove'||e.buttons)log.push([k,e.clientX,e.clientY,e.timeStamp,e.buttons])
  })</script>`);
  for(let i=0;i<30;i++){
   const input=i%2?'touch':'mouse',durationMs=i<5?800:70;
   const step=Step.parse({action:'drag',id:'test',target:{css:'canvas'},from:{x:.5,y:.5},to:{x:.1,y:.5},durationMs,input,pointer:i<5,easing:['linear','ease-in','ease-out','ease-in-out'][i%4]});
   await act(p,step,[],'.');
   const stream=await p.evaluate(()=>window.log.splice(0));
   const select=k=>stream.filter(([t])=>t===k);
   const [start]=select('pointerdown'),[end]=select('pointerup'),moves=select('pointermove');
   assert.equal(select('pointerdown').length,1);assert.equal(select('pointerup').length,1);
   assert.equal(select('touchstart').length,input==='touch'?1:0);assert.equal(select('touchend').length,input==='touch'?1:0);
   assert.equal(end[4],0);assert.ok(moves.every(m=>m[4]===1));
   const error=Math.max(Math.abs(start[1]-width*.5),Math.abs(end[1]-width*.1),Math.abs(end[2]-height*.5));
   assert.ok(error<=2);assert.ok(moves.length>0);
   const ms=end[3]-start[3];
   results.push({width,input,durationMs,ms,hz:moves.length*1000/ms,error});
  }
  await p.close();
 }
 console.log(JSON.stringify(results,null,2));
}finally{await b.close()}
