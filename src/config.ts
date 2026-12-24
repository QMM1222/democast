import 'dotenv/config';
export function viewport(s:string){const m=/^(\d+)x(\d+)$/i.exec(s);if(!m||+m[1]<1||+m[2]<1)throw Error('Viewport must be WIDTHxHEIGHT');return {width:+m[1],height:+m[2]};}
export const defaults=()=>({language:process.env.DEMOCAST_LANGUAGE||'en',viewport:viewport(process.env.DEMOCAST_VIEWPORT||'1280x720'),tts_provider:process.env.DEMOCAST_TTS_PROVIDER||'elevenlabs',tts_voice:process.env.DEMOCAST_TTS_VOICE||undefined,tts_model:process.env.DEMOCAST_TTS_MODEL||undefined});
export function requireEnv(key:string){const value=process.env[key];if(!value)throw Error(`Missing ${key}`);return value;}
