import {it,expect,beforeAll,afterAll} from 'vitest';
import {chromium,type Browser,type Page} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {act,runStepWithRetry} from '../src/run.js';
import {Step,Plan,hashPlan,assertConfirmed} from '../src/schema.js';
import {demo} from '../examples/gestures/plan.mjs';
import {waitCuts} from '../src/timeline.js';

const drag={id:'drag',action:'drag',target:{css:'canvas'},from:{x:.5,y:.5},to:{x:.1,y:.5},durationMs:240};
const perform=(page:Page,opts={})=>act(page,Step.parse({...drag,...opts}),[],'.');
let browser:Browser;
beforeAll(async()=>{browser=await chromium.launch({channel:'chromium'})},20000);
afterAll(async()=>browser?.close());
it('validates points and rejects incomplete or inapplicable parameters',()=>{
 for(const change of [{speedPxPerSec:40},{from:undefined},{to:{x:1.01,y:0}},{from:{x:-.01,y:0}},{from:{x:0}},{durationMs:0},{durationMs:NaN},{input:'pen'},{easing:'invalid'},{action:'click'},{position:{}},{target:undefined},{from:{unit:'px'}},{to:{x:0,y:0,typo:1}}])
  expect(Step.safeParse({...drag,...change}).success).toBe(false);
});
it('protects every gesture field and retains old confirmation hashes',()=>{
 for(const change of [{durationMs:undefined,speedPxPerSec:500},{target:{css:'#a'}},{from:{x:0,y:0}},{to:{x:0,y:0}},{durationMs:400},{easing:'linear'},{input:'touch'},{pointer:false},{to:{unit:'px',x:10,y:20}}]){
  const p=Plan.parse({...demo(),steps:[drag],status:'confirmed'});
  p.confirmation_hash=hashPlan(p);
  expect(()=>assertConfirmed(p)).not.toThrow();
  p.steps[0]=Step.parse({...drag,...change});
  expect(()=>assertConfirmed(p)).toThrow();
  p.confirmation_hash=hashPlan(p);assertConfirmed(p);
 }
 const old=Plan.parse({...demo(),steps:[{id:'1',action:'click',target:{css:'button'}}],status:'confirmed'});
 old.confirmation_hash=hashPlan(old);assertConfirmed(Plan.parse(JSON.parse(JSON.stringify(old))));
 old.steps[0].position={x:0,y:0};expect(()=>assertConfirmed(old)).toThrow();
 expect(waitCuts([{id:'d',action:'drag',start:0,actionStart:0,actionEnd:12,end:13,narrationStart:0,text:'',audioDuration:0}])).toEqual([]);
});
const fixture=`<style>body{margin:0}canvas{margin:40px;width:300px;height:200px;touch-action:none}</style>
<canvas></canvas><script>window.events=[];for(const type of ['pointerdown','pointermove','pointerup','touchstart','touchmove','touchend','click'])
window.addEventListener(type,e=>events.push({type,x:e.clientX,y:e.clientY,buttons:e.buttons,t:e.timeStamp,trusted:e.isTrusted}))</script>`;
const events=(page:Page)=>page.evaluate(()=>(window as any).events);
it('clicks scrolled targets, CSS edges, and viewport pixels at DPR 2',async()=>{
 const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
 try{
  await p.setContent('<div style="height:1100px"></div>'+fixture);
  await perform(p,{pointer:false});
  const box=await p.locator('canvas').boundingBox();
  expect((await events(p)).at(-2)).toMatchObject({type:'pointerup',x:70,y:box!.y+100});
  for(const [position,x] of [[{x:1,y:0},339],[{unit:'px',x:83,y:99},83]] as const){
   await act(p,Step.parse({id:'c',action:'click',target:{css:'canvas'},position}),[],'.');
   expect((await events(p)).at(-1)).toMatchObject({type:'click',x});
  }
 }finally{await p.close()}
},15000);
it('uses trusted touch and mouse streams with exactly one press and release',async()=>{
 const p=await browser.newPage();
 try{
  for(const input of ['mouse','touch']){
   await p.setContent(fixture);
   await perform(p,{input,durationMs:650,easing:'linear'});
   const log=await events(p);
   const data=log.filter((e:any)=>e.type.startsWith('pointer')&&(e.buttons||e.type==='pointerup'));
   expect(data[0]).toMatchObject({type:'pointerdown',x:190,y:140});
   expect(data.at(-1)).toMatchObject({type:'pointerup',x:70,buttons:0});
   expect(data.filter((e:any)=>e.type==='pointerdown')).toHaveLength(1);
   expect(data.filter((e:any)=>e.type==='pointerup')).toHaveLength(1);
   expect(data.length).toBeGreaterThan(5);
   expect(data.every((e:any)=>e.trusted)).toBe(true);
   expect(log.filter((e:any)=>e.type==='touchstart')).toHaveLength(input==='touch'?1:0);
   expect(log.filter((e:any)=>e.type==='touchend')).toHaveLength(input==='touch'?1:0);
   expect(await p.locator('[aria-hidden]').count()).toBe(0);
  }
 }finally{await p.close()}
},15000);
it('exercises rotation, placement, map, crop, HTML drop, level and touch carousel',async()=>{
 const p=await browser.newPage({hasTouch:true});
 try{
  await p.goto(pathToFileURL(resolve('examples/gestures/index.html')).href);
  const width=await p.locator('#crop').evaluate(n=>n.clientWidth);
  for(const step of demo().steps.slice(1)){
   await act(p,Step.parse({...step,...(step.action==='drag'?{durationMs:300}:{})}),[],'.');
   const state=()=>p.evaluate('({degrees,stars,pan,slide})');
   if(step.id==='rotate')expect(Math.round((await state()).degrees)).toBe(-144);
   if(['add','move'].includes(step.id)){
    const {stars}=await state();expect(stars).toHaveLength(1);
    expect(Math.abs(stars[0][0]-(step.id==='add'?400:616))).toBeLessThan(2);
   }
   if(step.id==='pan')expect((await state()).pan[0]).toBeGreaterThan(50);
   if(step.id==='crop')expect(await p.locator('#crop').evaluate(n=>n.clientWidth)).toBeGreaterThan(width);
   if(step.id==='sort')expect(await p.locator('#list b').allTextContents()).toEqual(['C','A','B']);
   if(step.id==='transfer')expect(await p.locator('#other').textContent()).toBe('B');
   if(step.id==='level')expect(Math.abs(Number(await p.locator('#slider').inputValue())-80)).toBeLessThan(2);
  }
  for(const x of [.49,.88]){
   await perform(p,{input:'touch',target:{css:'#slides'},to:{x,y:.5}});
   expect(await p.locator('#swipe').textContent()).toBe(x<.5?'2 / 3':'1 / 3');
  }
 }finally{await p.close()}
},25000);
it('rejects ambiguous, missing, hidden, covered and invalid points without pressing',async()=>{
 const p=await browser.newPage();
 try{
  await p.setContent(fixture+'<button hidden></button><button hidden></button><div style="position:fixed;inset:0"></div>');
  for(const opts of [{target:{css:'button'}},{target:{css:'aside'}},{target:{css:'button:first-of-type'}},{},{from:{unit:'px',x:9000,y:0}}])
   await expect(perform(p,{...opts,timeoutMs:350})).rejects.toThrow();
  await p.locator('div').evaluate(n=>n.remove());
  await expect(perform(p,{to:drag.from})).rejects.toThrow(/coincide/);
  await expect(perform(p,{timeoutMs:100})).rejects.toThrow();
  expect(await events(p)).toHaveLength(0);
 }finally{await p.close()}
},12000);
it('releases after target removal without retrying and can recover',async()=>{
 const p=await browser.newPage(),logs:object[]=[];
 try{
  await p.setContent(fixture);
  await p.evaluate(()=>document.querySelector('canvas')!.onpointerdown=()=>document.querySelector('canvas')!.remove());
  await expect(runStepWithRetry(p,Step.parse(drag),[],'.',e=>logs.push(e))).rejects.toThrow(/disappeared/);
  expect(logs).toHaveLength(1);
  await p.mouse.move(20,20);
  expect((await events(p)).at(-1).buttons).toBe(0);
  await p.setContent(fixture);await perform(p);
 }finally{await p.close()}
},10000);
it('uses explicit viewport speed and fails safely on navigation',async()=>{
 const p=await browser.newPage();
 try{
  await p.setContent(fixture);
  await perform(p,{from:{unit:'px',x:180,y:140},to:{unit:'px',x:80,y:140},speedPxPerSec:250,durationMs:undefined});
  const log=await events(p);
  expect(log.find((e:any)=>e.type==='pointerup').t-log.find((e:any)=>e.type==='pointerdown').t).toBeGreaterThanOrEqual(390);
  await p.evaluate(()=>document.querySelector('canvas')!.onpointerdown=()=>location.hash='changed');
  await expect(perform(p)).rejects.toThrow(/Navigation/);
  await p.mouse.move(30,40);expect((await events(p)).at(-1).buttons).toBe(0);
 }finally{await p.close()}
},12000);

it('handles vertical and diagonal paths, invalid drops and bounded crop adjustments',async()=>{
 const p=await browser.newPage();
 try{
  await p.goto(pathToFileURL(resolve('examples/gestures/index.html')).href);
  const move=(css:string,x:number,y:number,dx:number,dy:number)=>perform(p,{target:{css},from:{x,y},to:{x:dx,y:dy},pointer:false});
  await move('#map',.09,.1,.09,.8);
  expect((await p.evaluate('pan'))[1]).toBeGreaterThan(100);
  await move('#map',.45,.45,.8,.8);
  const before=await p.locator('#crop').boundingBox();
  await perform(p,{from:{target:{css:'#handle'}},to:{target:{css:'#map'},x:.7,y:.7}});
  const after=await p.locator('#crop').boundingBox();
  expect(after!.width).toBeLessThan(before!.width);
  await perform(p,{from:{target:{css:'#star'}},to:{target:{css:'#map'},x:.2,y:.1}});
  expect(await p.evaluate('stars.length')).toBe(0);
  for(const x of [.9,.1,.9])await move('#orbit',.5,.5,x,.5);
  expect(Math.round(await p.evaluate('degrees'))).toBe(144);
 }finally{await p.close()}
},20000);
