// Real stdio transport, isolated server working directory and no tokens.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {ElicitRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdtemp,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

await mkdir('runs',{recursive:true});
const dir=await mkdtemp(resolve('runs','assistant-smoke-'));
const html=await readFile('examples/gestures/index.html');
const server=createServer((_,res)=>{res.setHeader('Content-Type','text/html');res.end(html)});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const url='http://127.0.0.1:'+server.address().port+'/';
const host=new Client({name:'local-smoke',version:'1'},{capabilities:{elicitation:{form:{}}}});
let approved=false,asks=0;
host.setRequestHandler(ElicitRequestSchema,async()=>{
 asks++;
 return approved?{action:'accept',content:{approve:true}}:{action:'decline'};
});
async function call(name,args={},err=false){
 const r=await host.callTool({name,arguments:args},undefined,{timeout:180000});
 const raw=r.content[0].text;
 assert.equal(!!r.isError,err,raw.slice(0,500));
 if(args.include_sheet)assert.equal(r.content[1]?.type,'image');
 console.log(name,err?'rejected as expected':'ok');
 if(!err)return JSON.parse(raw);
}
try{
 await host.connect(new StdioClientTransport({command:process.execPath,args:[resolve('dist/cli.js'),'mcp'],cwd:dir,env:{DEMOCAST_LOCK:dir+'/task.lock',PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH||''}}));
 assert.ok((await call('doctor')).ready);
 assert.ok((await call('voices')).length>0);
 const obs=await call('observe',{url});
 assert.equal(obs.canvases[0].css,'canvas#orbit');
 const d=await call('draft',{input:{url,feature:'Swipe',steps:[
  {id:'open',action:'goto',url,narration:'Welcome to the gesture studio.'},
  {id:'swipe',action:'drag',target:{css:'#slides'},input:'touch',from:{x:.85,y:.5},to:{x:.15,y:.5},durationMs:900,narration:'Swipe left to see the next card.'},
  {id:'result',action:'assert_text',target:{css:'#swipe'},value:'2 / 3',narration:'The second card is now visible.'}
 ]}});
 const plan=d.path;
 assert.equal(d.plan.tts_provider,'local');
 await call('run',{plan},true);
 const args={plan,hash:d.hash,approved:true};
 await call('confirm',{...args,approved:false},true);
 await call('confirm',args,true);
 assert.equal(asks,1);
 d.plan.steps[1].durationMs=1100;
 await writeFile(plan,JSON.stringify(d.plan));
 await call('confirm',args,true);
 assert.equal(asks,1);
 const review=await call('validate_plan',{plan});
 args.hash=review.hash;approved=true;
 await call('confirm',args);
 assert.equal(asks,2);
 await call('confirm',args,true);
 const out=dir+'/out';
 const r=await call('run',{plan,out,cover_step:'result'});
 assert.equal(r.quality.status,'passed');
 await call('verify',{out,include_sheet:true});
 await writeFile(out+'/captions.srt','corrupt');
 await call('verify',{out},true);
 assert.equal((await call('verify',{out,repair_from:out})).status,'passed');
 console.log('MCP PASS',out);
}finally{await host.close();server.close();server.closeAllConnections()}
