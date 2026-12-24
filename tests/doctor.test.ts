import { describe, expect, it } from 'vitest';
import { doctor } from '../src/doctor.js';

const dependencies={
  nodeVersion:'20.20.2',chromiumPath:'/test/chromium',home:'/test/home',platform:'darwin',
  exists:()=>true,
  probe:(_command:string,args:string[])=>({ok:true,output:args.includes('diagnose')?'\u007b"ok":true\u007d':args.includes('-filters')?'subtitles':args.includes('-encoders')?'libx264 libvpx-vp9':'version'})
};
describe('offline environment diagnosis',()=>{
  it('does not require a browser or provider keys for an existing-video cover',()=>{
    const report=doctor({scope:'cover',env:{}},{...dependencies,exists:()=>false});
    expect(report.ready).toBe(true);
    expect(report.checks.map(c=>c.id)).toEqual(['node','ffmpeg','ffprobe']);
  });
  it('checks render codecs without requiring browser or provider keys',()=>{
    const report=doctor({scope:'render',env:{}},{...dependencies,exists:()=>false});
    expect(report.ready).toBe(true);
    expect(report.checks.map(c=>c.id)).toEqual(['node','ffmpeg','ffprobe','subtitles','encoders']);
  });
  it('checks only planning prerequisites for planning',()=>{
    const report=doctor({scope:'plan',mode:'standalone',env:{OPENAI_API_KEY:'secret'}},{...dependencies,probe:()=>({ok:false,output:''})});
    expect(report.ready).toBe(true);
    expect(report.checks.some(c=>['ffmpeg','tts-key'].includes(c.id))).toBe(false);
  });
  it('reports missing speech and voice settings without needing a planning key',()=>{
    const report=doctor({scope:'run',env:{DEMOCAST_TTS_PROVIDER:'elevenlabs'}},dependencies);
    expect(report.ready).toBe(false);
    expect(report.checks.find(c=>c.id==='tts-key')?.ok).toBe(false);
    expect(report.checks.find(c=>c.id==='tts-voice')?.ok).toBe(false);
    expect(report.checks.some(c=>c.id.startsWith('planning'))).toBe(false);
  });
  it('checks Tabbit instead of requiring Playwright Chromium',()=>{
    const report=doctor({scope:'plan',mode:'standalone',browser:'tabbit',env:{OPENAI_API_KEY:'secret'}},{...dependencies,exists:path=>path.endsWith('tabbit-cli')});
    expect(report.ready).toBe(true);
  });
  it('does not return configured credential or voice values',()=>{
    const secret='sensitive-example-value';
    const report=doctor({mode:'standalone',env:{DEMOCAST_TTS_PROVIDER:'elevenlabs',OPENAI_API_KEY:secret,ELEVENLABS_API_KEY:secret,DEMOCAST_TTS_VOICE:secret}},dependencies);
    expect(report.ready).toBe(true);
    expect(JSON.stringify(report)).not.toContain(secret);
    expect(report.offline).toBe(true);
  });
  it('requires a compatible model and valid endpoint',()=>{
    const missing=doctor({scope:'plan',mode:'standalone',env:{DEMOCAST_PROVIDER:'openai-compatible',OPENAI_COMPATIBLE_BASE_URL:'bad'}},dependencies);
    expect(missing.ready).toBe(false);
    const configured=doctor({scope:'plan',mode:'standalone',env:{DEMOCAST_PROVIDER:'openai-compatible',OPENAI_COMPATIBLE_BASE_URL:'https://provider.example/v1',DEMOCAST_MODEL:'user-model'}},dependencies);
    expect(configured.ready).toBe(true);
  });
  it('rejects unsupported scope and browser choices',()=>{
    expect(()=>doctor({scope:'unknown'},dependencies)).toThrow('scope');
    expect(()=>doctor({browser:'unknown'},dependencies)).toThrow('browser');
  });
});
