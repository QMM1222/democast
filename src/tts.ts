import {speechSettings} from './services.js';
import {voices,chooseVoice,speakLocal} from './local-voice.js';
import { writeFile } from 'node:fs/promises';
import OpenAI from 'openai';
import { GoogleGenAI } from '@google/genai';
import { requireEnv } from './config.js';
import type { PlanType } from './schema.js';
export async function synthesize(text:string,path:string,plan:PlanType,localVoice?:string){
 const {tts_provider:provider,tts_model:model,tts_voice:voice}=speechSettings(plan,{});
 if(provider==='local')return speakLocal(text,path,localVoice??chooseVoice(voices(),plan.language,voice));
 if(provider==='openai'){const c=new OpenAI({apiKey:requireEnv('OPENAI_API_KEY')});const response=await c.audio.speech.create({model:model!,voice:voice!,input:text,response_format:'mp3'});await writeFile(path,Buffer.from(await response.arrayBuffer()));}
 else if(provider==='elevenlabs'){if(!voice)throw Error('Set a voice ID for ElevenLabs');const response=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}`,{method:'POST',headers:{'xi-api-key':requireEnv('ELEVENLABS_API_KEY'),'Content-Type':'application/json'},body:JSON.stringify({text,model_id:model})});if(!response.ok)throw Error(`ElevenLabs HTTP ${response.status}`);await writeFile(path,Buffer.from(await response.arrayBuffer()));}
 else if(provider==='google'){const client=new GoogleGenAI({apiKey:process.env.GEMINI_API_KEY||requireEnv('GOOGLE_API_KEY')});const res=await client.models.generateContent({model:model!,contents:[{parts:[{text}]}],config:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:voice}}}}});const part=res.candidates?.[0]?.content?.parts?.find(x=>x.inlineData)?.inlineData;if(!part?.data)throw Error('Google TTS returned no audio');const pcm=Buffer.from(part.data,'base64');const header=Buffer.alloc(44);header.write('RIFF');header.writeUInt32LE(36+pcm.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(24000,24);header.writeUInt32LE(48000,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(pcm.length,40);await writeFile(path,Buffer.concat([header,pcm]));}
 else throw Error(`Unsupported TTS provider ${provider}`);
}
