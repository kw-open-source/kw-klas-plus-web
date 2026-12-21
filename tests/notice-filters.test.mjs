import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTypeScript } from './load-typescript.mjs';

const { readNoticeFilters, noticeFilterKey } =
  await loadTypeScript(new URL('../lib/noticeFilters.ts', import.meta.url));

test('stored filters preserve an explicit all-boards selection and disabled pin priority', () => {
  const saved = { boards: [], category: '', pinned: false };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let value = JSON.stringify(saved);
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem(key) { assert.equal(key, noticeFilterKey); return value; },
    } });
    assert.deepEqual(readNoticeFilters(), saved);
    value = JSON.stringify({ ...saved, boards: ['ee', 'kw', 'ee'] });
    assert.deepEqual(readNoticeFilters().boards, ['ee', 'kw']);
    value = '{';
    assert.deepEqual(readNoticeFilters(), { boards: ['kw'], category: '', pinned: true });
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
