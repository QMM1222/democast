import {it,expect,afterEach,vi} from 'vitest';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {ElicitRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {createServer} from '../src/mcp.js';
import {draft,confirmReviewed,validatePlan} from '../src/review.js';
import {assertConfirmed,readPlan} from '../src/schema.js';
import {doctor} from '../src/doctor.js';
import {parseVoices,chooseVoice} from '../src/local-voice.js';

const url='https://example.org/';
const input={url,feature:'Example',steps:[{id:'open',action:'goto',url,narration:'Hello'}]};
const dirs:string[]=[];
async function temp(){
 const dir=await mkdtemp(join(tmpdir(),'dc assistant '));dirs.push(dir);return join(dir,'plan.json');
}
afterEach(async()=>{vi.unstubAllEnvs();for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true})});
it('honors explicit local override and ignores cloud voice and confirmation metadata',async()=>{
 vi.stubEnv('DEMOCAST_TTS_PROVIDER','elevenlabs');
 vi.stubEnv('DEMOCAST_TTS_VOICE','do-not-use');
 const file=await temp();
 const r=await draft({...input,tts_provider:'local',status:'confirmed',confirmation_hash:'invented'},file);
 expect(r.plan.tts_provider).toBe('local');expect(r.plan.tts_voice).toBeUndefined();
 expect(r.confirmed).toBe(false);expect(r.plan.confirmation_hash).toBeUndefined();
 expect(r.warnings.join()).toContain('assertion');
 await expect(draft(input,file)).rejects.toThrow(/EEXIST/);
 const altered={...r.plan,language:'fr'};
 await writeFile(file,JSON.stringify(altered));
 await expect(confirmReviewed(file,r.hash)).rejects.toThrow(/changed/);
 await confirmReviewed(file,(await validatePlan(file)).hash);
 assertConfirmed(await readPlan(file));
 await expect(confirmReviewed(file,(await validatePlan(file)).hash)).rejects.toThrow(/already/);
});
it.each([
 {id:'open',action:'wait'},
 {id:'x',action:'assert_text',target:{css:'b'}},
 {id:'x',action:'click'},
 {id:'x',action:'goto',url:'file:///tmp/demo'},
 {id:'x',action:'upload',target:{css:'input'},value:'/not-declared'},
 {id:'x',action:'manual',narration:'secret'},
 {id:'x',action:'click',position:{unit:'px',x:1400,y:0}},
 {id:'x',action:'drag',target:{css:'canvas'},from:{},to:{x:0,y:0},timeoutMs:200},
 {id:'x',action:'click',target:{css:'canvas'},positon:{x:.1,y:.2}}
])('rejects unsafe or malformed draft step $action',async bad=>{
 const file=await temp();
 await expect(draft({...input,steps:[...input.steps,bad]},file)).rejects.toThrow();
 await expect(readFile(file)).rejects.toThrow(/ENOENT/);
});
it('chooses matching voices from native command formats and never silently switches languages',()=>{
 const mac=parseVoices('darwin','Samantha  en_US   # Hi\nTingting  zh_CN  # 你好\nReed (中文)    zh_TW   # 你好');
 expect(chooseVoice(mac,'中文')).toBe('Tingting');
 expect(chooseVoice(mac,'English')).toBe('Samantha');
 expect(chooseVoice(mac,'zh-TW')).toBe('Reed (中文)');
 expect(chooseVoice(parseVoices('linux',' 5  cmn  --/M Chinese'), 'zh')).toBe('cmn');
 expect(chooseVoice(parseVoices('win32','Microsoft Jane|en-US\r\n'),'en')).toBe('Microsoft Jane');
 expect(()=>chooseVoice(mac,'it')).toThrow();expect(()=>chooseVoice(mac,'en','unknown')).toThrow();
});
it('separates assistant and standalone credentials in offline checks',()=>{
 const deps={platform:'darwin',exists:()=>true,probe:()=>({ok:true,output:'Samantha en_US # Hi\nsubtitles libx264 libvpx-vp9'})};
 expect(doctor({env:{},mode:'assistant'},deps).ready).toBe(true);
 expect(doctor({env:{},mode:'assistant',language:'zh'},deps).ready).toBe(false);
 expect(doctor({env:{},mode:'standalone'},deps).ready).toBe(false);
 expect(doctor({env:{OPENAI_API_KEY:'test'},tts_provider:'local'},deps).ready).toBe(true);
});
for(const native of [false,true])it('uses MCP review and explicit approval, native form '+native,async()=>{
 const client=new Client({name:'test',version:'1'},{capabilities:native?{elicitation:{form:{}}}:{}});
 const server=createServer();
 let allow=false;
 if(native)client.setRequestHandler(ElicitRequestSchema,async()=>allow?{action:'accept',content:{approve:true}}:{action:'decline'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 try{
  await Promise.all([client.connect(a),server.connect(b)]);
  const path=await temp();
  const call=(name:string,args:Record<string,unknown>)=>client.callTool({name,arguments:args});
  vi.stubEnv('DEMOCAST_TTS_PROVIDER','openai');
  vi.stubEnv('DEMOCAST_TTS_VOICE','alloy');
  vi.stubEnv('DEMOCAST_TTS_MODEL','');
  const preview=await call('services',{mode:'assistant'});
  expect(JSON.parse((preview.content as any)[0].text).speech.tts_provider).toBe('openai');
  const data=await call('draft',{input,out:path});
  expect(JSON.parse((data.content as any)[0].text).services.speech.tts_voice).toBe('alloy');
  expect(data.isError).toBeFalsy();
  const r=await call('validate_plan',{plan:path});
  const {hash}=JSON.parse((r.content as any)[0].text);
  expect((await call('confirm',{plan:path,hash})).isError).toBe(true);
  expect((await call('confirm',{plan:path,hash:'0'.repeat(64),approved:true})).isError).toBe(true);
  if(native)expect((await call('confirm',{plan:path,hash,approved:true})).isError).toBe(true);
  expect((await readPlan(path)).status).toBe('draft');
  allow=true;
  expect((await call('confirm',{plan:path,hash,approved:true})).isError).toBeFalsy();
  assertConfirmed(await readPlan(path));
  expect((await call('confirm',{plan:path,hash,approved:true})).isError).toBe(true);
 }finally{await client.close();await server.close()}
});
