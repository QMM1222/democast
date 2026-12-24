import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { TabbitSession } from './tabbit.js';
import { canvasTargets, Decision, prohibited, type Decide, type ExploreResult, type Observation } from './explore.js';
import type { StepType } from './schema.js';
export async function exploreTabbit(options:{url:string;assets:string[];viewport:{width:number;height:number};maxActions?:number;allowPrivateHistory?:boolean;decide:Decide;onProgress?:(result:ExploreResult)=>Promise<void>;onManual?:()=>Promise<boolean>;out:string}):Promise<ExploreResult>{
 if(options.maxActions!==undefined&&(!Number.isInteger(options.maxActions)||options.maxActions<1||options.maxActions>20))throw Error('max_actions must be an integer between 1 and 20');
 const assets=options.assets.map(p=>resolve(p));for(const asset of assets)await access(asset);
 const origin=new URL(options.url).origin;const result:ExploreResult={observations:[],actions:[],manual_interventions:[],stop_reason:'action_limit'};const browser=await TabbitSession.create(options.out);
 const guard=async(enabled:boolean)=>browser.node(enabled?`globalThis.dcRoute=route=>{const req=route.request();if(req.isNavigationRequest()&&new URL(req.url()).origin!==${JSON.stringify(origin)})return route.abort('blockedbyclient');return route.continue();};await page.route('**/*',dcRoute);return true;`:`if(globalThis.dcRoute)await page.unroute('**/*',dcRoute);return true;`);
 const observe=async():Promise<Observation>=>browser.node(`const b=page.locator('body');const [text,accessibility]=await Promise.all([b.innerText({timeout:15000}),b.ariaSnapshot({timeout:15000})]);return {url:page.url(),canvases:await page.evaluate(${canvasTargets.toString()}),text:text.slice(0,12000),accessibility:accessibility.slice(0,22000)};`);
 try{
  await browser.open(options.viewport);await guard(true);await browser.node(`await page.goto(${JSON.stringify(options.url)},{waitUntil:'domcontentloaded',timeout:30000});return true;`);
  let i=0;while(true){
   if(await browser.sensitiveVisible()){
    const reason='login_or_verification';await browser.node(`reportIssue('AUTHENTICATION_REQUIRED');return true;`);
    if(!options.onManual){result.manual_interventions!.push({reason,result:'unavailable'});result.stop_reason='manual_intervention_required';break;}
    await guard(false);browser.keepAlive();let continued=false;try{continued=await options.onManual();}finally{browser.stopKeepAlive();}
    result.manual_interventions!.push({reason,result:continued?'completed':'cancelled'});
    if(!continued){result.stop_reason='manual_intervention_cancelled';break;}
    const url:string=await browser.node('return page.url();');if(new URL(url).origin!==origin){result.stop_reason='manual_navigation_outside_origin';break;}
    if(await browser.sensitiveVisible()){result.stop_reason='manual_intervention_incomplete';break;}await guard(true);await options.onProgress?.(result);
   }
   if(i>=(options.maxActions??10)){result.stop_reason='action_limit';break;}
   const snapshot=await observe();result.observations.push(snapshot);await options.onProgress?.(result);
   if(/captcha|验证码|verify you are human|人机验证/i.test(snapshot.text)){result.stop_reason='manual_verification_required';break;}
   let d;try{d=Decision.parse(await options.decide(snapshot,result.actions));}catch(e){result.stop_reason=`invalid_model_action: ${e instanceof Error?e.message:String(e)}`;break;}
   if(d.action==='done'){result.stop_reason=d.reason||'complete';break;}
   if(!options.allowPrivateHistory&&d.action==='click'&&/my jobs|job history|历史任务|我的任务/i.test(JSON.stringify(d.target))){result.actions.push({decision:d,result:'blocked: unrelated account history'});result.stop_reason='private_history_skipped';break;}
   if(prohibited.test(JSON.stringify({target:d.target,value:d.value}))){result.actions.push({decision:d,result:'blocked: login, credential, payment, or destructive action'});result.stop_reason='restricted_action';break;}
   try{
    if(d.action==='upload'&&(d.asset_index===undefined||!assets[d.asset_index]))throw Error('Upload must reference an explicitly supplied asset index');
    if(d.action==='press'&&!['Enter','Tab','Escape','ArrowDown','ArrowUp'].includes(d.value||''))throw Error('Unsupported key');
    if(d.action==='fill'){const safe=await browser.node(`const t=${JSON.stringify(d.target||{})};let x;if(t.role)x=page.getByRole(t.role,{name:t.name,exact:true});else if(t.placeholder)x=page.getByPlaceholder(t.placeholder,{exact:true});else if(t.text)x=page.getByText(t.text,{exact:true});else if(t.css)x=page.locator(t.css);else return false;if(await x.count()!==1)return false;return x.evaluate(e=>{const i=e;return i.tagName==='INPUT'&&!['password','file','hidden'].includes(i.type)&&!/password|passcode|otp|token|secret|credit.?card|card.?number|cvv|cvc/i.test(i.name+' '+i.id+' '+i.autocomplete)||i.tagName==='TEXTAREA';});`);if(!safe)throw Error('Refusing to fill sensitive or unsupported input');}
    const value=d.action==='upload'?assets[d.asset_index!]:d.action==='wait'?String(Math.min(10000,Math.max(250,Number(d.value)||1500))):d.action==='scroll'?String(Math.min(1200,Math.max(-1200,Number(d.value)||600))):d.value;
    const step:StepType={id:`explore-${i+1}`,action:d.action,target:d.target,value,narration:''};await browser.act(step,[],'.');await new Promise(r=>setTimeout(r,600));i++;result.actions.push({decision:d,result:'ok'});await options.onProgress?.(result);
   }catch(e){result.actions.push({decision:d,result:`failed: ${e instanceof Error?e.message:String(e)}`});result.stop_reason='action_failed';await options.onProgress?.(result);break;}
  }
  try{if(!await browser.sensitiveVisible()){const last=await observe();if(JSON.stringify(last)!==JSON.stringify(result.observations.at(-1)))result.observations.push(last);}}catch{}
  await options.onProgress?.(result);return result;
 }finally{await browser.close();}
}
