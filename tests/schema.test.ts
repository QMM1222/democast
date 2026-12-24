import { describe,it,expect } from 'vitest';
import { Plan,hashPlan,assertConfirmed } from '../src/schema.js';
const draft=()=>Plan.parse({version:1,url:'https://example.com',feature:'test',viewport:{width:1280,height:720},status:'draft',steps:[{id:'s1',action:'goto',url:'https://example.com',narration:'hello'}]});
describe('confirmation',()=>{it('rejects draft and changed confirmed content',()=>{const p=draft();expect(()=>assertConfirmed(p)).toThrow();p.status='confirmed';p.confirmation_hash=hashPlan(p);expect(()=>assertConfirmed(p)).not.toThrow();p.steps[0].narration='changed';expect(()=>assertConfirmed(p)).toThrow();});});

it('protects visual cues, motion settings, and narration timing with the confirmation hash',()=>{
 for(const change of [
  (p:ReturnType<typeof draft>)=>{p.presentation={motion:'off'};},
  (p:ReturnType<typeof draft>)=>{p.steps[0].visual_cues=[{at:0.5,target:{text:'Download'}}];},
  (p:ReturnType<typeof draft>)=>{p.steps[0].narration_timing='after_action';}
 ]){
  const p=draft();p.status='confirmed';p.confirmation_hash=hashPlan(p);change(p);expect(()=>assertConfirmed(p)).toThrow();
 }
});
