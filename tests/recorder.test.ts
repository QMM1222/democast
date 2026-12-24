import {it,expect} from 'vitest';
import {chromium} from 'playwright';
import {mkdtemp,rm} from 'node:fs/promises';
import {EventEmitter} from 'node:events';
import type {Page} from 'playwright';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Recorder} from '../src/recorder.js';
it('does not record sensitive page changes made during a manual pause',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'democast-recorder-'));const browser=await chromium.launch({headless:true,channel:'chromium'});
 try{
  const page=await browser.newPage({viewport:{width:320,height:240}});await page.setContent('<style>html,body{margin:0;width:100%;height:100%;background:rgb(0,200,0)}</style>');
  const recorder=new Recorder(page,dir);await recorder.init();await page.waitForTimeout(500);await recorder.pause();
  await page.evaluate(()=>{document.body.style.background='rgb(255,0,0)';});await page.waitForTimeout(500);
  await page.evaluate(()=>{document.body.style.background='rgb(0,0,255)';});await recorder.resume();await page.waitForTimeout(500);await recorder.finish();
  const rgb=execFileSync('ffmpeg',['-v','error','-i',join(dir,'recording.webm'),'-vf','scale=1:1:flags=area','-f','rawvideo','-pix_fmt','rgb24','pipe:1']);
  expect(rgb.length).toBeGreaterThan(0);
  expect(rgb[rgb.length-1]).toBeGreaterThan(150); // The restored blue page was actually captured.
  for(let i=0;i<rgb.length;i+=3)expect(rgb[i]>150&&rgb[i+1]<80&&rgb[i+2]<80).toBe(false);
 }finally{await browser.close();}
},30000);

it('preserves recording duration when the first browser frame arrives late',async()=>{
 const out=await mkdtemp(join(tmpdir(),'democast-late-frame-'));
 const session=new EventEmitter() as EventEmitter&{send:()=>Promise<void>};
 session.send=async()=>{};
 const page={context:()=>({newCDPSession:async()=>session})} as unknown as Page;
 const jpeg=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=32x32','-frames:v','1','-f','image2pipe','-vcodec','mjpeg','pipe:1']).toString('base64');
 try{
  const recorder=new Recorder(page,out);await recorder.init();
  await new Promise(r=>setTimeout(r,450));
  session.emit('Page.screencastFrame',{data:jpeg,sessionId:1});
  await new Promise(r=>setTimeout(r,100));
  await recorder.finish();
  const duration=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',join(out,'recording.webm')],{encoding:'utf8'}));
  expect(duration).toBeGreaterThanOrEqual(0.5);
  expect(Math.abs(duration-recorder.time())).toBeLessThan(0.15);
 }finally{await rm(out,{recursive:true,force:true});}
},10000);
