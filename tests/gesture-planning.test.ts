import {it,expect,vi} from 'vitest';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {plan} from '../src/planner.js';
import {assertConfirmed,confirmPlan,readPlan} from '../src/schema.js';

it('passes visible canvas evidence to planning and invalidates edits on disk',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'dc-plan-'));
 let prompt='';
 const server=createServer(async(req,res)=>{
  if(req.method==='GET'){
   res.setHeader('Content-Type','text/html');
   return res.end('<canvas id="wheel"></canvas><canvas hidden></canvas>');
  }
  let input='';for await(const chunk of req)input+=chunk;
  expect(JSON.parse(input).model).toBe('override-model');
  prompt=JSON.parse(input).messages[0].content;
  res.setHeader('Content-Type','application/json');
  const steps=[{id:'rotate',action:'drag',target:{css:'canvas#wheel'},from:{x:.5,y:.5},to:{x:.1,y:.5},durationMs:950}];
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({steps})}}]}));
 });
 await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));
 try{
  const url='http://127.0.0.1:'+(server.address() as any).port;
  vi.stubEnv('DEMOCAST_PROVIDER','openai-compatible');vi.stubEnv('DEMOCAST_MODEL','local-test');vi.stubEnv('OPENAI_COMPATIBLE_BASE_URL',url);
  const out=join(dir,'draft.json');
  const preview=await plan({url,feature:'rotate the wheel',out,explore:false,model:'override-model',tts_provider:'local'});
  expect(preview.services.speech.tts_provider).toBe('local');
  expect(prompt).toContain('canvas#wheel');expect(prompt).toContain('click|drag');
  const confirmed=await confirmPlan(out);
  assertConfirmed(await readPlan(out));
  confirmed.steps[0].durationMs=500;
  await writeFile(out,JSON.stringify(confirmed));
  const changed=await readPlan(out);expect(()=>assertConfirmed(changed)).toThrow();
  assertConfirmed(await confirmPlan(out));
 }finally{vi.unstubAllEnvs();server.close();await rm(dir,{recursive:true,force:true})}
},20000);
