import {afterEach,expect,it,vi} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {services,speechSettings,planningSettings} from '../src/services.js';
import {confirmReviewed,draft,validatePlan} from '../src/review.js';
import {assertConfirmed} from '../src/schema.js';
import {synthesize} from '../src/tts.js';
import {run} from '../src/run.js';
import {doctor} from '../src/doctor.js';

const url='https://example.org/';
const input={url,feature:'Example',steps:[{id:'open',action:'goto',url,narration:'Hello'}]};
const dirs:string[]=[];
async function file(){
 const dir=await mkdtemp(join(tmpdir(),'dc-services-'));dirs.push(dir);return join(dir,'plan.json');
}
afterEach(async()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();for(const d of dirs.splice(0))await rm(d,{recursive:true,force:true})});

it('never opts into a remote service from keys alone',()=>{
 const s=services({},{OPENAI_API_KEY:'fake',ELEVENLABS_API_KEY:'fake'});
 expect(s.command).toBe('draft');
 expect(s.speech.tts_provider).toBe('local');
 expect(JSON.stringify(s)).not.toContain('fake');
 expect(services({mode:'standalone'},{}).speech.tts_provider).toBe('local');
});
it('resolves explicit planner, configured mode and availability in order',()=>{
 const env={DEMOCAST_PLANNING_MODE:'standalone',DEMOCAST_PROVIDER:'anthropic',DEMOCAST_MODEL:'custom'};
 expect(services({},env).planning.model).toBe('custom');
 expect(services({mode:'assistant'},env).command).toBe('draft');
 expect(services({provider:'google'},env).planning.model).toBe('gemini-2.5-flash');
 expect(services({model:'override'},{...env,DEMOCAST_PLANNING_MODE:'assistant'}).planning.model).toBe('override');
 expect(()=>services({assistant_available:false},{})).toThrow(/Authorize/);
 expect(services({assistant_available:false,allow_api:true},{}).command).toBe('plan');
 expect(()=>services({mode:'assistant',provider:'google'},{})).toThrow();
 expect(()=>planningSettings({provider:'openai-compatible'},env)).toThrow(/model/);
});
it('keeps speech overrides scoped to the selected provider',()=>{
 const env={DEMOCAST_TTS_PROVIDER:'google',DEMOCAST_TTS_MODEL:'custom',DEMOCAST_TTS_VOICE:'customVoice'};
 expect(speechSettings({tts_voice:'other'},env)).toEqual({tts_provider:'google',tts_model:'custom',tts_voice:'other'});
 expect(speechSettings({tts_provider:'openai'},env)).toEqual({tts_provider:'openai',tts_model:'gpt-4o-mini-tts',tts_voice:'alloy'});
 expect(speechSettings({tts_provider:'local'},env).tts_voice).toBeUndefined();
 expect(()=>speechSettings({tts_provider:'invalid'},env)).toThrow();
 expect(()=>speechSettings({tts_provider:'local',tts_model:'cloud'},env)).toThrow();
});
it('checks cloud speech even when the assistant creates the plan',()=>{
 const env={DEMOCAST_TTS_PROVIDER:'elevenlabs'};
 const r=doctor({mode:'assistant',scope:'run',env});
 expect(r.checks.find(c=>c.id==='tts-key')?.ok).toBe(false);
 expect(r.checks.find(c=>c.id==='tts-voice')?.ok).toBe(false);
});
it('freezes remote defaults, discloses costs, invalidates edits and never retries another provider',async()=>{
 vi.stubEnv('DEMOCAST_TTS_PROVIDER','elevenlabs');
 vi.stubEnv('DEMOCAST_TTS_VOICE','test-voice');
 vi.stubEnv('DEMOCAST_TTS_MODEL','');
 vi.stubEnv('ELEVENLABS_API_KEY','fake-test-key');
 const request=vi.fn(async()=>new Response('denied',{status:403}));
 vi.stubGlobal('fetch',request);
 const path=await file();
 const r=await draft(input,path);
 expect(r.plan.tts_model).toBe('eleven_multilingual_v2');
 expect(r.services.speech.cost).toContain('charges');
 expect(JSON.stringify(r)).not.toContain('fake-test-key');
 expect(request).not.toHaveBeenCalled();
 await confirmReviewed(path,r.hash);
 vi.stubEnv('DEMOCAST_TTS_PROVIDER','local');
 const checked=await validatePlan(path);
 expect(checked.services).toEqual(r.services);
 for(const change of [{tts_provider:'local'},{tts_voice:'changed'},{tts_model:'other'},{model:'new'}]){
  expect(()=>assertConfirmed({...checked.plan,...change})).toThrow();
 }
 await expect(run({plan:path,tts_provider:'openai'})).rejects.toThrow(/reconfirm/);
 expect(request).not.toHaveBeenCalled();
 await expect(synthesize('test',path,checked.plan)).rejects.toThrow(/403/);
 expect(request).toHaveBeenCalledTimes(1);
});
