import {describe,expect,it} from 'vitest';
import {outputTime,retainedSegments,waitCuts,type RecordedStep} from '../src/timeline.js';
const step=(overrides:Partial<RecordedStep>={}):RecordedStep=>({id:'result',action:'assert_visible',start:0,actionStart:0,actionEnd:20,end:25,narrationStart:20,audioDuration:3,text:'Ready',...overrides});

describe('idle wait editing',()=>{
 it('retains both ends of a long wait and maps the result narration',()=>{
  const cuts=waitCuts([step()]);
  expect(cuts).toEqual([{start:1.5,end:18.5,step:'result',reason:'idle_wait'}]);
  expect(outputTime(20,cuts)).toBe(3);
  expect(retainedSegments(25,cuts)).toEqual([{start:0,end:1.5},{start:18.5,end:25}]);
 });
 it('never removes narration that overlaps a wait',()=>{
  const cuts=waitCuts([step({narrationStart:2,audioDuration:10})]);
  expect(cuts).toEqual([{start:12,end:18.5,step:'result',reason:'idle_wait'}]);
  expect(outputTime(2,cuts)).toBe(2);
  expect(outputTime(12,cuts)-outputTime(2,cuts)).toBe(10);
 });
 it('preserves full mode, short waits and side-effecting actions',()=>{
  expect(waitCuts([step()],{wait_mode:'full'})).toEqual([]);
  expect(waitCuts([step({actionEnd:6})])).toEqual([]);
  expect(waitCuts([step({action:'click'})])).toEqual([]);
  expect(waitCuts([step({action:'manual'})])).toEqual([]);
 });
 it('maps multiple waits and captions without cutting any speech',()=>{
  const steps=[step(),step({id:'second',start:25,actionStart:25,actionEnd:40,end:44,narrationStart:40,audioDuration:2})];
  const cuts=waitCuts(steps);
  expect(cuts).toHaveLength(2);
  expect(outputTime(40,cuts)).toBe(11);
  for(const s of steps)expect(outputTime(s.narrationStart+s.audioDuration,cuts)-outputTime(s.narrationStart,cuts)).toBe(s.audioDuration);
 });
 it('uses frame boundaries inside safe intervals and respects keep/threshold settings',()=>{
  const cuts=waitCuts([step({actionStart:0.018,actionEnd:20.027})],{wait_threshold_ms:10000,wait_keep_ms:4000},30);
  expect(cuts[0].start).toBeGreaterThanOrEqual(2.018);
  expect(cuts[0].end).toBeLessThanOrEqual(18.027);
  expect(Math.abs(cuts[0].start*30-Math.round(cuts[0].start*30))).toBeLessThan(1e-9);
  expect(waitCuts([step()],{wait_threshold_ms:25000})).toEqual([]);
 });
});
