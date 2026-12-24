import {describe,expect,it} from 'vitest';
import {chromium} from 'playwright';
import {focusVisual,inferVisuals,visualCandidates} from '../src/motion.js';

describe('narration-driven visual focus',()=>{
 it('schedules related content for long speech but leaves short/unrelated speech alone',()=>{
  const candidates=[{css:'#share',text:'Share your audio with friends',top:1200,bottom:1300,viewport:720},{css:'#download',text:'Download MP3 or M4B audio files',top:2200,bottom:2300,viewport:720}];
  const text='Share your audio with friends. Download MP3 or M4B audio files.';
  expect(inferVisuals(text,12,candidates).length).toBeGreaterThan(0);
  expect(inferVisuals(text,3,candidates)).toEqual([]);
  expect(inferVisuals('Discuss the weather and temperature forecast.',12,candidates)).toEqual([]);
  expect(inferVisuals(text,12,candidates).every(c=>c.at>0&&c.at<1)).toBe(true);
 });
 it('recognizes distinctive short labels across clauses and uses the step target to disambiguate',()=>{
  const candidate=(css:string,text:string)=>({css,text,top:100,bottom:130,viewport:720});
  const candidates=[candidate('#continue','Continue'),candidate('#standard','Standard'),candidate('#premium','Premium Paid'),candidate('#ack','Acknowledgments')];
  expect(inferVisuals('Here you can select the chapters and sections to include. For example, let’s add the acknowledgments.',7,candidates)[0].target.css).toBe('#ack');
  const speech='On the Tune screen, choose Standard or Premium. Premium offers models and voices from ElevenLabs and Gemini.';
  expect(inferVisuals(speech,7,candidates,4,{role:'button',name:'Premium Paid'})[0].target.css).toBe('#premium');
  expect(inferVisuals('Continue to the next step and choose an option.',8,candidates,4,{name:'Continue'})).toEqual([]);
  expect(inferVisuals('Discuss the weather and temperature forecast.',8,candidates,4,{name:'Premium Paid'})).toEqual([]);
 });
 it('collects custom labels and select choices while ignoring hidden and navigation content',async()=>{
  const browser=await chromium.launch({headless:true,channel:'chromium'});
  try{
   const page=await browser.newPage();
   await page.setContent('<main><nav><button>Private navigation</button></nav><div hidden><span>Hidden label</span></div><div><span id="ack">Acknowledgments</span></div><button aria-label="Premium Paid"><svg></svg></button><select id="models"><option>Standard</option><option>Premium</option></select></main>');
   const candidates=await visualCandidates(page,undefined);
   expect(candidates.map(c=>c.text)).toEqual(expect.arrayContaining(['Acknowledgments','Premium Paid','Standard Premium']));
   expect(candidates.some(c=>/Private|Hidden/.test(c.text))).toBe(false);
  }finally{await browser.close();}
 });
 it('keeps fully visible content still and reveals content inside a nested scroll container',async()=>{
  const browser=await chromium.launch({headless:true,channel:'chromium'});
  try{
   const page=await browser.newPage({viewport:{width:640,height:480}});
   await page.setContent('<main><h2 id="visible">Acknowledgments</h2><div id="panel" style="height:180px;overflow:auto"><div style="height:600px"></div><h3 id="nested">Premium</h3><div style="height:120px"></div></div></main>');
   expect((await focusVisual(page,undefined,{css:'#visible'})).status).toBe('already_visible');
   expect(await page.evaluate(()=>scrollY)).toBe(0);
   expect((await focusVisual(page,undefined,{css:'#nested'})).status).toBe('scrolled');
   expect(await page.locator('#panel').evaluate(el=>el.scrollTop)).toBeGreaterThan(400);
   expect((await focusVisual(page,undefined,{css:'#nested'})).status).toBe('already_visible');
  }finally{await browser.close();}
 });
 it('reports content that cannot be revealed under a fixed overlay',async()=>{
  const browser=await chromium.launch({headless:true,channel:'chromium'});
  try{
   const page=await browser.newPage({viewport:{width:640,height:480}});
   await page.setContent('<main><h2 id="target">Premium</h2></main><div style="position:fixed;inset:0;background:white;z-index:10">Overlay</div>');
   expect((await focusVisual(page,undefined,{css:'#target'})).status).toBe('unable_to_reveal');
  }finally{await browser.close();}
 });
 it('finds and scrolls relevant off-screen content without clicking controls',async()=>{
  const browser=await chromium.launch({headless:true,channel:'chromium'});
  try{
   const page=await browser.newPage({viewport:{width:640,height:480}});
   await page.setContent('<main><h1>Audio ready</h1><div style="height:1200px"></div><h2 id="download">Download MP3 or M4B audio files</h2><button onclick="document.body.dataset.clicked=\'yes\'">Download</button></main>');
   const candidates=await visualCandidates(page,undefined);
   const cues=inferVisuals('You can download MP3 or M4B audio files for offline listening.',9,candidates);
   expect(cues[0].target.css).toBe('#download');
   expect((await focusVisual(page,undefined,cues[0].target)).status).toBe('scrolled');
   await page.waitForTimeout(800);
   expect(await page.evaluate(()=>scrollY)).toBeGreaterThan(500);
   expect(await page.evaluate(()=>document.body.dataset.clicked)).toBeUndefined();
  }finally{await browser.close();}
 },10000);
});
