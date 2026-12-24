import {execFile,execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

export type Voice={name:string;locale:string};
const winInit=`[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Console]::InputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer;`;
const winArgs=['-NoProfile','-NonInteractive','-Command'];
export function voiceProbe(platform:string):[string,string[]]{
 if(platform==='darwin')return ['say',['-v','?']];
 if(platform==='win32')return ['powershell.exe',[...winArgs,winInit+`$s.GetInstalledVoices() | Where-Object Enabled | ForEach-Object { $_.VoiceInfo.Name + "|" + $_.VoiceInfo.Culture.Name }`]];
 return ['espeak-ng',['--voices']];
}
export function parseVoices(platform:string,text:string):Voice[]{
 const voices:Voice[]=[];
 for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
  const m=platform==='darwin'?line.match(/^(.+?)\s+([a-z]{2,3}_\w+)\s+#/):
   platform==='win32'?line.match(/^(.+)\|([\w-]+)$/):line.match(/^\s*\d+\s+([\w-]+)\s+/);
  if(m)voices.push({name:m[1].trim(),locale:(m[2]||m[1]).replace(/_/g,'-')});
 }
 return voices;
}
export function voices(){
 const [command,args]=voiceProbe(process.platform);
 try{return parseVoices(process.platform,execFileSync(command,args,{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']}))}
 catch{throw Error('Local speech unavailable. Install '+command+' and a matching system voice. Run democast voices.')}
}
export function chooseVoice(list:Voice[],language:string,name?:string){
 if(name){
  if(!list.some(v=>v.name===name))throw Error('Local voice is not installed. Run democast voices.');
  return name;
 }
 const lang=language.toLowerCase().replace(/_/g,'-');
 const aliases:Record<string,string>={chinese:'zh-cn','中文':'zh-cn','简体中文':'zh-cn',english:'en-us','英文':'en-us',zh:'zh-cn',en:'en-us'};
 const locale=aliases[lang]||lang;
 const preferred:Record<string,string>={'zh-cn':'Tingting','en-us':'Samantha','zh-tw':'Meijia','zh-hk':'Sinji'};
 const exact=list.filter(v=>v.locale.toLowerCase()===locale);
 const pick=exact.find(v=>v.name===preferred[locale])||exact[0]||
   list.find(v=>v.locale.split('-')[0].toLowerCase()===locale.split('-')[0] || (locale==='zh-cn'&&v.locale==='cmn'));
 if(!pick)throw Error('No local voice for '+language+'. Install a matching voice or select one from democast voices.');
 return pick.name;
}

export async function speakLocal(text:string,path:string,voice:string){
 const output=resolve(path);
 let command='espeak-ng',args=['--stdin','-v',voice,'-w',output];
 if(process.platform==='darwin'){
  command='say';args=['-v',voice,'-o',output,'--file-format=WAVE','--data-format=LEI16@22050'];
 }else if(process.platform==='win32'){
  command='powershell.exe';
  args=[...winArgs,winInit+`try { $s.SelectVoice($env:DC_LOCAL_VOICE); $s.SetOutputToWaveFile($env:DC_LOCAL_OUT); $s.Speak([Console]::In.ReadToEnd()) } finally { $s.Dispose() }`];
 }
 // Text is data, never part of a command, script or argument list.
 await new Promise<void>((ok,fail)=>{
  const child=execFile(command,args,{timeout:120000,env:{...process.env,DC_LOCAL_VOICE:voice,DC_LOCAL_OUT:output}},err=>{
   if(err)fail(Error('Local speech failed. Check the voice and output directory. No cloud fallback was used.'));
   else ok();
  });
  child.stdin?.on('error',fail);
  child.stdin?.end(text);
 });
}
