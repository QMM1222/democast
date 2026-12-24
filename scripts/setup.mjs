#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {parseArgs} from 'node:util';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=existsSync(root+'src/cli.ts');
if(source)process.chdir(root);
const {values:o}=parseArgs({options:{
 mode:{type:'string',default:'assistant'},browser:{type:'string',default:'playwright'},
 language:{type:'string',default:'en'},'check-only':{type:'boolean'},'install-system':{type:'boolean'}
}});
function invoke(cmd,args){
 const r=spawnSync(cmd,args,{stdio:'inherit',timeout:600000});
 if(r.error||r.status!==0)throw Error('Unable to run '+cmd+'. Check network and permissions.');
}
function npm(args){
 if(process.env.npm_execpath)invoke(process.execPath,[process.env.npm_execpath,...args]);
 else if(process.platform==='win32')invoke('cmd.exe',['/d','/c','npm',...args]);
 else invoke('npm',args);
}
try{
 if(+process.versions.node.split('.')[0]<20)throw Error('Install Node.js 20+ including npm.');
 if(!['assistant','standalone'].includes(o.mode)||!['playwright','tabbit'].includes(o.browser))throw Error('Invalid mode or browser.');
 if(!o['check-only']){
  if(source){
   if(!existsSync('node_modules/typescript/bin/tsc')||!existsSync('node_modules/playwright/cli.js'))npm(['ci','--include=dev']);
   npm(['run','build']);
  }
  const {chromium}=await import('playwright');
  const {defaults}=await import('../dist/config.js');
  if(o.browser==='playwright'&&!process.env.DEMOCAST_BROWSER_EXECUTABLE_PATH&&!existsSync(chromium.executablePath()))
   invoke(process.execPath,[join(dirname(createRequire(import.meta.url).resolve('playwright/package.json')),'cli.js'),'install','chromium','--no-shell']);
  if(o['install-system']){
   const missing=name=>spawnSync(name,['-version'],{stdio:'ignore'}).error?.code==='ENOENT';
   const packages=missing('ffmpeg')||missing('ffprobe')?['ffmpeg']:[];
   if(process.platform==='linux'&&(o.mode==='assistant'||defaults().tts_provider==='local')&&missing('espeak-ng'))packages.push('espeak-ng');
   if(packages.length){
    if(process.platform==='darwin')invoke('brew',['install',...packages]);
    else if(process.platform==='linux')invoke('apt-get',['install','-y',...packages]);
    else throw Error('Install FFmpeg with libass, libx264 and libvpx-vp9, then restart setup.');
   }
  }
 }
 if(!existsSync(root+'dist/cli.js'))throw Error('Run npm run setup first.');
 const r=spawnSync(process.execPath,[root+'dist/cli.js','doctor','--mode',o.mode,'--browser',o.browser,'--language',o.language],{stdio:'inherit'});
 process.exitCode=r.status??1;
 if(!process.exitCode)console.log('Ready. Try democast demo or democast demo --zh');
 else console.error('Follow the hints above. --install-system optionally uses existing Homebrew or apt-get. No privilege escalation or .env edits.');
}catch(e){console.error(e.message);process.exitCode=1}
