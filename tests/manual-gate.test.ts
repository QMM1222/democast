import {it,expect} from 'vitest';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Plan,writePlan,confirmPlan} from '../src/schema.js';
import {run} from '../src/run.js';
it('rejects confirmed plans requiring manual intervention before starting recording when no manual step exists',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'democast-gate-'));const path=join(dir,'plan.json');
 const plan=Plan.parse({version:1,url:'https://example.com',feature:'test',viewport:{width:1280,height:720},status:'draft',requires_manual_intervention:true,steps:[{id:'1',action:'goto',url:'https://example.com',narration:''}]});
 await writePlan(path,plan);await confirmPlan(path);
 await expect(run({plan:path,out:dir,headless:true})).rejects.toThrow('no manual step');
});
it('refuses a manual step without an interactive handler',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'democast-gate-'));const path=join(dir,'plan.json');
 const plan=Plan.parse({version:1,url:'https://example.com',feature:'test',viewport:{width:1280,height:720},status:'draft',steps:[{id:'1',action:'manual',narration:''}]});
 await writePlan(path,plan);await confirmPlan(path);
 await expect(run({plan:path,out:dir,headless:true})).rejects.toThrow('interactive terminal');
});
