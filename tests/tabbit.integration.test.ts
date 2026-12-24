import {it,expect} from 'vitest';
import {mkdtemp,stat} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TabbitSession} from '../src/tabbit.js';
import {focusVisual,inferVisuals,visualCandidates} from '../src/motion.js';

it.skipIf(process.env.DEMOCAST_TEST_TABBIT!=='1')('captures a task-owned Tabbit page without recording paused content',async()=>{
 const out=await mkdtemp(join(tmpdir(),'democast-tabbit-test-'));const session=await TabbitSession.create(out);
 try{
  await session.init({width:320,height:240});
  await session.act({id:'1',action:'goto',url:'data:text/html,<style>html,body{margin:0;width:100%;height:100%;background:rgb(0,200,0)}</style>',narration:''},[],out);
  await new Promise(r=>setTimeout(r,500));await session.pause();
  await session.node("await page.evaluate(()=>document.body.style.background='rgb(255,0,0)');await page.waitForTimeout(400);await page.evaluate(()=>document.body.style.background='rgb(0,0,255)');return true;");
  await session.resume();await new Promise(r=>setTimeout(r,500));await session.finishVideo();
  const path=join(out,'recording.webm');expect((await stat(path)).size).toBeGreaterThan(0);
  const rgb=execFileSync('ffmpeg',['-v','error','-i',path,'-vf','scale=1:1:flags=area','-f','rawvideo','-pix_fmt','rgb24','pipe:1']);
  expect(rgb.length).toBeGreaterThan(0);
  expect(rgb[rgb.length-1]).toBeGreaterThan(150); // The restored blue page was actually captured.
  for(let i=0;i<rgb.length;i+=3)expect(rgb[i]>150&&rgb[i+1]<80&&rgb[i+2]<80).toBe(false);
 }finally{await session.node('await page.close();return true;').catch(()=>{});await session.close();}
},30000);

it.skipIf(process.env.DEMOCAST_TEST_TABBIT!=='1')('focuses narration-related content through the Tabbit backend without clicking',async()=>{
 const out=await mkdtemp(join(tmpdir(),'democast-tabbit-motion-'));const session=await TabbitSession.create(out);
 try{
  await session.open({width:640,height:480});
  await session.node(`await page.goto('data:text/html,<main><h1>Audio ready</h1><div style="height:1200px"></div><h2 id="downloads">Download MP3 or M4B audio files</h2><button>Download</button></main>');return true;`);
  const candidates=await visualCandidates(undefined,session);
  const cues=inferVisuals('You can download MP3 or M4B audio files for offline listening.',9,candidates);
  expect(cues[0].target.css).toBe('#downloads');
  expect((await focusVisual(undefined,session,cues[0].target)).status).toBe('scrolled');
  expect((await focusVisual(undefined,session,cues[0].target)).status).toBe('already_visible');
  await new Promise(r=>setTimeout(r,800));
  expect(await session.node('return page.evaluate(()=>window.scrollY);')).toBeGreaterThan(500);
  await session.node(`await page.setContent('<main><span id="ack">Acknowledgments</span></main>');return true;`);
  const short=inferVisuals('You can select the chapters and sections to include. Let us add the acknowledgments.',7,await visualCandidates(undefined,session),4,{text:'Acknowledgments'});
  expect(short[0].target.css).toBe('#ack');
  expect((await focusVisual(undefined,session,short[0].target)).status).toBe('already_visible');
 }finally{await session.node('await page.close();return true;').catch(()=>{});await session.close();}
},30000);

it.skipIf(process.env.DEMOCAST_TEST_TABBIT!=='1')('runs shared mouse and touch gestures in Tabbit',async()=>{
 const out=await mkdtemp(join(tmpdir(),'democast-tabbit-gesture-'));
 const session=await TabbitSession.create(out);
 try{
  await session.open({width:640,height:480});
  await session.node(`await page.setContent('<canvas style="touch-action:none"></canvas>');
    await page.evaluate(()=>{window.ends=[];addEventListener('pointerup',e=>ends.push(e.pointerType))});return true;`);
  for(const input of ['mouse','touch'] as const)
    await session.act({action:'drag',id:input,target:{css:'canvas'},from:{x:.2,y:.5},to:{x:.8,y:.5},input,durationMs:300,narration:''},[],out);
  expect(await session.node('return page.evaluate(()=>window.ends)')).toEqual(['mouse','touch']);
 }finally{await session.node('await page.close();return true;').catch(()=>{});await session.close()}
},30000);
