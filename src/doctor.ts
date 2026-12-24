import {planningMode,speechSettings} from './services.js';
import {voiceProbe,parseVoices,chooseVoice} from './local-voice.js';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import './config.js';

export type DoctorScope = 'all' | 'plan' | 'run' | 'cover' | 'render';
export type Check = { id: string; ok: boolean; message: string; hint?: string };
type Probe = (command: string, args: string[]) => {ok:boolean; output:string};
type Options = {provider?:string;model?:string;mode?:string;tts_model?:string;tts_provider?:string;language?:string;voice?:string;browser?:string; scope?:string; env?:NodeJS.ProcessEnv};
type Dependencies = {probe:Probe; exists:(path:string)=>boolean; chromiumPath:string; nodeVersion:string; platform:string; home:string};
const probe: Probe = (command,args) => {
  try { return {ok:true,output:execFileSync(command,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:10000,maxBuffer:5_000_000})}; }
  catch { return {ok:false,output:''}; }
};

/** Local checks only: never submits API requests or returns configuration values. */
export function doctor(options:Options = {}, overrides:Partial<Dependencies> = {}) {
  const mode=planningMode(options,options.env||process.env);
  const assistant=mode==='assistant';
  const browser=options.browser||'playwright', scope=options.scope||'all', env=options.env||process.env;
  if(!['playwright','tabbit'].includes(browser))throw Error('Invalid browser choice');
  if(!['all','plan','run','cover','render'].includes(scope))throw Error('Invalid doctor scope; use all, plan, run, cover, or render');
  const deps:Dependencies={probe,exists:existsSync,chromiumPath:chromium.executablePath(),nodeVersion:process.versions.node,platform:process.platform,home:homedir(),...overrides};
  const checks:Check[]=[];
  const add=(id:string,ok:boolean,message:string,hint?:string)=>checks.push({id,ok,message,...(!ok&&hint?{hint}:{})});
  add('node',Number(deps.nodeVersion.split('.')[0])>=20,'Node.js 20 or newer','Install Node.js 20 or newer.');
  if(scope!=='plan'){
    for(const command of ['ffmpeg','ffprobe'])add(command,deps.probe(command,['-version']).ok,`${command} is available`,'Install FFmpeg and ensure ffmpeg and ffprobe are on PATH.');
    if(scope!=='cover'){
      const filters=deps.probe('ffmpeg',['-hide_banner','-filters']);
      add('subtitles',filters.ok&&/\bsubtitles\b/.test(filters.output),'FFmpeg supports hard subtitles','Install an FFmpeg build with libass.');
      const encoders=deps.probe('ffmpeg',['-hide_banner','-encoders']);
      add('encoders',encoders.ok&&/\blibx264\b/.test(encoders.output)&&/\blibvpx-vp9\b/.test(encoders.output),'FFmpeg supports H.264 and VP9 encoding','Install an FFmpeg build with libx264 and libvpx-vp9.');
    }
  }
  if(scope!=='cover'&&scope!=='render'){
    if(browser==='playwright')add('browser',deps.exists(env.DEMOCAST_BROWSER_EXECUTABLE_PATH||deps.chromiumPath),'Playwright Chromium executable exists','From the DemoCast project, run npx playwright install chromium, or configure DEMOCAST_BROWSER_EXECUTABLE_PATH.');
    else {
      const launcher=deps.platform==='win32'?join(env.LOCALAPPDATA||'', 'Tabbit','LocalAgent','bin','tabbit-cli.exe'):join(deps.home,'.local','bin','tabbit-cli');
      let connected=false;
      if(deps.exists(launcher)){const result=deps.probe(launcher,['diagnose']);try{connected=result.ok&&JSON.parse(result.output).ok===true;}catch{}}
      add('browser',connected,'Tabbit CLI and running browser are available','Install/start Tabbit and its supported CLI, then run doctor --browser tabbit again.');
    }
  }
  if(!assistant&&(scope==='all'||scope==='plan')){
    const provider=options.provider||env.DEMOCAST_PROVIDER||'openai';
    const keys:Record<string,string[]>={openai:['OPENAI_API_KEY'],anthropic:['ANTHROPIC_API_KEY'],google:['GEMINI_API_KEY','GOOGLE_API_KEY']};
    if(provider==='openai-compatible'){
      add('planning-model',Boolean(options.model||(provider===env.DEMOCAST_PROVIDER&&env.DEMOCAST_MODEL)),'Compatible planning model is configured','Set DEMOCAST_MODEL.');
      let valid=false;try{valid=['http:','https:'].includes(new URL(env.OPENAI_COMPATIBLE_BASE_URL||'').protocol);}catch{}
      add('planning-endpoint',valid,'Compatible planning endpoint is configured','Set OPENAI_COMPATIBLE_BASE_URL to the provider API base URL. Configure OPENAI_COMPATIBLE_API_KEY if authentication is required.');
    }else if(provider&&Object.hasOwn(keys,provider))add('planning-key',keys[provider].some(k=>Boolean(env[k])),`Planning (${provider}) has an API key configured`,`Set ${keys[provider].join(' or ')}.`);
    else add('planning-provider',false,'Planning provider is unsupported','Choose openai, anthropic, google, or openai-compatible.');
  }
  if(scope==='all'||scope==='run'){
    let speech;
    try{speech=speechSettings({tts_provider:options.tts_provider,tts_voice:options.voice,tts_model:options.tts_model},env)}
    catch{add('tts-provider',false,'Invalid speech settings','Choose local, openai, elevenlabs or google and check voice and model settings.')}
    const provider=speech?.tts_provider;
    const keys:Record<string,string[]>={openai:['OPENAI_API_KEY'],elevenlabs:['ELEVENLABS_API_KEY'],google:['GEMINI_API_KEY','GOOGLE_API_KEY']};
    if(provider==='local'){
      const [cmd,args]=voiceProbe(deps.platform);
      const probe=deps.probe(cmd,args);
      const list=probe.ok?parseVoices(deps.platform,probe.output):[];
      let ok=false;
      try{chooseVoice(list,options.language||env.DEMOCAST_LANGUAGE||'en',speech?.tts_voice);ok=true;}catch{}
      add('local-voice',ok,'Matching offline speech voice is available','Install '+cmd+' and a matching voice, then run democast voices.');
    }else if(provider&&Object.hasOwn(keys,provider))add('tts-key',keys[provider].some(k=>Boolean(env[k])),`TTS (${provider}) has an API key configured`,`Set ${keys[provider].join(' or ')}.`);
    if(provider==='elevenlabs')add('tts-voice',Boolean(speech?.tts_voice),'ElevenLabs voice ID is configured','Set DEMOCAST_TTS_VOICE to your chosen voice ID.');
  }
  return {mode,ready:checks.every(c=>c.ok),browser,scope,offline:true,checks};
}
