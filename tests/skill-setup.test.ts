import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const installer=resolve('scripts/install-skill.mjs');
const checker=resolve('skills/democast/scripts/check-environment.mjs');
let dir:string;
beforeAll(async()=>{dir=await mkdtemp(join(tmpdir(),'democast skill setup '));});
afterAll(async()=>{if(dir)await rm(dir,{recursive:true,force:true});});

describe('distributable companion skill',()=>{
  it('installs the complete skill and refuses to overwrite an existing installation',async()=>{
    const dest=join(dir,'host skills');
    const first=spawnSync(process.execPath,[installer,'--dest',dest],{encoding:'utf8'});
    expect(first.status).toBe(0);
    expect(await readFile(join(dest,'democast','SKILL.md'),'utf8')).toContain('name: democast');
    expect(await readFile(join(dest,'democast','references','setup.md'),'utf8')).toContain('npm ci');
    await writeFile(join(dest,'democast','user-settings.txt'),'preserve');
    const second=spawnSync(process.execPath,[installer,'--dest',dest],{encoding:'utf8'});
    expect(second.status).toBe(1);
    expect(await readFile(join(dest,'democast','user-settings.txt'),'utf8')).toBe('preserve');
  });
  it('detects an unbuilt checkout without invoking another global installation',async()=>{
    const project=join(dir,'unbuilt project');await mkdir(project);
    await writeFile(join(project,'package.json'),JSON.stringify({name:'democast'}));
    const result=spawnSync(process.execPath,[checker,'--project',project],{encoding:'utf8'});
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).checks[0].id).toBe('build');
  });
  it('passes browser/scope and the correct working directory to the chosen engine',async()=>{
    const project=join(dir,'configured project');await mkdir(join(project,'dist'),{recursive:true});
    await writeFile(join(project,'package.json'),JSON.stringify({name:'democast'}));
    await writeFile(join(project,'.env'),'USER_PRIVATE_VALUE=do-not-change\n');
    await writeFile(join(project,'dist','cli.js'),`console.log(JSON.stringify({ready:true,checks:[],cwd:process.cwd(),args:process.argv.slice(2)}));`);
    const result=spawnSync(process.execPath,[checker,'--project',project,'--browser','tabbit','--scope','cover'],{encoding:'utf8'});
    expect(result.status).toBe(0);
    const report=JSON.parse(result.stdout);
    expect(await realpath(report.cwd)).toBe(await realpath(project));
    expect(report.args).toEqual(['doctor','--json','--browser','tabbit','--scope','cover']);
    expect(await readFile(join(project,'.env'),'utf8')).toBe('USER_PRIVATE_VALUE=do-not-change\n');
    expect(result.stdout).not.toContain('do-not-change');
  });
  it('reports unavailable engine in an empty environment',()=>{
    const result=spawnSync(process.execPath,[checker],{cwd:dir,encoding:'utf8',env:{PATH:dir}});
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).checks[0].id).toBe('engine');
  });
});
