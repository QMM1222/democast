import {speechSettings,planServices} from './services.js';
import {mkdir,writeFile,stat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {Plan, StepFields, hashPlan, readPlan, confirmPlan, type PlanType} from './schema.js';
import {manualReason,observe} from './explore.js';

function webUrl(url:string){
 const u=new URL(url);
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Use HTTP(S) without embedded credentials');
 return u;
}

export async function inspectPage(url:string,viewport={width:1280,height:720}){
 webUrl(url);
 const browser=await chromium.launch({channel:process.env.DEMOCAST_BROWSER_EXECUTABLE_PATH?undefined:'chromium',executablePath:process.env.DEMOCAST_BROWSER_EXECUTABLE_PATH||undefined});
 try{
  const page=await browser.newPage({viewport});
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
  if(await manualReason(page))throw Error('Authentication required. Use interactive CLI. No page snapshot returned.');
  return {...await observe(page),viewport};
 }finally{await browser.close()}
}

export async function reviewPlan(p:PlanType,file:string){
 const path=resolve(file), warnings=[...(p.warnings||[])],ids=new Set<string>();
 const origin=webUrl(p.url).origin;
 if(p.viewport.width%2||p.viewport.height%2)throw Error('Video width and height must be even');
 if(p.tts_provider&&!['local','openai','elevenlabs','google'].includes(p.tts_provider))throw Error('Unknown speech provider');
 if(p.requires_manual_intervention&&!p.steps.some(s=>s.action==='manual'))throw Error('Missing manual step');
 if(!p.steps.some(s=>s.action.startsWith('assert_')))warnings.push('No result assertion. Inspect the final frames.');
 if(p.steps[0].action!=='goto')warnings.push('The browser starts blank. Check the first navigation.');
 if(p.steps.some(s=>s.narration.trim())&&p.tts_provider&&p.tts_provider!=='local'){
  warnings.push('Narration text will be sent to '+p.tts_provider+' and may incur charges.');
  if(p.tts_provider==='elevenlabs'&&!p.tts_voice)warnings.push('Set the ElevenLabs voice ID before recording.');
 }
 for(const a of p.assets)if(!(await stat(resolve(dirname(path),a.path))).isFile())throw Error('Asset must be a file');
 for(const s of p.steps){
  const fail=(msg:string)=>{throw Error(s.id+': '+msg)};
  if(ids.has(s.id)||!s.id.trim())fail('Duplicate or blank step ID');
  ids.add(s.id);
  const t=s.target;
  if(!['manual','wait','scroll','goto','drag'].includes(s.action)&&!(s.action==='click'&&s.position)&&
   ![t?.css,t?.role,t?.placeholder,t?.text].some(v=>v?.trim()))fail('Missing target');
  if(s.action==='click'&&s.position?.unit==='px'&&t)fail('Viewport click must not specify an element target');
  if(s.action==='goto'){
   if(!s.url)fail('Missing URL');
   if(webUrl(s.url!).origin!==origin)warnings.push(s.id+': navigation changes origin');
  }
  if(s.action==='manual'){
   if(s.narration.trim())fail('Manual steps must have empty narration');
   warnings.push(s.id+': interactive CLI required');
  }
  if(['fill','type','select','assert_text'].includes(s.action)&&s.value===undefined)fail('Missing value');
  if(s.action==='assert_text'&&!s.value?.trim())fail('Empty assertion');
  if(s.action==='upload'){
   const a=s.asset&&p.assets.find(a=>a.label===s.asset||a.path===s.asset);
   if(!a)fail('Upload must reference a declared asset');
   warnings.push(s.id+': may upload a file');
  }
  if(s.action==='wait'&&s.value!==undefined&&(!s.value.trim()||!Number.isFinite(Number(s.value))||Number(s.value)<0))fail('Invalid wait duration');
  if(s.action==='scroll'&&s.value!==undefined&&!Number.isFinite(Number(s.value)))fail('Use a signed numeric scroll distance');
  if(s.action==='drag'&&(s.durationMs??(s.speedPxPerSec?0:850))>=(s.timeoutMs??15000))fail('Increase drag timeout');
  for(const pt of [s.from,s.to,s.position])if(pt?.unit==='px'&&(pt.x!>=p.viewport.width||pt.y!>=p.viewport.height))fail('Point outside viewport');
 }
 const hash=hashPlan(p);
 return {path,plan:p,services:planServices(p),hash,confirmed:p.status==='confirmed'&&p.confirmation_hash===hash,warnings};
}

export async function validatePlan(path:string){return reviewPlan(await readPlan(path),path)}

export async function draft(input:unknown,out?:string){
 const path=resolve(out||'runs/'+randomUUID()+'/plan.json');
 // Reject unknown fields in assistant drafts instead of dropping misspelled parameters.

 const data=input as Record<string,unknown>;
 const raw={version:1,viewport:{width:1280,height:720},language:process.env.DEMOCAST_LANGUAGE||'en',...data,
  status:'draft',provider:'assistant',model:undefined,confirmation_hash:undefined};
 const p=Plan.strict().parse(raw);
 Object.assign(p,speechSettings(p));
 if(Array.isArray(data.steps))for(const row of data.steps)StepFields.strict().parse(row);
 if(!p.tts_provider)throw Error('Select local or a named speech provider');
 if(p.steps[0].action!=='goto')throw Error('Begin an assistant draft with goto');
 p.narration_draft=p.steps.map(s=>s.narration).filter(Boolean).join('\n');
 const review=await reviewPlan(p,path);
 await mkdir(dirname(path),{recursive:true});
 await writeFile(path,JSON.stringify(p,null,2)+'\n',{flag:'wx',mode:0o600});
 return review;
}

export async function confirmReviewed(path:string,expected:string){
 const review=await validatePlan(path);
 if(expected!==review.hash)throw Error('Plan changed since review. Validate and review the new draft.');
 if(review.confirmed)throw Error('Plan already confirmed');
 return confirmPlan(path,expected);
}
