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
export const mode=z.enum(['assistant','standalone']);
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
 cli.command('observe').requiredOption('--url <url>').description('Inspect a page in a fresh browser without a model or clicks')
  .action(async o=>output(await inspectPage(o.url)));
 cli.command('voices').description('List installed voices for local speech').action(()=>output(voices()));
 cli.command('draft').requiredOption('--input <json>').option('--out <plan>').description('Create a local-first assistant draft from structured JSON without calling a planning API')
  .action(async o=>output(await draft(JSON.parse(await readFile(o.input,'utf8')),o.out)));
 cli.command('validate').alias('validate-plan').requiredOption('--plan <path>').description('Read the complete plan, warnings and review hash')
  .action(async o=>output(await validatePlan(o.plan)));
 cli.command('confirm').requiredOption('--plan <path>').requiredOption('--hash <reviewed-hash>').description('Approve the exact reviewed plan after user consent')
  .action(async o=>{await confirmReviewed(o.plan,o.hash);output({confirmed:true,path:resolve(o.plan),hash:o.hash})});
 cli.command('verify').requiredOption('--out <directory>').option('--repair-from <run>').description('Check an export and optionally repair it once from the original recording')
  .action(async o=>output(await verifyExport(o.out,o.repairFrom)));
}
