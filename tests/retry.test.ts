import { describe, it, expect, vi } from 'vitest';
import { runStepWithRetry } from '../src/run.js';
import type { Page } from 'playwright';
import type { StepType } from '../src/schema.js';

describe('step retries', () => {
  it('retries read-only assertions and logs each failed attempt', async () => {
    const waitFor = vi.fn().mockRejectedValueOnce(new Error('not ready')).mockResolvedValue(undefined);
    const scrollIntoViewIfNeeded = vi.fn().mockResolvedValue(undefined);
    const page = { getByText: () => ({waitFor,scrollIntoViewIfNeeded}), waitForTimeout: vi.fn().mockResolvedValue(undefined) } as unknown as Page;
    const logs: object[] = [];
    await runStepWithRetry(page, {id:'one',action:'assert_visible',target:{text:'Ready'},narration:''}, [], '.', entry => logs.push(entry));
    expect(waitFor).toHaveBeenCalledTimes(2);
    expect(scrollIntoViewIfNeeded).toHaveBeenCalledTimes(1);
    expect(logs).toHaveLength(1);
  });
  it('does not retry a click that may already have submitted', async () => {
    const click = vi.fn().mockRejectedValue(new Error('timeout'));
    const page = {getByText: () => ({click}), waitForTimeout: vi.fn()} as unknown as Page;
    const step:StepType = {id:'one',action:'click',target:{text:'Submit'},narration:''};
    await expect(runStepWithRetry(page,step,[],'.',()=>{})).rejects.toThrow('timeout');
    expect(click).toHaveBeenCalledTimes(1);
  });
});
