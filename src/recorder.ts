import type { CDPSession, Page } from 'playwright';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec=promisify(execFile);

// Chromium can initially report the outer window surface to screencast, even
// when innerWidth/innerHeight already reflect Playwright's emulated viewport.
// Commit a clean document before recording so the first JPEG has the right size.
export async function prepareRecordingPage(page:Page){
 await page.goto('about:blank');
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
}

/** Chromium screencast recorder whose capture can stop without closing the page. */
export class Recorder {
 private session!:CDPSession;private active=false;private startTime=0;private accumulated=0;private frames:{path:string;time:number}[]=[];private writes:Promise<void>=Promise.resolve();private dir:string;
 constructor(private page:Page,private out:string){this.dir=join(out,'.frames');}
 async init(){await mkdir(this.dir,{recursive:true});this.session=await this.page.context().newCDPSession(this.page);this.session.on('Page.screencastFrame',(event:{data:string;sessionId:number})=>{
  const capture=this.active;const time=this.time();void this.session.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
  if(!capture)return;const path=join(this.dir,`${String(this.frames.length).padStart(8,'0')}.jpg`);this.frames.push({path,time});const bytes=Buffer.from(event.data,'base64');this.writes=this.writes.then(()=>writeFile(path,bytes));
 });await this.resume();}
 time(){return (this.accumulated+(this.active?performance.now()-this.startTime:0))/1000;}
 async resume(){if(this.active)return;
  // Wait for the compositor to present the restored page. Discard the snapshot.
  if(this.accumulated>0)await this.session.send('Page.captureScreenshot',{format:'jpeg',fromSurface:true});
  this.startTime=performance.now();this.active=true;try{await this.session.send('Page.startScreencast',{format:'jpeg',quality:85,everyNthFrame:1});}catch(e){this.active=false;throw e;}}
 async pause(){if(!this.active)return;this.accumulated+=performance.now()-this.startTime;this.active=false;await this.session.send('Page.stopScreencast');await this.writes;}
 async finish(){await this.pause();await this.writes;if(!this.frames.length)throw Error('Browser produced no video frames');const end=this.time();const esc=(s:string)=>s.replace(/'/g,"'\\''");const lines:string[]=[];for(let i=0;i<this.frames.length;i++){const f=this.frames[i];const duration=Math.max(0.001,(this.frames[i+1]?.time??end)-(i===0?0:f.time));lines.push(`file '${esc(f.path)}'`,`duration ${duration.toFixed(6)}`);}lines.push(`file '${esc(this.frames.at(-1)!.path)}'`);const manifest=join(this.dir,'frames.txt');await writeFile(manifest,lines.join('\n')+'\n');await exec('ffmpeg',['-y','-f','concat','-safe','0','-i',manifest,'-vsync','vfr','-c:v','libvpx-vp9','-pix_fmt','yuv420p',join(this.out,'recording.webm')],{maxBuffer:5_000_000});await rm(this.dir,{recursive:true,force:true});}
}
