import {checkQuality,digest,fingerprint} from './quality.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { z } from 'zod';
import { Presentation } from './schema.js';
import { splitCaption } from './captions.js';
import { outputTime, retainedSegments, waitCuts } from './timeline.js';

const exec=promisify(execFile);
const seconds=z.number().finite().nonnegative();
export const RecordingManifest=z.object({
  version:z.literal(1),viewport:z.object({width:z.number().int().positive(),height:z.number().int().positive()}),
  presentation:Presentation.optional(),coverTime:seconds.optional(),
  audio:z.array(z.object({file:z.string().regex(/^(?:narration-\d+\.audio)?$/),duration:seconds})),
  steps:z.array(z.object({id:z.string(),action:z.string(),start:seconds,actionStart:seconds,actionEnd:seconds,end:seconds,narrationStart:seconds,audioDuration:seconds,text:z.string()})).min(1)
}).refine(m=>m.audio.length===m.steps.length,'Audio and recorded steps must align');
export type RecordingData=z.infer<typeof RecordingManifest>;
export type RenderInput={run:string;out?:string;wait_mode?:'auto'|'full';subtitles?:string;cover?:boolean};

function stamp(seconds:number,vtt=false){const n=Math.max(0,Math.round(seconds*1000));return `${String(Math.floor(n/3600000)).padStart(2,'0')}:${String(Math.floor(n/60000)%60).padStart(2,'0')}:${String(Math.floor(n/1000)%60).padStart(2,'0')}${vtt?'.':','}${String(n%1000).padStart(3,'0')}`;}
async function duration(file:string){const {stdout}=await exec('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file]);const value=Number(stdout.trim());if(!Number.isFinite(value)||value<=0)throw Error('Video duration is unavailable');return value;}

export async function extractCover(video:string,out:string,seconds:number){
  if(!Number.isFinite(seconds)||seconds<0)throw Error('Cover time must be a non-negative number of seconds');
  await access(video);if(resolve(video)===resolve(out))throw Error('Cover output must differ from the source video');
  if(seconds>=await duration(video))throw Error('Cover time must be before the end of the video');
  await mkdir(dirname(resolve(out)),{recursive:true});
  await exec('ffmpeg',['-v','error','-y','-ss',String(seconds),'-i',video,'-frames:v','1','-update','1',out],{maxBuffer:5_000_000});
  await access(out);
}

/** Rebuild outputs from local recording/audio only, without browser or API calls. */
async function exportMedia(input:RenderInput){
  const choice=input.subtitles||'both';
  if(!['both','hard','none'].includes(choice))throw Error('Invalid subtitles choice');
  if(input.wait_mode&&!['auto','full'].includes(input.wait_mode))throw Error('Invalid wait mode');
  const source=resolve(input.run),out=resolve(input.out||join(source,'rendered'));
  let data:string;try{data=await readFile(join(source,'recording.json'),'utf8');}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')throw Error('recording.json is missing. Re-render requires a recording made with timeline metadata; older run logs cannot safely reconstruct it.');throw error;}
  const manifest=RecordingManifest.parse(JSON.parse(data));
  const raw=join(source,'recording.webm'),sourceDuration=await duration(raw);
  const options={...manifest.presentation,...(input.wait_mode?{wait_mode:input.wait_mode}:{})};
  const cuts=waitCuts(manifest.steps,options,sourceDuration);
  const segments=retainedSegments(sourceDuration,cuts);
  const mapped=manifest.steps.map(s=>({...s,start:outputTime(s.narrationStart,cuts),end:outputTime(s.narrationStart,cuts)+s.audioDuration}));
  // Older captures can start the next line a few milliseconds early.
  let speechEnd=0;
  for(const step of mapped){
    if(!step.audioDuration)continue;
    if(step.start<speechEnd && speechEnd-step.start<.05){
      step.start=speechEnd;
      step.end=step.start+step.audioDuration;
    }
    speechEnd=step.end;
  }
  const entries=mapped.flatMap(s=>splitCaption({start:s.start,end:s.end,text:s.text}));
  await mkdir(out,{recursive:true});
  const srt=join(out,'captions.srt'),vtt=join(out,'captions.vtt');
  await writeFile(srt,entries.map((t,i)=>`${i+1}\n${stamp(t.start)} --> ${stamp(t.end)}\n${t.text}\n`).join('\n'));
  await writeFile(vtt,'WEBVTT\n\n'+entries.map(t=>`${stamp(t.start,true)} --> ${stamp(t.end,true)}\n${t.text}\n`).join('\n'));
  const args=['-y','-i',raw];
  for(const a of manifest.audio)if(a.file){const file=join(source,a.file);await access(file);args.push('-i',file);}
  const filters:string[]=[];
  // Resample BEFORE trimming: static screencast frames must exist at edit points.
  const base=`[0:v]fps=30,scale=${manifest.viewport.width}:${manifest.viewport.height}`;
  if(segments.length===1)filters.push(`${base},setpts=PTS-STARTPTS[vout]`);
  else{
    filters.push(`${base},split=${segments.length}${segments.map((_,i)=>`[vin${i}]`).join('')}`);
    segments.forEach((s,i)=>filters.push(`[vin${i}]trim=start=${s.start}:end=${s.end},setpts=PTS-STARTPTS[v${i}]`));
    filters.push(`${segments.map((_,i)=>`[v${i}]`).join('')}concat=n=${segments.length}:v=1:a=0[vout]`);
  }
  let audioIndex=0;
  manifest.audio.forEach((a,i)=>{if(a.file){audioIndex++;filters.push(`[${audioIndex}:a]adelay=${Math.round(mapped[i].start*1000)}:all=1[a${audioIndex}]`);}});
  if(audioIndex)filters.push(`${Array.from({length:audioIndex},(_,i)=>`[a${i+1}]`).join('')}amix=inputs=${audioIndex}:duration=longest:normalize=0[aout]`);
  args.push('-filter_complex',filters.join(';'),'-map','[vout]');
  if(audioIndex)args.push('-map','[aout]','-c:a','aac');
  const video=join(out,'output.mp4');
  args.push('-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',video);
  await exec('ffmpeg',args,{maxBuffer:5_000_000});
  let cover:string|undefined;
  if(manifest.coverTime!==undefined&&input.cover!==false){cover=join(out,'cover.png');await extractCover(video,cover,outputTime(manifest.coverTime,cuts));}
  let fontWarning=false;
  const subtitled=join(out,'output-subtitled.mp4');
  if(choice!=='none'){
    if(!entries.length)await copyFile(video,subtitled);
    else{
      const safe=srt.replace(/\\/g,'\\\\').replace(/:/g,'\\:').replace(/'/g,"'\\''");
      // libass on macOS may fall back to Helvetica for Chinese and render empty boxes.
      const font=process.platform==='darwin' && entries.some(e=>/\p{Script=Han}/u.test(e.text))
        ? ":force_style='FontName=Heiti SC'" : '';
      const burn=await exec('ffmpeg',['-y','-i',video,'-vf',`fps=30,subtitles='${safe}'${font}`,'-c:a','copy','-movflags','+faststart',subtitled],{maxBuffer:5_000_000});
      fontWarning=/failed to find any fallback with glyph/i.test(burn.stderr);
    }
  }
  const outputDuration=await duration(video);
  const timeline=join(out,'timeline.json');
  const editing={source_duration:sourceDuration,output_duration:outputDuration,removed_wait_seconds:cuts.reduce((sum,c)=>sum+c.end-c.start,0)};
  const fingerprints:Record<string,string>={};
  if(choice!=='hard')fingerprints['output.mp4']=await fingerprint(video);
  if(choice!=='none')fingerprints['output-subtitled.mp4']=await fingerprint(subtitled);
  await writeFile(timeline,JSON.stringify({version:1,fingerprints,viewport:manifest.viewport,subtitles:choice,cover:Boolean(cover),fontWarning,
    srtHash:digest(await readFile(srt)),vttHash:digest(await readFile(vtt)),source_recording:raw,wait_mode:options.wait_mode||'auto',...editing,cuts,segments,steps:manifest.steps.map((s,i)=>({id:s.id,action:s.action,output_action_start:outputTime(s.actionStart,cuts),source_start:s.start,source_action_end:s.actionEnd,output_start:outputTime(s.start,cuts),output_action_end:outputTime(s.actionEnd,cuts),narration_start:mapped[i].start,narration_end:mapped[i].end}))},null,2)+'\n');
  if(choice==='hard')await rm(video);
  return {out,video:choice==='hard'?undefined:video,subtitled:choice==='none'?undefined:subtitled,srt,vtt,cover,timeline,editing};
}

// A single local re-export may repair an output. Never revisit the website,
// request speech or repeat a user action as part of quality control.
export async function renderRecording(input:RenderInput){
 let rendered=await exportMedia(input);
 let quality=await checkQuality(rendered.out);
 if(quality.repairable){
  await writeFile(join(rendered.out,'quality-before-repair.json'),JSON.stringify(quality,null,2));
  rendered=await exportMedia(input);
  quality=await checkQuality(rendered.out);
 }
 return {...rendered,quality};
}

export async function verifyExport(out:string,repairFrom?:string){
 const first=await checkQuality(out);
 if(!repairFrom||!first.repairable)return first;
 const meta=JSON.parse(await readFile(resolve(out,'timeline.json'),'utf8'));
 if(resolve(repairFrom,'recording.webm')!==meta.source_recording)throw Error('Repair requires the matching original recording directory');
 await writeFile(resolve(out,'quality-before-repair.json'),JSON.stringify(first,null,2));
 await exportMedia({run:repairFrom,out,...first.options});
 return checkQuality(out);
}
