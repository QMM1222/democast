import {expect,it} from 'vitest';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {renderRecording} from '../src/render.js';

it('refreshes hard subtitles between speech clips even when the page has no new frames',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'democast-sparse-captions-'));
 const ff=(args:string[])=>execFileSync('ffmpeg',['-v','error','-y',...args]);
 try{
  ff(['-f','lavfi','-i','color=black:s=320x240','-frames:v','1',join(dir,'frame.jpg')]);
  await writeFile(join(dir,'frames.txt'),"file 'frame.jpg'\nduration 6\nfile 'frame.jpg'\n");
  ff(['-f','concat','-safe','0','-i',join(dir,'frames.txt'),'-vsync','vfr','-c:v','libvpx-vp9',join(dir,'recording.webm')]);
  for(let i=1;i<=2;i++)ff(['-f','lavfi','-i','sine=frequency=440:sample_rate=24000','-t','1','-f','mp3',join(dir,`narration-${i}.audio`)]);
  const steps=[0.5,3.5].map((start,i)=>({id:`s${i}`,action:'wait',start:Math.max(0,start-0.5),actionStart:start,actionEnd:start,end:start+1,narrationStart:start,audioDuration:1,text:i?'Second subtitle changes.':'First subtitle appears.'}));
  await writeFile(join(dir,'recording.json'),JSON.stringify({version:1,viewport:{width:320,height:240},audio:[1,2].map(i=>({file:`narration-${i}.audio`,duration:1})),steps}));
  const result=await renderRecording({run:dir,out:join(dir,'out'),wait_mode:'full'});
  const frame=(time:number)=>ff(['-ss',String(time),'-i',result.subtitled!,'-frames:v','1','-vf','crop=iw:80:0:160','-pix_fmt','gray','-f','rawvideo','pipe:1']);
  const first=frame(0.8),gap=frame(2.5),second=frame(3.8);
  expect([...first].filter(x=>x>128).length).toBeGreaterThan(50);
  expect([...gap].filter(x=>x>128).length).toBe(0);
  expect([...second].filter(x=>x>128).length).toBeGreaterThan(50);
  expect(first.equals(second)).toBe(false);
 }finally{await rm(dir,{recursive:true,force:true});}
},30000);
