import {expect,it} from 'vitest';
import {spawnSync} from 'node:child_process';
import {copyFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

it.each(['passed','review','failed','missing-file','missing-result','broken-setup','invalid-language'])('first run handles %s',scenario=>{
  const root=mkdtempSync(join(tmpdir(),'DemoCast acceptance '));
  try{
    for(const dir of ['scripts','examples/assistant','node_modules/playwright'])mkdirSync(join(root,dir),{recursive:true});
    copyFileSync('scripts/first-run.mjs',join(root,'scripts/first-run.mjs'));
    writeFileSync(join(root,'node_modules/playwright/cli.js'),'');
    writeFileSync(join(root,'scripts/setup.mjs'),scenario==='broken-setup'?'process.exit(1)':'');
    writeFileSync(join(root,'examples/assistant/demo.mjs'),`
      import {mkdirSync,writeFileSync} from 'node:fs';
      if(process.argv.slice(2).join(' ')!=='--approve-sample --zh')process.exit(2);
      const path='runs/local-demo-123/';
      mkdirSync(path,{recursive:true});
      writeFileSync(path+'quality.json',JSON.stringify({status:'${['review','failed'].includes(scenario)?scenario:'passed'}',assertions:${scenario==='missing-result'?'[]':'["result"]'}}));
      for(const name of ['output.mp4','output-subtitled.mp4','captions.srt','captions.vtt','review.jpg'])
        writeFileSync(path+name,name==='review.jpg'&&'${scenario}'==='missing-file'?'':'ok');
    `);
    const r=spawnSync(process.execPath,['scripts/first-run.mjs','--language',scenario==='invalid-language'?'bad':'zh'],{cwd:root,encoding:'utf8',env:{...process.env,npm_execpath:'unused'}});
    expect(r.status).toBe(scenario==='passed'?0:1);
    expect(r.stdout.includes('"acceptance":"passed"')).toBe(scenario==='passed');
  }finally{rmSync(root,{recursive:true,force:true})}
});
