import { expect, test, vi } from 'vitest';
import { toast } from '../src/app/ui';
import { createSync } from '../src/data/sync';

vi.mock('../src/app/ui', () => ({ toast: vi.fn() }));

test('pauses polling while hidden, flushes on hide, and refreshes as soon as the page returns', async () => {
  vi.useFakeTimers();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', page);
  vi.stubGlobal('addEventListener', vi.fn());
  try {
    const load = vi.fn(async () => 'server');
    const onHide = vi.fn();
    const sync = createSync({ load, apply: vi.fn(), refreshMs: 1000 });
    sync.start(onHide);
    expect(load).toHaveBeenCalledOnce();

    page.visibilityState = 'hidden';
    page.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(load).toHaveBeenCalledOnce();
    expect(onHide).toHaveBeenCalledOnce();

    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

test('refreshes once after all queued writes finish', async () => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const load = vi.fn(async () => 'server');
  const apply = vi.fn();
  const sync = createSync({ load, apply });
  const nextSave = vi.fn(() => second.promise);

  sync.save(() => first.promise, { refreshAfter: true });
  sync.save(nextSave);
  first.resolve();
  await vi.waitFor(() => expect(nextSave).toHaveBeenCalledOnce());
  expect(load).not.toHaveBeenCalled();

  second.resolve();
  await vi.waitFor(() => expect(apply).toHaveBeenCalledWith('server'));
  expect(load).toHaveBeenCalledOnce();
});

test('discards a load that overlaps an optimistic write and fetches again', async () => {
  const stale = Promise.withResolvers<string>();
  const write = Promise.withResolvers<void>();
  const load = vi.fn(async () => 'fresh').mockReturnValueOnce(stale.promise);
  const apply = vi.fn();
  const sync = createSync({ load, apply });

  const loading = sync.refresh();
  expect(sync.refresh()).toBe(loading);
  sync.save(() => write.promise);
  stale.resolve('stale');
  await loading;
  expect(apply).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledOnce();

  write.resolve();
  await vi.waitFor(() => expect(apply).toHaveBeenCalledWith('fresh'));
  expect(apply).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledTimes(2);
});

test('reconciles a failed save even when a tracked request settles last', async () => {
  vi.mocked(toast).mockClear();
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const request = Promise.withResolvers<void>();
    const load = vi.fn(async () => 'server');
    const apply = vi.fn();
    const sync = createSync({ load, apply });
    const tracked = sync.track(request.promise);

    sync.save(async () => {
      throw new Error('Save failed');
    });
    await vi.waitFor(() => expect(warning).toHaveBeenCalledOnce());
    expect(load).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();

    request.resolve();
    await tracked;
    await vi.waitFor(() => expect(apply).toHaveBeenCalledWith('server'));
    expect(toast).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledOnce();
  } finally {
    warning.mockRestore();
  }
});
