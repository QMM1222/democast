import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile, writeFile,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {z} from 'zod';

const exec=promisify(execFile);
const Job=z.object({
 viewport:z.object({width:z.number(),height:z.number()}),
 subtitles:z.enum(['hard','none','both']),cover:z.boolean(),
 wait_mode:z.enum(['auto','full']),source_duration:z.number().positive(),removed_wait_seconds:z.number().nonnegative(),
 fingerprints:z.record(z.string(),z.string()).optional(),
 srtHash:z.string(),vttHash:z.string(),fontWarning:z.boolean().optional(),
 steps:z.array(z.object({id:z.string(),action:z.string(),output_start:z.number(),output_action_start:z.number(),output_action_end:z.number(),narration_start:z.number(),narration_end:z.number()})).min(1)
});
export const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
export async function fingerprint(file:string){
 const hash=createHash('sha256');
 for await(const chunk of createReadStream(file))hash.update(chunk);
 return hash.digest('hex');
}
type Issue={code:string;level:'error'|'review';detail:string;repairable:boolean};
type Frame={blank:boolean;changed:boolean};
const fps=5, pixels=96*54;
export function frames(data:Buffer){
 const result:Frame[]=[];
 for(let offset=0;offset+pixels<=data.length;offset+=pixels){
  let dark=0,white=0,delta=0;
  for(let j=offset;j<offset+pixels;j++){
   if(data[j]<9)dark++;
   if(data[j]>246)white++;
   if(offset&&Math.abs(data[j]-data[j-pixels])>12)delta++;
  }
  result.push({blank:Math.max(dark,white)>pixels*.995,changed:delta>=2});
 }
 return result;
}
function longest(data:Frame[],match:(f:Frame)=>boolean){
 let count=0,max=0;
 for(const f of data){count=match(f)?count+1:0;max=Math.max(count,max)}
 return max/fps;
}
async function bytes(file:string,args:string[]){
 return (await exec('ffmpeg',['-v','error','-xerror','-nostdin','-i',file,...args,'pipe:1'],{encoding:'buffer',maxBuffer:128*1024*1024})).stdout;
}
async function probe(path:string){
 const {stdout}=await exec('ffprobe',['-v','error','-of','json','-show_streams','-show_format',path]);
 const info=JSON.parse(stdout);
 return {video:info.streams.find((s:any)=>s.codec_type==='video'),audio:info.streams.find((s:any)=>s.codec_type==='audio')};
}
export async function checkQuality(directory:string){
 const out=resolve(directory),file=(name:string)=>join(out,name);
 const parsed=Job.safeParse(JSON.parse(await readFile(file('timeline.json'),'utf8')));
 if(!parsed.success)throw Error('Incomplete or older timeline. Use democast render --run <source> --out <new directory> and verify that output.');
 const job=parsed.data;
 const issues:Issue[]=[],metrics:Record<string,unknown>={};
 const error=(code:string,detail:string,repairable=true)=>issues.push({code,detail,level:'error',repairable});
 const warn=(code:string,detail:string)=>issues.push({code,detail,level:'review',repairable:false});
 const expected=job.source_duration-job.removed_wait_seconds;
 const speech=job.steps.filter(s=>s.narration_end>s.narration_start);
 for(let i=1;i<speech.length;i++)if(speech[i].narration_start<speech[i-1].narration_end-.001)
  error('overlap','Overlapping narration at '+speech[i].id+'. Inspect the source timing.',false);
 const assertions=job.steps.filter(s=>s.action.startsWith('assert_')).map(s=>s.id);
 if(!assertions.length)warn('no_assertion','Add assert_text or assert_visible to verify the result. Inspect the final frame.');
 else if(job.steps.slice(job.steps.map(s=>s.action.startsWith('assert_')).lastIndexOf(true)+1).some(s=>!['wait','scroll'].includes(s.action)))warn('unverified_end','The final interaction has no subsequent assertion. Inspect the ending.');
 if(job.fontWarning)warn('font','FFmpeg could not resolve a subtitle glyph. Install a matching font and render again.');
 const names=job.subtitles==='both'?['output.mp4','output-subtitled.mp4']:[job.subtitles==='none'?'output.mp4':'output-subtitled.mp4'];
 let sheet:string|undefined;
 await rm(file('review.jpg'),{force:true});
 for(const name of names){
  try{
   const path=file(name),{video,audio}=await probe(path);
   if(job.fingerprints?.[name]&&job.fingerprints[name]!==await fingerprint(path))error('changed',name+' differs from the exported file. If intentional, keep the edit separate before repairing.');
   if(!video)throw Error('Video stream missing');
   const seconds=Number(video.duration);
   if(!Number.isFinite(seconds)||Math.abs(seconds-expected)>.25)error('duration',name+' differs from the edited timeline');
   if(video.width!==job.viewport.width||video.height!==job.viewport.height)error('size',name+' has the wrong dimensions');
   const samples=frames(await bytes(path,['-an','-vf','fps=5,scale=96:54:flags=area,format=gray','-f','rawvideo']));
   if(!samples.length||Math.abs(samples.length/fps-expected)>.45)error('truncated',name+' has incomplete decoded video');
   const blank=longest(samples,f=>f.blank),still=longest(samples,f=>!f.changed);
   if(samples.length&&samples.every(f=>f.blank))error('blank',name+' appears blank throughout. Inspect source video.',false);
   else if(blank>=2)warn('blank_interval',name+' contains '+blank+' seconds of near-black or near-white frames.');
   if(still>=8)warn('still',name+' contains '+still+' seconds with little motion. Review the hold.');
   if(name===names[0])for(const s of job.steps){
    if(s.output_action_end>seconds+.3||s.output_action_end<s.output_action_start)error('coverage','Check action '+s.id,false);
    if(s.action==='drag'&&s.output_action_end-s.output_action_start>.4&&
     !samples.slice(Math.floor(s.output_action_start*fps),Math.ceil(s.output_action_end*fps)).some(f=>f.changed))
     warn('motion','No visible movement detected for '+s.id+'. Inspect drag target.');
   }
   const levels:Record<string,number>=Object.create(null);
   if(speech.length&&!audio)error('no_audio',name+' is missing narration');
   if(audio){
    const pcm=await bytes(path,['-vn','-ar','8000','-ac','1','-f','s16le']);
    for(const s of speech){
     if(s.narration_end>seconds+.18||s.narration_end>pcm.length/16000+.18)error('sync',name+' cuts off '+s.id);
     const a=Math.round(s.narration_start*8000),b=Math.min(pcm.length/2,Math.round(s.narration_end*8000));
     let power=0;
     for(let i=a;i<b;i++)power+=pcm.readInt16LE(i*2)**2;
     levels[s.id]=Math.round(10*Math.log10(Math.max(1,power/Math.max(1,b-a))/32768**2));
     if(levels[s.id]<-60)error('silent',name+' has no audible narration at '+s.id);
    }
   }
   metrics[name]={seconds,width:video.width,height:video.height,blank,still,narrationDb:levels};
   if(name===names.at(-1)){
    try{
     await exec('ffmpeg',['-v','error','-y','-i',path,'-vf',
       'fps='+12/seconds+':round=near,scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2,tile=3x4','-frames:v','1',file('review.jpg')]);
     await readFile(file('review.jpg'));sheet=file('review.jpg');
    }catch{warn('evidence','Could not generate contact sheet. Inspect the video directly.')}
   }
  }catch{error('decode','Missing or undecodable '+name+'. Check FFmpeg, disk space and the raw capture.')}
 }
 for(const ext of ['srt','vtt'] as const){
  const text=await readFile(file('captions.'+ext)).catch(()=>undefined);
  if(!text||digest(text)!==job[ext==='srt'?'srtHash':'vttHash']||(speech.length&&!text.includes('-->')))
   error('captions','Missing or changed '+ext+' captions');
 }
 if(job.cover)try{if(!(await probe(file('cover.png'))).video)throw Error()}catch{error('cover','Missing cover image')}
 const status=issues.some(i=>i.level==='error')?'failed':issues.length?'review':'passed';
 const report={status,assertions,metrics,issues,sheet,path:file('quality.json'),repairable:issues.some(i=>i.level==='error'&&i.repairable),options:{wait_mode:job.wait_mode,subtitles:job.subtitles,cover:job.cover}};
 await writeFile(report.path,JSON.stringify(report,null,2)+'\n');
 return report;
}
