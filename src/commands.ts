import {services} from './services.js';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import type {Command} from 'commander';
import {confirmReviewed,draft,inspectPage,validatePlan} from './review.js';
import {verifyExport} from './render.js';
import {voices} from './local-voice.js';

export function output(value:any){
 console.log(JSON.stringify(value,null,2));
 if((value?.quality??value)?.status==='failed')process.exitCode=1;
}
export const mode=z.enum(['auto','assistant','standalone']);
export function addCommands(cli:Command){
 for(const [name,path,description] of [
  ['setup','../scripts/setup.mjs','Check dependencies and install Chromium if needed. Options: --language zh, --check-only, --install-system'],
  ['demo','../examples/assistant/demo.mjs','Review and record a free local sample. Options: --zh, --tabbit'],
  ['install-skill','../scripts/install-skill.mjs','Copy the bundled assistant skill with --dest <skills-directory>']
 ]){
  cli.command(name).description(description).allowUnknownOption().allowExcessArguments().action((_opts,cmd)=>{
   const result=spawnSync(process.execPath,[fileURLToPath(new URL(path,import.meta.url)),...cmd.args],{stdio:'inherit'});
   if(result.error)throw result.error;
   process.exitCode=result.status??1;
  });
 }
 cli.command('services').description('Preview planning and speech choices without API calls')
  .option('--mode <mode>','auto, assistant or standalone').option('--provider <provider>').option('--model <model>')
  .option('--no-assistant').option('--allow-api').option('--language <language>').option('--tts-provider <provider>').option('--voice <voice>').option('--tts-model <model>')
  .action(o=>output(services({...o,assistant_available:o.assistant,allow_api:o.allowApi,tts_provider:o.ttsProvider,tts_voice:o.voice,tts_model:o.ttsModel})));
 cli.command('observe').requiredOption('--url <url>').description('Inspect a page in a fresh browser without a model or clicks')
  .action(async o=>output(await inspectPage(o.url)));
 cli.command('voices').description('List installed voices for local speech').action(()=>output(voices()));
 cli.command('draft').requiredOption('--input <json>').option('--out <plan>')
  .option('--tts-provider <provider>').option('--voice <voice>').option('--tts-model <model>')
  .description('Create an assistant draft without calling a planning API')
  .action(async o=>{
   const input=JSON.parse(await readFile(o.input,'utf8'));
   if(o.ttsProvider!==undefined){
    if(input.tts_provider!==o.ttsProvider){delete input.tts_model;delete input.tts_voice}
    input.tts_provider=o.ttsProvider;
   }
   if(o.voice!==undefined)input.tts_voice=o.voice;
   if(o.ttsModel!==undefined)input.tts_model=o.ttsModel;
   output(await draft(input,o.out));
  });
 cli.command('validate').alias('validate-plan').requiredOption('--plan <path>').description('Read the complete plan, warnings and review hash')
  .action(async o=>output(await validatePlan(o.plan)));
 cli.command('confirm').requiredOption('--plan <path>').requiredOption('--hash <reviewed-hash>').description('Approve the exact reviewed plan after user consent')
  .action(async o=>{await confirmReviewed(o.plan,o.hash);output({confirmed:true,path:resolve(o.plan),hash:o.hash})});
 cli.command('verify').requiredOption('--out <directory>').option('--repair-from <run>').description('Check an export and optionally repair it once from the original recording')
  .action(async o=>output(await verifyExport(o.out,o.repairFrom)));
}
