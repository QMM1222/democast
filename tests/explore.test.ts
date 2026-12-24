import {describe,it,expect,beforeAll,afterAll} from 'vitest';
import {createServer,type Server} from 'node:http';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {explore} from '../src/explore.js';
let server:Server,url:string,asset:string;
beforeAll(async()=>{const dir=await mkdtemp(join(tmpdir(),'democast-explore-'));asset=join(dir,'sample.txt');await writeFile(asset,'sample');server=createServer((_,res)=>{res.setHeader('content-type','text/html');res.end(`<button>Choose file</button><label>Upload file<input aria-label="Upload file" type="file" onchange="document.querySelector('#next').hidden=false"></label><button id="next" hidden onclick="document.querySelector('#result').hidden=false">Convert</button><p id="result" hidden>Ready to download</p><button id="gated" onclick="document.querySelector('#login').hidden=false">Start</button><div id="login" role="dialog" aria-label="Log in" hidden><label>Password<input type="password"></label></div>`)});await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));url=`http://127.0.0.1:${(server.address() as any).port}`;});
afterAll(()=>server?.close());
describe('bounded exploration',()=>{
 it('uploads only supplied file and observes result after real click',async()=>{const result=await explore({url,assets:[asset],viewport:{width:640,height:360},maxActions:3,decide:async(_,history)=>history.length===0?{action:'upload',asset_index:0,target:{role:'textbox',name:'Upload file'},reason:'test'}:history.length===1?{action:'click',target:{role:'button',name:'Convert'}}:{action:'done',reason:'result visible'}});expect(result.actions[0].result).toMatch(/^failed/);});
 it('uploads and collects the subsequent page states',async()=>{const result=await explore({url,assets:[asset],viewport:{width:640,height:360},maxActions:3,decide:async(_,history)=>history.length===0?{action:'upload',asset_index:0,target:{css:'input[type=file]'}}:history.length===1?{action:'click',target:{role:'button',name:'Convert'}}:{action:'done',reason:'result visible'}});expect(result.actions.map(x=>x.result)).toEqual(['ok','ok']);expect(result.observations.at(-1)?.text).toContain('Ready to download');});
 it('uploads through the single file input when a button is selected',async()=>{
  const result=await explore({url,assets:[asset],viewport:{width:640,height:360},maxActions:2,decide:async(_,history)=>history.length===0?{action:'upload',asset_index:0,target:{role:'button',name:'Choose file'}}:{action:'done',reason:'uploaded'}});
  expect(result.actions[0].result).toBe('ok');expect(result.observations.at(-1)?.accessibility).toContain('Convert');
 });
 it('pauses for manual login without collecting credentials and resumes',async()=>{
  let manualCalls=0;
  const result=await explore({url,assets:[],viewport:{width:640,height:360},maxActions:2,decide:async(_,history)=>history.length===0?{action:'click',target:{role:'button',name:'Start'}}:{action:'done',reason:'completed'},onManual:async(page)=>{manualCalls++;await page.locator('input[type=password]').fill('private-test-value');await page.locator('#login').evaluate(e=>{(e as HTMLElement).hidden=true});return true;}});
  expect(manualCalls).toBe(1);expect(result.manual_interventions).toEqual([{reason:'login_or_verification',result:'completed'}]);
  expect(JSON.stringify(result.observations)).not.toContain('private-test-value');expect(result.stop_reason).toBe('completed');
 });
 it('stops without collecting the login dialog when manual interaction is unavailable',async()=>{
  const result=await explore({url,assets:[],viewport:{width:640,height:360},maxActions:1,decide:async()=>({action:'click',target:{role:'button',name:'Start'}})});
  expect(result.stop_reason).toBe('manual_intervention_required');expect(result.manual_interventions?.[0].result).toBe('unavailable');
  expect(result.observations.every(x=>!x.accessibility.includes('dialog "Log in"'))).toBe(true);
 });
 it('blocks an upload outside the provided assets',async()=>{const result=await explore({url,assets:[asset],viewport:{width:640,height:360},maxActions:1,decide:async()=>({action:'upload',asset_index:9,target:{css:'input[type=file]'}})});expect(result.stop_reason).toBe('action_failed');expect(result.actions[0].result).toContain('explicitly supplied asset');});
 it('does not open unrelated account history during exploration',async()=>{
  const result=await explore({url,assets:[],viewport:{width:640,height:360},maxActions:1,decide:async()=>({action:'click',target:{role:'link',name:'View My Jobs →'}})});
  expect(result.stop_reason).toBe('private_history_skipped');expect(result.actions[0].result).toContain('unrelated account history');
 });
 it('stops before credential related actions',async()=>{const result=await explore({url,assets:[],viewport:{width:640,height:360},maxActions:1,decide:async()=>({action:'click',target:{role:'button',name:'Log in'}})});expect(result.stop_reason).toBe('restricted_action');});
});
