import { z } from 'zod';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const target = z.object({role:z.string().optional(),name:z.string().optional(),text:z.string().optional(),css:z.string().optional(),placeholder:z.string().optional()});
export const VisualCue = z.object({at:z.number().min(0).max(1),target});
export const Presentation = z.object({wait_mode:z.enum(['auto','full']).optional(),wait_threshold_ms:z.number().min(1000).optional(),wait_keep_ms:z.number().min(1000).optional(),motion:z.enum(['auto','off']).optional(),motion_interval_ms:z.number().min(2000).optional()});
const coordinate = z.number().finite().nonnegative();
const point = z.object({
  target: target.strict().optional(),
  unit: z.enum(['relative','px']).optional(),
  x: coordinate.optional(), y: coordinate.optional()
}).strict().superRefine((p,ctx)=>{
  if((p.x===undefined)!==(p.y===undefined) || (p.unit==='px' && (p.target || p.x===undefined)))
    ctx.addIssue({code:'custom',message:'Supply both x and y. Viewport px requires coordinates without a point target.'});
  if(p.unit!=='px' && ((p.x??0)>1 || (p.y??0)>1))
    ctx.addIssue({code:'custom',message:'Relative coordinates must be in [0,1]'});
});
const gesture = {
  from: point.optional(), to: point.optional(), position: point.optional(),
  speedPxPerSec:z.number().finite().positive().optional(),
  durationMs:z.number().int().min(1).max(120000).optional(),
  easing:z.enum(['linear','ease-in','ease-out','ease-in-out']).optional(),
  input:z.enum(['mouse','touch']).optional(), pointer:z.boolean().optional()
};
export const StepFields = z.object({id:z.string().min(1),action:z.enum(['goto','click','drag','select','check','uncheck','fill','type','upload','press','scroll','wait','assert_visible','assert_text','manual']),url:z.string().optional(),target:target.optional(),value:z.string().optional(),asset:z.string().optional(),narration:z.string().default(''),timeoutMs:z.number().positive().optional(),note:z.string().optional(),delayMs:z.number().nonnegative().optional(),narration_timing:z.enum(['with_action','after_action']).optional(),visual_cues:z.array(VisualCue).max(8).optional(),...gesture});
export const Step = StepFields.superRefine((s,ctx)=>{
  const error=(message:string)=>ctx.addIssue({code:'custom',message});
  if(s.durationMs && s.speedPxPerSec) error('Specify durationMs or speedPxPerSec, not both');
  if(s.action==='drag'){
    if(!s.from || !s.to || s.position) error('drag requires from and to, without position');
  }else if(s.from || s.to || s.easing || s.speedPxPerSec || s.durationMs!==undefined) error('Only drag accepts from, to, durationMs, speedPxPerSec or easing');
  if(s.action!=='drag' && s.action!=='click' && (s.input || s.pointer!==undefined || s.position))
    error('Pointer options require click or drag');
  if(s.action==='click' && (s.position || s.input || s.pointer!==undefined) && !s.position && !s.target)
    error('click requires target or position');
  for(const p of [s.from,s.to,s.position]){
    if(!p || p.unit==='px') continue;
    const t=p.target??s.target;
    if(!t || ![t.role,t.text,t.css,t.placeholder].some(Boolean)) error('Relative point needs an element target');
  }
});
export const Plan = z.object({version:z.literal(1),url:z.string().url(),feature:z.string().min(1),copy_points:z.array(z.string()).default([]),assets:z.array(z.object({path:z.string(),kind:z.string().default('upload'),label:z.string().optional()})).default([]),language:z.string().default('en'),viewport:z.object({width:z.number().int().positive(),height:z.number().int().positive()}),tts_provider:z.string().optional(),tts_voice:z.string().optional(),tts_model:z.string().optional(),status:z.enum(['draft','confirmed']),confirmation_hash:z.string().optional(),requires_manual_intervention:z.boolean().optional(),warnings:z.array(z.string()).optional(),files_used:z.array(z.string()).default([]),narration_draft:z.string().optional(),steps:z.array(Step).min(1),provider:z.string().optional(),model:z.string().optional(),presentation:Presentation.optional()});
export type PlanType=z.infer<typeof Plan>; export type StepType=z.infer<typeof Step>;
function canonical(value:unknown):string { if(Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; if(value && typeof value==='object') return `{${Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`; return JSON.stringify(value); }
export function hashPlan(plan:PlanType){const {status,confirmation_hash,...content}=plan; return createHash('sha256').update(canonical(content)).digest('hex');}
export async function readPlan(path:string){return Plan.parse(JSON.parse(await readFile(path,'utf8')));}
export async function writePlan(path:string,plan:PlanType){await writeFile(path,JSON.stringify(plan,null,2)+'\n');}
export async function confirmPlan(path:string,expected?:string){const p=await readPlan(path);if(expected!==undefined&&hashPlan(p)!==expected)throw Error('Plan changed since review');p.status='confirmed';p.confirmation_hash=hashPlan(p);await writePlan(path,p);return p;}
export function assertConfirmed(p:PlanType){if(p.status!=='confirmed'||!p.confirmation_hash||p.confirmation_hash!==hashPlan(p)) throw new Error('Plan is unconfirmed or has changed. Review it and run democast plan --confirm --plan <path>.');}
