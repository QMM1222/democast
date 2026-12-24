import type { z } from 'zod';
import type { Presentation } from './schema.js';

export type Interval={start:number;end:number};
export type RecordedStep={id:string;action:string;start:number;actionStart:number;actionEnd:number;end:number;narrationStart:number;audioDuration:number;text:string};
export type Cut=Interval&{step:string;reason:'idle_wait'};
export type PresentationOptions=z.infer<typeof Presentation>;
const waitActions=new Set(['wait','assert_visible','assert_text']);

/** Cut only the idle middle of completed read-only waits. Never cut a narration. */
export function waitCuts(steps:RecordedStep[],options:PresentationOptions={},sourceDuration=Infinity):Cut[]{
  if(options.wait_mode==='full')return [];
  const threshold=(options.wait_threshold_ms??8000)/1000;
  const keep=(options.wait_keep_ms??3000)/1000;
  const speech=steps.filter(s=>s.audioDuration>0).map(s=>({start:s.narrationStart,end:s.narrationStart+s.audioDuration}));
  const cuts:Cut[]=[];
  for(const step of steps){
    if(!waitActions.has(step.action)||step.actionEnd-step.actionStart<=Math.max(threshold,keep))continue;
    let gaps:Interval[]=[{start:step.actionStart+keep/2,end:Math.min(sourceDuration,step.actionEnd-keep/2)}];
    for(const voice of speech)gaps=gaps.flatMap(g=>voice.end<=g.start||voice.start>=g.end?[g]:[
      ...(voice.start>g.start?[{start:g.start,end:voice.start}]:[]),
      ...(voice.end<g.end?[{start:voice.end,end:g.end}]:[])
    ]);
    for(const gap of gaps){
      // Edit on frame boundaries so accumulated rounding cannot shift the audio.
      const start=Math.ceil(gap.start*30)/30,end=Math.floor(gap.end*30)/30;
      if(end-start>=1)cuts.push({start,end,step:step.id,reason:'idle_wait'});
    }
  }
  return cuts.sort((a,b)=>a.start-b.start);
}

export function outputTime(time:number,cuts:Interval[]){
  return time-cuts.reduce((sum,cut)=>sum+Math.max(0,Math.min(time,cut.end)-cut.start),0);
}

export function retainedSegments(duration:number,cuts:Interval[]):Interval[]{
  let cursor=0;const result:Interval[]=[];
  for(const cut of cuts){if(cut.start>cursor)result.push({start:cursor,end:cut.start});cursor=cut.end;}
  if(cursor<duration)result.push({start:cursor,end:duration});
  return result;
}
