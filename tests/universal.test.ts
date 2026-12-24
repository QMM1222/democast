import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { startSite } from '../examples/universal/site.mjs';
import { samplePlans } from '../examples/universal/plans.mjs';
import { explore } from '../src/explore.js';
import { Plan, confirmPlan, writePlan } from '../src/schema.js';
import { run } from '../src/run.js';

let server: Server, base: string, out: string;
beforeAll(async () => {
  server = await startSite() as Server;
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  out = await mkdtemp(join(tmpdir(), 'democast-universal-'));
});
afterAll(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  if (out) await rm(out, {recursive:true,force:true});
});

describe.sequential('site-independent workflows', () => {
  for (const name of ['docs','catalog','settings']) {
    it(`explores and records ${name} with no target-site adapter or paid API`, async () => {
      const draft = Plan.parse(samplePlans(base)[name]);
      const actions = draft.steps.slice(1).filter(s => !s.action.startsWith('assert_'));
      const result = await explore({url:draft.url,assets:[],viewport:draft.viewport,maxActions:10,
        decide:async (_,history) => history.length < actions.length
          ? actions[history.length] : {action:'done',reason:'fixture_complete'}});
      expect(result.stop_reason).toBe('fixture_complete');
      expect(result.actions.every(a => a.result === 'ok')).toBe(true);
      const expected = name === 'docs' ? 'Getting started' : name === 'catalog' ? 'Notebook — available' : 'Saved: Dark; email updates on';
      expect(result.observations.at(-1)?.text).toContain(expected);

      const path = join(out, `${name}.json`);
      await writePlan(path, draft);
      await confirmPlan(path);
      const recorded = await run({plan:path,out:join(out,name),headless:true,cover_step:draft.steps.at(-1)!.id});
      for (const file of [recorded.video,recorded.subtitled,recorded.cover]) {
        expect((await stat(file!)).size).toBeGreaterThan(0);
      }
      const probe = JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',recorded.video!],{encoding:'utf8'}));
      expect(probe.streams.some((s:any) => s.codec_type === 'video' && s.width === 640 && s.height === 480)).toBe(true);
      const log = (await readFile(join(recorded.out,'run.log'),'utf8')).trim().split('\n').map(x=>JSON.parse(x));
      expect(log.filter(x=>x.event==='step_done')).toHaveLength(draft.steps.length);
      expect(log.some(x=>x.event==='failure')).toBe(false);
    }, 90000);
  }
});
