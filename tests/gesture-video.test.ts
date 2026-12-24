import {it,expect} from 'vitest';
import {chromium} from 'playwright';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Recorder,prepareRecordingPage} from '../src/recorder.js';
import {act} from '../src/run.js';

it('records the pointer across a static surface and removes it on release',async()=>{
 const out=await mkdtemp(join(tmpdir(),'dc-pointer-'));
 const browser=await chromium.launch({channel:'chromium'});
 try{
  const p=await browser.newPage({viewport:{width:320,height:180}});
  await prepareRecordingPage(p);
  await p.setContent('<style>body{margin:0;background:#000}canvas{width:100vw;height:100vh}</style><canvas></canvas>');
  const recorder=new Recorder(p,out);
  await recorder.init();
  await act(p,{id:'cursor',narration:'',action:'drag',target:{css:'canvas'},from:{x:.15,y:.5},to:{x:.85,y:.5},durationMs:950},[],'.');
  await p.waitForTimeout(300);
  await recorder.finish();
  expect(execFileSync('ffprobe',['-v','error','-show_entries','stream=width,height','-of','csv=p=0',join(out,'recording.webm')],{encoding:'utf8'}).trim()).toBe('320,180');
  const pixels=execFileSync('ffmpeg',['-v','error','-i',join(out,'recording.webm'),'-vf','scale=160:90','-pix_fmt','gray','-f','rawvideo','pipe:1'],{maxBuffer:5000000});
  const centers:number[]=[];
  for(let start=0;start<pixels.length;start+=160*90){
   let sum=0,count=0;
   for(let i=0;i<160*90;i++)if(pixels[start+i]>140){sum+=i%160;count++}
   centers.push(count?sum/count:-1);
  }
  expect(centers.some(x=>x>0&&x<40)).toBe(true);
  expect(centers.some(x=>x>52&&x<108)).toBe(true);
  expect(centers.some(x=>x>120)).toBe(true);
  expect(centers.at(-1)).toBe(-1);
 }finally{await browser.close();await rm(out,{recursive:true,force:true})}
},20000);
