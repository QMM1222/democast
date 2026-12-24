import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function samplePlans(base) {
  const step = (action, target, value) => ({ action, target, value, narration: '' });
  const cases = {
    docs: [step('click', {role:'link', name:'Getting started'}), step('assert_visible', {role:'heading', name:'Getting started'})],
    catalog: [step('fill', {placeholder:'Search products'}, 'notebook'), step('click', {role:'button', name:'Search'}), step('assert_text', {css:'#results'}, 'Notebook — available')],
    settings: [step('select', {role:'combobox', name:'Theme'}, 'Dark'), step('uncheck', {role:'checkbox', name:'Email updates'}), step('check', {role:'checkbox', name:'Email updates'}), step('click', {role:'button', name:'Save preferences'}), step('assert_text', {role:'status'}, 'Saved: Dark; email updates on')]
  };
  return Object.fromEntries(Object.entries(cases).map(([name, actions]) => [name, {
    version:1, url:`${base}/${name}`, feature:`Demonstrate the ${name} workflow`, language:'en',
    viewport:{width:640,height:480}, status:'draft',
    steps:[{action:'goto',url:`${base}/${name}`,narration:''}, ...actions].map((s,i)=>({id:`s${i+1}`, ...s}))
  }]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = resolve(process.argv[3] || 'runs/universal');
  await mkdir(out, {recursive:true});
  for (const [name, plan] of Object.entries(samplePlans(process.argv[2] || 'http://127.0.0.1:4173'))) {
    await writeFile(resolve(out, `${name}-plan.json`), JSON.stringify(plan,null,2)+'\n');
  }
  console.log(`Three draft plans written to ${out}. Review each before confirmation. Narration is empty so replay requires no TTS key.`);
}
