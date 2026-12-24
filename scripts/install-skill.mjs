#!/usr/bin/env node
import { cp, access, mkdir } from 'node:fs/promises';
import { resolve, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

try {
  if(process.argv.length!==4||process.argv[2]!=='--dest')throw Error('Usage: node scripts/install-skill.mjs --dest <host-skills-directory>');
  const source=fileURLToPath(new URL('../skills/democast',import.meta.url));
  const parent=resolve(process.argv[3]),target=join(parent,'democast');
  if(target===source||target.startsWith(source+sep))throw Error('Choose a host skills directory outside the bundled skill.');
  let exists=false;try{await access(target);exists=true;}catch{}
  if(exists)throw Error(`Destination already exists; review it before updating: ${target}`);
  await mkdir(parent,{recursive:true});
  await cp(source,target,{recursive:true,force:false,errorOnExist:true});
  console.log(`Installed skill: ${target}`);
  console.log('Reload skills in your host if needed. This installs instructions and a checker; engine setup is separate.');
}catch(error){console.error(error.message);process.exitCode=1;}
