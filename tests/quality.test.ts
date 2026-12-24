import {expect,it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {renderRecording,verifyExport} from '../src/render.js';
import {checkQuality,frames} from '../src/quality.js';
import {speakLocal,voices,chooseVoice} from '../src/local-voice.js';

it('detects near-black, white, static and changing frames',()=>{
 const sample=frames(Buffer.concat([0,255,120,120].map(n=>Buffer.alloc(96*54,n))));
 expect(sample.map(x=>x.blank)).toEqual([true,true,false,false]);
 expect(sample.map(x=>x.changed)).toEqual([false,true,true,false]);
});
it('checks exports, reports defects and repairs without a browser or provider',async()=>{
 const run=await mkdtemp(join(tmpdir(),'dc-verify-')),out=join(run,'out');
 const ff=(...args:string[])=>execFileSync('ffmpeg',['-y','-v','error',...args]);
 try{
  ff('-f','lavfi','-i','testsrc2=s=320x240:r=20:d=2','-c:v','libvpx-vp9',join(run,'recording.webm'));
  const manifest={version:1,viewport:{width:320,height:240},audio:[{file:'',duration:0}],steps:[{id:'check',action:'assert_visible',start:0,actionStart:0,actionEnd:.5,end:2,narrationStart:0,audioDuration:0,text:''}]};
  await writeFile(join(run,'recording.json'),JSON.stringify(manifest));
  const result=await renderRecording({run,out});
  expect(result.quality.status).toBe('passed');
  expect((await readFile(result.quality.sheet!)).length).toBeGreaterThan(0);
  const original=await readFile(join(run,'recording.webm'));
  await writeFile(result.video!,'bad');await rm(result.vtt);
  let report=await checkQuality(out);
  expect(report.status).toBe('failed');
  expect(report.issues.map(i=>i.code)).toEqual(expect.arrayContaining(['decode','captions']));
  await expect(verifyExport(out,join(run,'wrong'))).rejects.toThrow(/matching/);
  expect((await verifyExport(out,run)).status).toBe('passed');
  expect((await readFile(join(run,'recording.webm'))).equals(original)).toBe(true);
  const timeline=JSON.parse(await readFile(result.timeline,'utf8'));
  timeline.steps[0].narration_end=1;
  await writeFile(result.timeline,JSON.stringify(timeline));
  ff('-f','lavfi','-i','color=white:s=160x120:r=20:d=2','-f','lavfi','-i','anullsrc=duration=2','-c:v','libx264','-c:a','aac',result.video!);
  report=await checkQuality(out);
  expect(report.issues.map(i=>i.code)).toEqual(expect.arrayContaining(['size','blank','silent','no_audio']));
  timeline.steps[0].narration_end=4;timeline.steps[0].output_action_end=5;
  await writeFile(result.timeline,JSON.stringify(timeline));
  expect((await checkQuality(out)).issues.map(i=>i.code)).toEqual(expect.arrayContaining(['sync','coverage']));
  for(const subtitles of ['none','hard']){
   const r=await renderRecording({run,out:join(run,subtitles),subtitles});
   expect(r.quality.status).toBe('passed');expect(Boolean(r.video)).toBe(subtitles==='none');
  }
 }finally{await rm(run,{recursive:true,force:true})}
},45000);

it.runIf(process.platform==='darwin'||process.env.DEMOCAST_TEST_VOICE==='1')('exports local narration without keys and checks the voice interval',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dc-local-'));
 try{
  const file='narration-1.audio';
  await speakLocal('A local voice test.',join(dir,file),chooseVoice(voices(),'en'));
  const duration=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',join(dir,file)]));
  expect(duration).toBeGreaterThan(.1);
  const end=duration+1;
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=20:d='+end,'-c:v','libvpx-vp9',join(dir,'recording.webm')]);
  await writeFile(join(dir,'recording.json'),JSON.stringify({version:1,viewport:{width:320,height:240},audio:[{file,duration}],steps:[{id:'show',action:'assert_text',start:0,actionStart:0,actionEnd:.1,end,narrationStart:.2,audioDuration:duration,text:'A local voice test.'}]}));
  expect((await renderRecording({run:dir})).quality.status).toBe('passed');
 }finally{await rm(dir,{recursive:true,force:true})}
},30000);

it('aligns sub-frame overlaps in older recordings without hiding longer conflicts',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dc-overlap-'));
 try{
  const steps=[0,.998].map((start,i)=>({id:'clip'+i,action:'assert_text',start,actionStart:start,actionEnd:start,end:start+1,narrationStart:start,audioDuration:1,text:'Line '+i}));
  const audio=steps.map((_,i)=>({file:'narration-'+(i+1)+'.audio',duration:1}));
  const save=()=>writeFile(join(dir,'recording.json'),JSON.stringify({version:1,viewport:{width:320,height:240},audio,steps}));
  await save();
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=20:d=3','-c:v','libvpx-vp9',join(dir,'recording.webm')]);
  for(const a of audio)execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','anoisesrc=d=1:a=0.1','-f','wav',join(dir,a.file)]);
  const opts={run:dir,subtitles:'none'};
  const first=await renderRecording(opts);
  expect(first.quality.status).toBe('passed');
  expect(await readFile(first.srt,'utf8')).toContain('00:00:01,000 --> 00:00:02,000');
  steps[1].narrationStart=.7;await save();
  const second=await renderRecording(opts);
  expect(second.quality.issues.some(i=>i.code==='overlap')).toBe(true);
  expect(second.quality.status).toBe('failed');
 }finally{await rm(dir,{recursive:true,force:true})}
},30000);
