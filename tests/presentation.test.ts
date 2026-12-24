import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createServer,type Server} from 'node:http';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Plan,writePlan,confirmPlan} from '../src/schema.js';
import {run} from '../src/run.js';
import {renderRecording} from '../src/render.js';

// Real local tone files stand in for speech; no provider or network credentials.
vi.mock('../src/tts.js',()=>({synthesize:async(text:string,path:string)=>{
 const {execFileSync}=await import('node:child_process');
 execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=24000','-t',text.startsWith('Your audiobook')?'7.2':'1','-f','mp3',path]);
}}));

let server:Server,dir:string,url:string;
beforeAll(async()=>{
 dir=await mkdtemp(join(tmpdir(),'democast-presentation-'));
 vi.stubEnv('DEMOCAST_LOCK',join(dir,'run.lock'));
 server=createServer((_,res)=>{res.setHeader('content-type','text/html');res.end(`<!doctype html><style>body{margin:20px;background:rgb(230,230,230);font:20px sans-serif}button{font:inherit}</style><main><h1>Converter</h1><button onclick="this.disabled=true;setTimeout(()=>{document.querySelector('#ready').hidden=false;document.body.style.background='rgb(80,160,80)'},11000)">Convert</button><section id="ready" hidden><h2>Audio ready</h2><p>Your audiobook is ready to hear.</p><div style="height:1100px"></div><h2 id="downloads">Download MP3 or M4B audio files</h2><button onclick="document.body.dataset.downloaded='yes'">Download MP3</button><div style="height:300px"></div></section></main>`);});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));url=`http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async()=>{if(server)await new Promise<void>(r=>server.close(()=>r()));if(dir)await rm(dir,{recursive:true,force:true});vi.unstubAllEnvs();});

it('shortens a real conversion wait, defers result speech, scrolls related content, and restores full waiting offline',async()=>{
 const plan=Plan.parse({version:1,url,feature:'Demo',tts_provider:'openai',status:'draft',viewport:{width:640,height:480},steps:[
  {id:'open',action:'goto',url,narration:''},
  {id:'convert',action:'click',target:{role:'button',name:'Convert'},narration:'Start converting.'},
  {id:'ready',action:'assert_visible',target:{role:'heading',name:'Audio ready'},narration:'The result is ready.',timeoutMs:15000},
  {id:'describe',action:'assert_visible',target:{role:'heading',name:'Audio ready'},narration:'Your audiobook is ready to hear. Download MP3 or M4B audio files for offline listening.'}
 ]});
 const path=join(dir,'plan.json');await writePlan(path,plan);await confirmPlan(path);
 const result=await run({plan:path,out:join(dir,'short'),headless:true,cover_step:'ready'});
 const manifest=JSON.parse(await readFile(result.recording,'utf8'));
 const timeline=JSON.parse(await readFile(result.timeline,'utf8'));
 expect(result.editing.removed_wait_seconds).toBeGreaterThan(4);
 expect(timeline.cuts.every((c:any)=>c.step==='ready')).toBe(true);
 const ready=manifest.steps.find((s:any)=>s.id==='ready');
 expect(ready.narrationStart).toBe(ready.actionEnd);
 const resultTiming=timeline.steps.find((s:any)=>s.id==='ready');
 expect(resultTiming.narration_start).toBeGreaterThanOrEqual(resultTiming.output_action_end);
 const log=(await readFile(join(result.out,'run.log'),'utf8')).trim().split('\n').map(x=>JSON.parse(x));
 expect(log.some(x=>x.event==='visual_cue_done'&&x.id==='describe'&&x.source==='automatic'&&x.target.css==='#downloads')).toBe(true);
 const cover=execFileSync('ffmpeg',['-v','error','-i',result.cover!,'-vf','scale=1:1:flags=area','-f','rawvideo','-pix_fmt','rgb24','pipe:1']);
 expect(cover[1]).toBeGreaterThan(cover[0]+20);
 const before=(await stat(join(result.out,'recording.webm'))).size;
 const restored=await renderRecording({run:result.out,out:join(dir,'full'),wait_mode:'full'});
 expect(restored.editing.removed_wait_seconds).toBe(0);
 expect(restored.editing.output_duration-result.editing.output_duration).toBeCloseTo(result.editing.removed_wait_seconds,0);
 expect((await stat(join(result.out,'recording.webm'))).size).toBe(before);
 expect(await readFile(result.srt,'utf8')).toContain('Your audiobook');
 for(const file of [result.video,result.subtitled,result.cover,restored.video])expect((await stat(file!)).size).toBeGreaterThan(0);
},90000);
