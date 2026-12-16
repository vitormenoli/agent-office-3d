import { afterEach, describe, expect, it, vi } from 'vitest';
import { NativeRouteWatchdog } from '../server/interaction/route-watchdog.ts';
afterEach(() => vi.useRealTimers());
describe('Recovery of a missing voice routing call', () => {
  it('waits for a follow-up question instead of reminding the model to repeat a stop request', async () => {
    vi.useFakeTimers(); const reminder = vi.fn();
    const route = new NativeRouteWatchdog(reminder, () => true);
    route.input('Please interrupt the previous answer.'); route.outputEnd();
    await vi.advanceTimersByTimeAsync(600); expect(reminder).not.toHaveBeenCalled();
    route.input('Now explain the goal.'); route.outputEnd();
    await vi.advanceTimersByTimeAsync(600); expect(reminder).toHaveBeenCalledTimes(1); route.close();
  });
  it('recovers one undelivered interruption and never repeats a dispatched task', async () => {
    vi.useFakeTimers(); const reminder = vi.fn();
    const route = new NativeRouteWatchdog(reminder, () => true);
    route.input('Edite o cabeçalho.'); expect(route.dispatched()).toBe(true); expect(route.dispatched()).toBe(false); route.outputEnd();
    await vi.advanceTimersByTimeAsync(5000); expect(reminder).not.toHaveBeenCalled();
    route.onset(); route.input('Pare, agora explique'); route.input('só o objetivo.'); route.outputEnd();
    await vi.advanceTimersByTimeAsync(600); expect(reminder).toHaveBeenCalledExactlyOnceWith('Pare, agora explique só o objetivo.');
    route.outputEnd(); await vi.advanceTimersByTimeAsync(5000); expect(reminder).toHaveBeenCalledTimes(1);
    route.dispatched(); route.close();
  });
  it('keeps a request across mic pauses and waits while the user is talking', async () => {
    vi.useFakeTimers(); const reminder = vi.fn(); let quiet = false;
    const route = new NativeRouteWatchdog(reminder, () => quiet);
    route.input('Explique'); route.onset(); route.input('o projeto.'); route.outputEnd();
    await vi.advanceTimersByTimeAsync(1200); expect(reminder).not.toHaveBeenCalled();
    quiet = true; await vi.advanceTimersByTimeAsync(600);
    expect(reminder).toHaveBeenCalledWith('Explique o projeto.'); route.close();
  });
  it('clears content and cancels timers when the voice session closes', async () => {
    vi.useFakeTimers(); const reminder = vi.fn();
    const route = new NativeRouteWatchdog(reminder, () => true);
    route.input('Pergunta.'); route.outputEnd(); route.close();
    await vi.advanceTimersByTimeAsync(10000); expect(reminder).not.toHaveBeenCalled();
  });
});
