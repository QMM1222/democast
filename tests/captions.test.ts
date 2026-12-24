import {describe,it,expect} from 'vitest';
import {splitCaption} from '../src/captions.js';
describe('caption splitting',()=>{
 it('splits long sentences while retaining contiguous audio timing',()=>{
  const text='First sentence contains some words. Second sentence contains several more words. Third sentence adds a little more.';
  const result=splitCaption({start:3,end:12,text},50);
  expect(result.length).toBeGreaterThan(1);expect(result[0].start).toBe(3);expect(result.at(-1)?.end).toBe(12);
  for(let i=1;i<result.length;i++)expect(result[i].start).toBe(result[i-1].end);
  expect(result.map(x=>x.text).join(' ')).toBe(text);
 });
 it('omits silent steps',()=>expect(splitCaption({start:0,end:0,text:'  '})).toEqual([]));
});
