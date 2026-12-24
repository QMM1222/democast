import 'dotenv/config';
import type {PlanType} from './schema.js';

const planners=new Map([
 ['openai','gpt-4.1'],['anthropic','claude-sonnet-4-5'],['google','gemini-2.5-flash'],['openai-compatible','']
]);
const speech=new Map<string,{model?:string;voice?:string}>([
 ['local',{}],['elevenlabs',{model:'eleven_multilingual_v2'}],
 ['openai',{model:'gpt-4o-mini-tts',voice:'alloy'}],
 ['google',{model:'gemini-2.5-flash-preview-tts',voice:'Kore'}]
]);
type Speech={tts_provider?:string;tts_model?:string;tts_voice?:string};
type Selection=Speech & {mode?:string;provider?:string;model?:string;assistant_available?:boolean;allow_api?:boolean};

export function planningSettings(input:Selection,env=process.env){
 const provider=input.provider??(env.DEMOCAST_PROVIDER||'openai');
 if(!planners.has(provider))throw Error('Unsupported planning provider');
 const inherit=provider===(env.DEMOCAST_PROVIDER||'openai');
 const model=input.model??((inherit&&env.DEMOCAST_MODEL)||planners.get(provider));
 if(!model?.trim())throw Error('Set DEMOCAST_MODEL or pass --model');
 return {provider,model};
}

export function speechSettings(input:Speech,env=process.env){
 const configured=env.DEMOCAST_TTS_PROVIDER||'local';
 const tts_provider=input.tts_provider??configured;
 const fallback=speech.get(tts_provider);
 if(!fallback)throw Error('Unknown speech provider');
 const inherit=tts_provider===configured;
 const tts_voice=input.tts_voice??((inherit&&env.DEMOCAST_TTS_VOICE)||fallback.voice);
 const tts_model=input.tts_model??((inherit&&env.DEMOCAST_TTS_MODEL)||fallback.model);
 if(tts_voice?.trim()===''||tts_model?.trim()==='')throw Error('Voice and model must not be blank');
 if(tts_provider==='local'&&tts_model)throw Error('Local speech uses --voice, not a TTS model');
 return {tts_provider,tts_voice,tts_model};
}

function summary(planner:{provider:string;model?:string},tts:Speech,language:string,narrated=true){
 const remote=narrated&&tts.tts_provider!=='local';
 return {
  planning:{...planner,cost:planner.provider==='assistant'?'Host assistant usage only':'Planning API may incur charges before recording'},
  speech:{...tts,voice:narrated?tts.tts_voice||(remote?'Voice ID required':'Automatic ('+language+')'):'No narration',
   cost:remote?'Narration text goes to the selected TTS API and may incur charges':'No speech API charges'}
 };
}

// A read-only recommendation for hosts. Never execute or switch to a paid planner here.
export function planningMode(input:Selection,env=process.env){
 const explicit=input.provider!==undefined||input.model!==undefined;
 if(explicit&&input.mode==='assistant')throw Error('Assistant mode cannot select an API model');
 const requested=explicit?'standalone':input.mode||(env.DEMOCAST_PLANNING_MODE||'auto');
 if(!['auto','assistant','standalone'].includes(requested))throw Error('Invalid planning mode');
 const mode=requested==='auto'?(input.assistant_available===false?'standalone':'assistant'):requested;
 if(mode==='assistant'&&input.assistant_available===false)throw Error('Assistant unavailable. Choose standalone explicitly.');
 if(requested==='auto'&&mode==='standalone'&&!input.allow_api)throw Error('No assistant available. Authorize API planning explicitly.');
 return mode;
}

export function services(input:Selection & {language?:string}={},env=process.env){
 const mode=planningMode(input,env);
 const planner=mode==='assistant'?{provider:'assistant'}:planningSettings(input,env);
 return {mode,command:mode==='assistant'?'draft':'plan',...summary(planner,speechSettings(input,env),input.language||env.DEMOCAST_LANGUAGE||'en')};
}

export function planServices(p:PlanType){
 // Review reads only the saved plan. Never inherit changed preferences at run time.
 const tts=speechSettings(p,{});
 return summary({provider:p.provider||'unknown',model:p.model},tts,p.language,p.steps.some(s=>s.narration.trim()));
}
