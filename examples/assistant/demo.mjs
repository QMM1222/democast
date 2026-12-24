import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createInterface} from 'node:readline/promises';
import {resolve} from 'node:path';
import {demo} from '../gestures/plan.mjs';
import {draft,confirmReviewed} from '../../dist/review.js';
import {run} from '../../dist/run.js';

const html=await readFile(new URL('../gestures/index.html',import.meta.url));
const server=createServer((req,res)=>{
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
 res.end(html);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
try{
 const zh=process.argv.includes('--zh'),url='http://127.0.0.1:'+server.address().port+'/';
 const sample=demo(url);
 sample.tts_provider='local';
 delete process.env.DEMOCAST_TTS_VOICE;
 delete process.env.DEMOCAST_TTS_MODEL;
 const lines=zh?['欢迎体验本地录制。','向左拖动，让圆环转起来。','把星星拖进画布。','再把它移到右下方。','滑到第二张卡片。','第二张卡片已经显示。']:
  ['Welcome to DemoCast.','Drag left to rotate the ring.','Drop a star onto the canvas.','Move it to the lower right.','Swipe to the next card.','The second card is now visible.'];
 sample.language=zh?'zh':'en';
 sample.steps=sample.steps.filter(s=>['open','rotate','add','move','swipe','result'].includes(s.id)).map((s,i)=>({...s,narration:lines[i]}));
 const dir=resolve('runs','local-demo-'+Date.now());
 const review=await draft(sample,resolve(dir,'plan.json'));
 console.log(JSON.stringify(review,null,2));
 let consent=process.argv.includes('--approve-sample');
 if(!consent&&process.stdin.isTTY){
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{consent=/^(y|yes|确认)$/i.test((await rl.question(zh?'确认录制上述本地样例？[y/N] ':'Record the local sample above? [y/N] ')).trim())}finally{rl.close()}
 }
 if(consent){
  await confirmReviewed(review.path,review.hash);
  const tabbit=process.argv.includes('--tabbit');
  const r=await run({plan:review.path,browser:tabbit?'tabbit':'playwright',headless:!tabbit,out:dir,cover_step:'move'});
  console.log(JSON.stringify(r,null,2));
  if(r.quality.status==='failed')process.exitCode=1;
 }else console.log('No recording. Run npm run demo in an interactive terminal to review and approve.');
}finally{server.close();server.closeAllConnections()}
