import {tmpdir} from 'node:os';
import {chooseVoice,voices} from './local-voice.js';
import { gesture } from './gesture.js';
import { chromium, type Page } from 'playwright';
import { mkdir, open, rm, writeFile, copyFile, access } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { assertConfirmed, readPlan, type StepType } from './schema.js';
import { synthesize } from './tts.js';
import { RecordingManifest, renderRecording } from './render.js';
export { extractCover } from './render.js';
import { focusVisual, inferVisuals, visualCandidates, type ScheduledVisual } from './motion.js';
import type { RecordedStep } from './timeline.js';
import { Recorder, prepareRecordingPage } from './recorder.js';
import { TabbitSession } from './tabbit.js';
import { manualReason } from './explore.js';
const exec=promisify(execFile);
type RunInput={plan:string;out?:string;language?:string;viewport?:string;tts_provider?:string;tts_voice?:string;tts_model?:string;headless?:boolean;subtitles?:string;cover_step?:string;wait_mode?:'auto'|'full';browser?:'playwright'|'tabbit';on_manual?:(page:Page|undefined,reason:string)=>Promise<boolean>};
function locator(page:Page,t:StepType['target']){if(!t)throw Error('Step requires target');if(t.role)return page.getByRole(t.role as any,{name:t.name,exact:true});if(t.placeholder)return page.getByPlaceholder(t.placeholder,{exact:true});if(t.text)return page.getByText(t.text,{exact:true});if(t.css)return page.locator(t.css);throw Error('Invalid target');}
export async function act(page:Page,s:StepType,assets:{path:string;label?:string}[],base:string){const timeout=s.timeoutMs||15000;if(s.action==='drag'||(s.action==='click'&&(s.position||s.input||s.pointer)))return gesture(page,s);switch(s.action){case 'goto': await page.goto(s.url!,{waitUntil:'domcontentloaded',timeout});break;case 'click':await locator(page,s.target).click({timeout});break;case 'select':await locator(page,s.target).selectOption({label:s.value||''},{timeout});break;case 'check':await locator(page,s.target).check({timeout});break;case 'uncheck':await locator(page,s.target).uncheck({timeout});break;case 'fill':case 'type':await locator(page,s.target).fill(s.value||'',{timeout});break;case 'press':await locator(page,s.target).press(s.value||'Enter',{timeout});break;case 'upload':{const asset=s.asset?assets.find(a=>a.label===s.asset||a.path===s.asset):undefined;const path=asset?.path||s.value;if(!path)throw Error('Upload file missing');const loc=locator(page,s.target);if(await loc.evaluate(e=>e.tagName==='INPUT'))await loc.setInputFiles(resolve(base,path),{timeout});else {const inputs=page.locator('input[type=file]');if(await inputs.count()===1)await inputs.setInputFiles(resolve(base,path),{timeout});else{const [chooser]=await Promise.all([page.waitForEvent('filechooser',{timeout}),loc.click({timeout})]);await chooser.setFiles(resolve(base,path));}}break;}case 'scroll':await page.mouse.wheel(0,Number(s.value||600));break;case 'wait':await page.waitForTimeout(Number(s.value||1500));break;case 'assert_visible':{const target=locator(page,s.target);await target.waitFor({state:'visible',timeout});await target.scrollIntoViewIfNeeded({timeout});break;}case 'assert_text':{const actual=await locator(page,s.target).innerText({timeout});if(!actual.includes(s.value||''))throw Error('Expected text not found');break;}}}
export async function runStepWithRetry(page: Page, step: StepType, assets: {path:string;label?:string}[], base: string, log: (entry: object) => void, retries = 2) {
  // Never repeat an operation that might have caused a side effect.
  const safe = new Set(['assert_visible', 'assert_text']);
  const attempts = safe.has(step.action) ? retries + 1 : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try { await act(page, step, assets, base); return; }
    catch (error) {
      log({event:'step_attempt_failed', id:step.id, attempt, error:String(error)});
      if (attempt === attempts) throw error;
      await page.waitForTimeout(500);
    }
  }
}

async function waitUntil(clock:{time:()=>number},time:number){
 // Timers truncate fractional milliseconds. Do not start a second narration early.
 for(let left=time-clock.time();left>0;left=time-clock.time()){
  await new Promise(r=>setTimeout(r,Math.ceil(left*1000)));
 }
}

export async function run(input:RunInput){
 const planPath=resolve(input.plan);const p=await readPlan(planPath);assertConfirmed(p);
 if(input.subtitles&&!['both','hard','none'].includes(input.subtitles))throw Error('Invalid subtitles choice');
 if(input.wait_mode&&!['auto','full'].includes(input.wait_mode))throw Error('Invalid wait mode');
 if(input.cover_step){const matches=p.steps.filter(s=>s.id===input.cover_step);if(matches.length!==1||matches[0].action==='manual')throw Error('Cover step must identify exactly one non-manual step in the confirmed plan.');}
 const manualSteps=p.steps.filter(s=>s.action==='manual');
 if(p.requires_manual_intervention&&!manualSteps.length)throw Error('Plan requires manual intervention but has no manual step; edit and reconfirm.');
 if(manualSteps.length&&!input.on_manual)throw Error('Manual steps require an interactive terminal and visible browser.');
 if(manualSteps.length&&input.headless)throw Error('Manual steps require a visible browser.');
 if(input.browser&&!['playwright','tabbit'].includes(input.browser))throw Error('Unsupported browser');
 if(input.browser==='tabbit'&&input.headless)throw Error('Tabbit uses the existing visible browser and cannot run headless.');
 if(manualSteps.some(s=>s.narration.trim()))throw Error('Manual steps must not contain narration.');
 for(const [key,value] of Object.entries({language:input.language,tts_provider:input.tts_provider,tts_voice:input.tts_voice,tts_model:input.tts_model}))if(value!==undefined&&value!==(p as any)[key])throw Error(`${key} differs from confirmed plan; edit and reconfirm`);
 if(input.viewport&&input.viewport!==`${p.viewport.width}x${p.viewport.height}`)throw Error('Viewport differs from confirmed plan; edit and reconfirm');
 const out=resolve(input.out||dirname(planPath));await mkdir(out,{recursive:true});const lock=resolve(process.env.DEMOCAST_LOCK||join(process.platform==='win32'?tmpdir():'/tmp','democast-run.lock'));let handle;try{handle=await open(lock,'wx');}catch{throw Error(`Another run may be active: ${lock}`);}await handle.writeFile(String(process.pid));
 let browser:any;let page:Page|undefined;let recorder:Recorder|undefined;let tabbit:TabbitSession|undefined;let sensitive=false;let failed=false;const logs:string[]=[];
 const log=(entry:object)=>logs.push(JSON.stringify(entry));
 try{
  const localVoice=(p.tts_provider??'local')==='local'&&p.steps.some(s=>s.narration.trim())?chooseVoice(voices(),p.language,p.tts_voice):undefined;
  const audio:{file:string;duration:number}[]=[];
  for(let i=0;i<p.steps.length;i++){
   const text=p.steps[i].narration;
   if(!text.trim()){audio.push({file:'',duration:0});continue;}
   const file=`narration-${i+1}.audio`,path=join(out,file);await synthesize(text,path,p,localVoice);
   const {stdout}=await exec('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',path]);
   const duration=Number(stdout);if(!Number.isFinite(duration)||duration<=0)throw Error(`Invalid speech duration for ${p.steps[i].id}`);
   if(localVoice){
    const {stderr}=await exec('ffmpeg',['-nostdin','-xerror','-i',path,'-af','volumedetect','-f','null','-']);
    const max=Number(/max_volume:\s*([\d.-]+) dB/.exec(stderr)?.[1]);
    if(!Number.isFinite(max)||max< -60)throw Error('Local narration is silent for '+p.steps[i].id+'. Select another installed voice.');
   }
   audio.push({file,duration});
  }
  for(const a of p.assets)await access(resolve(dirname(planPath),a.path));
  const hasTouch=p.steps.some(step=>step.input==='touch');
  if(input.browser==='tabbit'){tabbit=await TabbitSession.create(out);await tabbit.init(p.viewport,hasTouch);}
  else{browser=await chromium.launch({headless:input.headless??false,executablePath:process.env.DEMOCAST_BROWSER_EXECUTABLE_PATH||undefined,channel:process.env.DEMOCAST_BROWSER_EXECUTABLE_PATH?undefined:'chromium'});const context=await browser.newContext({viewport:p.viewport,hasTouch});page=await context.newPage();await prepareRecordingPage(page!);recorder=new Recorder(page!,out);await recorder.init();}
  const clock=tabbit||recorder!;let coverTime:number|undefined;const steps:RecordedStep[]=[];
  for(let i=0;i<p.steps.length;i++){
   const s=p.steps[i],start=clock.time();log({event:'step_start',id:s.id,time:start});
   try{
    if(s.action==='manual'){
     sensitive=true;await clock.pause();log({event:'manual_pause',id:s.id});
     tabbit?.keepAlive();let continued:boolean;try{continued=await input.on_manual!(page,s.note||'Complete the required login or verification in the browser.');}finally{tabbit?.stopKeepAlive();}
     if(!continued)throw Error('Manual step cancelled');
     if(tabbit?await tabbit.sensitiveVisible():await manualReason(page!))throw Error('Login or verification remains visible; recording will not resume.');
     await clock.resume();sensitive=false;
     const end=clock.time();steps.push({id:s.id,action:s.action,start,actionStart:start,actionEnd:end,end,narrationStart:start,audioDuration:0,text:''});
     log({event:'manual_resume',id:s.id});continue;
    }
    if(s.delayMs)await new Promise(r=>setTimeout(r,s.delayMs));
    const actionStart=clock.time();
    if(tabbit){const max=['assert_visible','assert_text'].includes(s.action)?3:1;for(let attempt=1;;attempt++){try{await tabbit.act(s,p.assets,dirname(planPath));break;}catch(e){log({event:'step_attempt_failed',id:s.id,attempt,error:String(e)});if(attempt>=max)throw e;await new Promise(r=>setTimeout(r,500));}}}
    else await runStepWithRetry(page!,s,p.assets,dirname(planPath),log);
    const actionEnd=clock.time();
    const timing=s.narration_timing||(['assert_visible','assert_text'].includes(s.action)?'after_action':'with_action');
    const narrationStart=timing==='after_action'?actionEnd:start,audioDuration=audio[i].duration;
    const narrationEnd=narrationStart+audioDuration;
    if(s.id===input.cover_step)coverTime=actionEnd+0.2;
    let holdUntil=Math.max(actionEnd+1.5,narrationEnd+(i===p.steps.length-1?1.5:0));
    let cues:ScheduledVisual[]=[];
    if(p.presentation?.motion!=='off'&&audioDuration>0){
     if(s.visual_cues?.length)cues=s.visual_cues.map(c=>({...c,source:'plan' as const}));
     else if(audioDuration>=6&&clock.time()<narrationEnd-1.5){
      try{cues=inferVisuals(s.narration,audioDuration,await visualCandidates(page,tabbit),(p.presentation?.motion_interval_ms??4000)/1000,s.target);if(!cues.length)log({event:'visual_inference_skipped',id:s.id,reason:'no_relevant_content'});}
      catch(e){log({event:'visual_inference_skipped',id:s.id,error:String(e)});}
     }
    }
    for(const cue of cues.sort((a,b)=>a.at-b.at)){
     const due=narrationStart+cue.at*audioDuration;
     if(clock.time()>due+0.3||due>=narrationEnd){log({event:'visual_cue_skipped',id:s.id,reason:'narration_time_passed'});continue;}
     await waitUntil(clock,due);
     try{const detail=await focusVisual(page,tabbit,cue.target);log({event:'visual_cue_done',id:s.id,source:cue.source,time:clock.time(),target:cue.target,detail});holdUntil=Math.max(holdUntil,clock.time()+1.5);}
     catch(e){log({event:'visual_cue_skipped',id:s.id,reason:'target_unavailable',error:String(e)});}
    }
    await waitUntil(clock,holdUntil);
    if(tabbit)await tabbit.drain();
    const end=clock.time();steps.push({id:s.id,action:s.action,start,actionStart,actionEnd,end,narrationStart,audioDuration,text:s.narration});
    log({event:'step_done',id:s.id,duration:end-start,action_end:actionEnd,narration_start:narrationStart,narration_end:narrationEnd});
   }catch(e){log({event:'step_failed',id:s.id,error:String(e)});throw e;}
  }
  if(tabbit){await tabbit.finishVideo();await tabbit.close();tabbit=undefined;}else{await recorder!.finish();recorder=undefined;await browser.close();browser=undefined;}
  const manifest=RecordingManifest.parse({version:1,viewport:p.viewport,presentation:p.presentation,coverTime,audio,steps});
  await writeFile(join(out,'recording.json'),JSON.stringify(manifest,null,2)+'\n');
  const rendered=await renderRecording({run:out,out,subtitles:input.subtitles,wait_mode:input.wait_mode});
  log({event:'render_done',...rendered.editing});
  return {...rendered,recording:join(out,'recording.json')};
 }catch(e){failed=true;if(!sensitive){if(page)await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});else if(tabbit)await tabbit.screenshot().catch(()=>{});}log({event:'failure',error:String(e)});await writeFile(join(out,'failure.json'),JSON.stringify({error:String(e)},null,2));throw e;}
 finally{if(failed&&(recorder||tabbit)){try{if(tabbit)await tabbit.finishVideo();else await recorder!.finish();await copyFile(join(out,'recording.webm'),join(out,'recording-partial.webm'));}catch{}}if(tabbit)await tabbit.close();if(browser)await browser.close().catch(()=>{});await writeFile(join(out,'run.log'),logs.join('\n')+'\n');await handle.close();await rm(lock,{force:true});}
}
