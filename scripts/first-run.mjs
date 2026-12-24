import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const root=fileURLToPath(new URL('../',import.meta.url));
function run(command,args,cwd=root){
  const result=spawnSync(command,args,{cwd,stdio:'inherit'});
  if(result.error || result.status!==0) throw Error('Step failed: '+args.join(' ')+'. Check the preceding diagnostics.');
}
function main(){
  const {values:options}=parseArgs({options:{
    language:{type:'string',default:'en'},'install-system':{type:'boolean'}
  }});
  if(!['en','zh'].includes(options.language)) throw Error('Use --language en or --language zh.');
  if(Number(process.versions.node.split('.')[0])<20 || !process.env.npm_execpath)
    throw Error('Use Node.js 20+ and npm run first-run.');
  // Keep both setup and the bundled acceptance run independent of user defaults.
  Object.assign(process.env,{DEMOCAST_TTS_PROVIDER:'local',DEMOCAST_TTS_VOICE:'',DEMOCAST_TTS_MODEL:''});
  const source=existsSync(join(root,'src/cli.ts'));
  if(!existsSync(join(root,'node_modules'))){
    if(!existsSync(join(root,'package-lock.json'))) throw Error('Use the release ZIP or a source checkout.');
    run(process.execPath,[process.env.npm_execpath,'ci',source?'--include=dev':'--omit=dev','--ignore-scripts','--no-audit','--no-fund']);
  }else if(!existsSync(join(root,'node_modules/playwright/cli.js')) ||
    (source&&!existsSync(join(root,'node_modules/typescript/bin/tsc')))){
    throw Error('Incomplete installation. Extract the release into a fresh directory to retry.');
  }
  run(process.execPath,['scripts/setup.mjs','--mode','assistant','--language',options.language,...(options['install-system']?['--install-system']:[])]);
  const runs=join(root,'runs');
  mkdirSync(runs,{recursive:true});
  const work=mkdtempSync(join(runs,'acceptance-'));
  console.log('Local sample directory:',work);
  run(process.execPath,[join(root,'examples/assistant/demo.mjs'),'--approve-sample',...(options.language==='zh'?['--zh']:[])],work);
  const dir=join(work,'runs');
  const samples=readdirSync(dir).filter(name=>/^local-demo-\d+$/.test(name));
  if(samples.length!==1) throw Error('Expected one fresh local demo.');
  const out=join(dir,samples[0]);
  const report=JSON.parse(readFileSync(join(out,'quality.json'),'utf8'));
  if(report.status!=='passed'||!report.assertions?.includes('result'))
    throw Error('Sample needs inspection. See '+join(out,'quality.json'));
  const files=['output.mp4','output-subtitled.mp4','captions.srt','captions.vtt','review.jpg','quality.json'];
  for(const name of files){
    const info=statSync(join(out,name));
    if(!info.isFile()||!info.size) throw Error('Invalid artifact: '+name);
  }
  console.log(JSON.stringify({acceptance:'passed',out,files}));
}
try{main()}catch(error){console.error(error.message);process.exitCode=1}
