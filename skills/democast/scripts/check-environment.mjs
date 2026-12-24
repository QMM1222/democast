#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

function report(value, code) { console.log(JSON.stringify(value,null,2)); process.exitCode=code; }
try {
  const options={browser:'playwright',scope:'all'};
  const args=process.argv.slice(2);
  for(let i=0;i<args.length;i++) {
    const key=args[i];
    if(!['--project','--browser','--scope','--mode','--language','--tts-provider'].includes(key)||!args[i+1])throw Error('Use --project <checkout>, --browser playwright|tabbit, and --scope all|plan|run|cover|render.');
    options[key.slice(2)]=args[++i];
  }
  if(!['playwright','tabbit'].includes(options.browser)||!['all','plan','run','cover','render'].includes(options.scope))throw Error('Invalid browser or scope.');
  const project=resolve(options.project||process.cwd());
  let source=false;
  try { source=['democast-cli','democast'].includes(JSON.parse(readFileSync(join(project,'package.json'),'utf8')).name); } catch {}
  if(options.project&&!source)throw Error('The supplied project directory is not a DemoCast checkout.');
  const nodeOk=Number(process.versions.node.split('.')[0])>=20;
  if(!nodeOk)report({ready:false,phase:'install',checks:[{id:'node',ok:false,message:'Install Node.js 20 or newer.'}]},1);
  else if(source&&!existsSync(join(project,'dist','cli.js')))report({ready:false,phase:'install',checks:[{id:'build',ok:false,message:'From the checkout, run npm ci and npm run build.'}]},1);
  else {
    const command=source?process.execPath:'democast';
    const prefix=source?[join(project,'dist','cli.js')]:[];
    const result=spawnSync(command,[...prefix,'doctor','--json','--browser',options.browser,'--scope',options.scope,...['mode','language','tts-provider'].flatMap(k=>options[k]?['--'+k,options[k]]:[])],{cwd:project,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:60000});
    let data;try { data=JSON.parse(result.stdout||''); }catch{}
    if(data&&typeof data.ready==='boolean'&&Array.isArray(data.checks))report({...data,phase:'check',engine:source?'source':'global'},data.ready&&result.status===0?0:1);
    else report({ready:false,phase:'install',checks:[{id:'engine',ok:false,message:source?'The local CLI could not return diagnostics. Rebuild/update the checkout and retry.':'DemoCast is unavailable or does not support structured diagnostics. Install the engine from its actual project repository, then retry with --project <checkout>.'}]},1);
  }
} catch(error) { report({ready:false,error:error.message},1); }
