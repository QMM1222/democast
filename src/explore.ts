import { chromium, type Page } from 'playwright';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';

const Target=z.object({role:z.string().optional(),name:z.string().optional(),text:z.string().optional(),css:z.string().optional(),placeholder:z.string().optional()});
export const Decision=z.object({action:z.enum(['click','select','check','uncheck','upload','fill','press','scroll','wait','done']),target:Target.optional(),asset_index:z.number().int().nonnegative().optional(),value:z.string().optional(),reason:z.string().optional()});
export type ExploreDecision=z.infer<typeof Decision>;
// Share a bounded description of visible canvases with the planner. No pixel data.
export function canvasTargets(){
 return Array.from(document.querySelectorAll('canvas')).filter(el=>el.getClientRects().length && getComputedStyle(el).visibility==='visible').slice(0,8).map(el=>{
  const {width,height}=el.getBoundingClientRect();
  const label=el.getAttribute('aria-label')?.slice(0,160);
  const css=el.id?'canvas#'+CSS.escape(el.id):label?'canvas[aria-label='+CSS.escape(label)+']':'canvas';
  return {label,width,height,css:document.querySelectorAll(css).length===1?css:undefined};
 });
}
export type Observation={url:string;text:string;accessibility:string;canvases?:ReturnType<typeof canvasTargets>};
export type ExploreResult={observations:Observation[];actions:{decision:ExploreDecision;result:string}[];manual_interventions?:{reason:string;result:'completed'|'cancelled'|'unavailable'}[];stop_reason:string};
export type Decide=(observation:Observation,history:ExploreResult['actions'])=>Promise<unknown>;
export async function observe(page:Page):Promise<Observation>{
 const body=page.locator('body'); const [text,accessibility]=await Promise.all([body.innerText({timeout:15000}),body.ariaSnapshot({timeout:15000})]);
 return {url:page.url(),canvases:await page.evaluate(canvasTargets),text:text.slice(0,12000),accessibility:accessibility.slice(0,22000)};
}
function target(page:Page,t:ExploreDecision['target']){if(!t)throw Error('Action has no target');if(t.role)return page.getByRole(t.role as any,{name:t.name,exact:true});if(t.placeholder)return page.getByPlaceholder(t.placeholder,{exact:true});if(t.text)return page.getByText(t.text,{exact:true});if(t.css)return page.locator(t.css);throw Error('Action has no usable target');}
export async function manualReason(page:Page):Promise<string|undefined>{
 const dialog=page.locator('[role="dialog"], dialog').filter({hasText:/sign in|log in|login|verify|captcha|登录|验证码|验证身份/i});
 for(let i=0;i<await dialog.count();i++)if(await dialog.nth(i).isVisible())return 'login_or_verification';
 if(await page.locator('input[type="password"]:visible, input[autocomplete="one-time-code"]:visible, iframe[src*="captcha"]:visible, iframe[title*="reCAPTCHA"]:visible, .g-recaptcha:visible, .h-captcha:visible').count())return 'login_or_verification';
 return undefined;
}
export const prohibited=/\b(delete|remove account|unsubscribe|purchase|buy now|pay now|checkout|sign in|log in|login|sign up|register|password|captcha)\b|删除|注销|购买|付款|支付|登录|注册|验证码|密码/i;
export async function explore(options:{url:string;assets:string[];viewport:{width:number;height:number};maxActions?:number;allowPrivateHistory?:boolean;decide:Decide;headless?:boolean;onProgress?:(result:ExploreResult)=>Promise<void>;onManual?:(page:Page,reason:string)=>Promise<boolean>}):Promise<ExploreResult>{
 if(options.maxActions!==undefined&&(!Number.isInteger(options.maxActions)||options.maxActions<1||options.maxActions>20))throw Error('max_actions must be an integer between 1 and 20');
 const assets=options.assets.map(p=>resolve(p));for(const asset of assets)await access(asset);
 const origin=new URL(options.url).origin;const result:ExploreResult={observations:[],actions:[],manual_interventions:[],stop_reason:'action_limit'};let manualActive=false;
 const browser=await chromium.launch({headless:options.headless??true,executablePath:process.env.DEMOCAST_BROWSER_EXECUTABLE_PATH||undefined,channel:process.env.DEMOCAST_BROWSER_EXECUTABLE_PATH?undefined:'chromium'});
 try{
  const context=await browser.newContext({viewport:options.viewport,acceptDownloads:false});
  await context.route('**/*',async route=>{const req=route.request();if(!manualActive&&req.isNavigationRequest()&&new URL(req.url()).origin!==origin){await route.abort('blockedbyclient');return;}await route.continue();});
  const page=await context.newPage();context.on('page',p=>{if(p!==page&&!manualActive)void p.close().catch(()=>{});});
  await page.goto(options.url,{waitUntil:'domcontentloaded',timeout:30000});
  let i=0;
  while(true){
   const reason=await manualReason(page);
   if(reason){
    if(!options.onManual){result.manual_interventions!.push({reason,result:'unavailable'});result.stop_reason='manual_intervention_required';break;}
    let continued=false;manualActive=true;
    try{continued=await options.onManual(page,reason);}finally{manualActive=false;}
    result.manual_interventions!.push({reason,result:continued?'completed':'cancelled'});
    for(const extra of context.pages())if(extra!==page)await extra.close().catch(()=>{});
    if(!continued){result.stop_reason='manual_intervention_cancelled';break;}
    if(new URL(page.url()).origin!==origin){result.stop_reason='manual_navigation_outside_origin';break;}
    if(await manualReason(page)){result.stop_reason='manual_intervention_incomplete';break;}
    await options.onProgress?.(result);
   }
   if(i>=(options.maxActions??10)){result.stop_reason='action_limit';break;}
   const snapshot=await observe(page);result.observations.push(snapshot);await options.onProgress?.(result);
   if(/captcha|验证码|verify you are human|人机验证/i.test(snapshot.text)){result.stop_reason='manual_verification_required';break;}
   let decision:ExploreDecision;try{decision=Decision.parse(await options.decide(snapshot,result.actions));}catch(e){result.stop_reason=`invalid_model_action: ${e instanceof Error?e.message:String(e)}`;break;}
   if(decision.action==='done'){result.stop_reason=decision.reason||'complete';break;}
   if(!options.allowPrivateHistory&&decision.action==='click'&&/my jobs|job history|历史任务|我的任务/i.test(JSON.stringify(decision.target))){result.actions.push({decision,result:'blocked: unrelated account history'});result.stop_reason='private_history_skipped';break;}
   const description=JSON.stringify({target:decision.target,value:decision.value});
   if(prohibited.test(description)){result.actions.push({decision,result:'blocked: login, credential, payment, or destructive action'});result.stop_reason='restricted_action';break;}
   try{
    if(decision.action==='wait'){const ms=Math.min(10000,Math.max(250,Number(decision.value)||1500));await page.waitForTimeout(ms);}
    else if(decision.action==='scroll')await page.mouse.wheel(0,Math.min(1200,Math.max(-1200,Number(decision.value)||600)));
    else {
     const loc=target(page,decision.target);if(await loc.count()!==1)throw Error('Target must identify exactly one element');
     if(decision.action==='upload'){
      if(decision.asset_index===undefined||!assets[decision.asset_index])throw Error('Upload must reference an explicitly supplied asset index');
      const tag=await loc.evaluate(e=>e.tagName.toLowerCase());
      if(tag==='input')await loc.setInputFiles(assets[decision.asset_index],{timeout:12000});
      else{const inputs=page.locator('input[type=file]');if(await inputs.count()===1)await inputs.setInputFiles(assets[decision.asset_index],{timeout:12000});else{const [chooser]=await Promise.all([page.waitForEvent('filechooser',{timeout:12000}),loc.click({timeout:12000})]);await chooser.setFiles(assets[decision.asset_index]);}}
     }else if(decision.action==='select')await loc.selectOption({label:decision.value||''},{timeout:12000});
     else if(decision.action==='check')await loc.check({timeout:12000});
     else if(decision.action==='uncheck')await loc.uncheck({timeout:12000});
     else if(decision.action==='click')await loc.click({timeout:12000});
     else if(decision.action==='fill'){
      const safe=await loc.evaluate(e=>{const x=e as HTMLInputElement;return x.tagName==='INPUT'&& !['password','file','hidden'].includes(x.type)&& !/password|passcode|otp|token|secret|credit.?card|card.?number|cvv|cvc/i.test(`${x.name} ${x.id} ${x.autocomplete}`) || x.tagName==='TEXTAREA';});
      if(!safe)throw Error('Refusing to fill sensitive or unsupported input');await loc.fill(decision.value||'',{timeout:12000});
     }else if(decision.action==='press'){if(!['Enter','Tab','Escape','ArrowDown','ArrowUp'].includes(decision.value||''))throw Error('Unsupported key');await loc.press(decision.value!,{timeout:12000});}
    }
    await page.waitForTimeout(600);i++;result.actions.push({decision,result:'ok'});await options.onProgress?.(result);
   }catch(e){result.actions.push({decision,result:`failed: ${e instanceof Error?e.message:String(e)}`});result.stop_reason='action_failed';await options.onProgress?.(result);break;}
  }
  try{if(!await manualReason(page)&&new URL(page.url()).origin===origin){const last=await observe(page);if(JSON.stringify(last)!==JSON.stringify(result.observations.at(-1)))result.observations.push(last);}}catch{}
  await options.onProgress?.(result);await context.close();return result;
 }finally{await browser.close();}
}
