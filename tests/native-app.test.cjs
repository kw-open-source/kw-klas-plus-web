const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadCore(name, dependencies = {}) {
  const filename = path.resolve(__dirname, '../lib/core', name);
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  new Function('module', 'exports', 'require', code)(module, module.exports, id => dependencies[id]);
  return module.exports;
}

test('system tab bar applies only to iOS build 3 and later', () => {
  const { isNativeFeatureCompatible } = loadCore('nativeApp.ts');
  assert.equal(isNativeFeatureCompatible('systemTabBar', { platform: 'ios', version: 2 }), false);
  assert.equal(isNativeFeatureCompatible('systemTabBar', { platform: 'ios', version: 3 }), true);
  assert.equal(isNativeFeatureCompatible('systemTabBar', { platform: 'android', version: 99 }), false);
  assert.equal(isNativeFeatureCompatible('systemTabBar', null), false);
});


test('floating back reserves the header only for a supported iOS document', () => {
  const { installFloatingBack } = loadCore('floatingBack.ts', {
    './nativeApp': loadCore('nativeApp.ts')
  });

  function open(userAgent, route, expectedRoute = route, mainFrame = true, width = '1040px') {
    const href = 'https://klasplus.yuntae.in' + route;
    const dataset = {};
    const view = {
      location: new URL(href),
      navigator: { userAgent },
      document: { documentElement: { dataset } },
      getComputedStyle: () => ({
        getPropertyValue: token => token === '--page-reading' ? '880px' : width
      })
    };
    view.top = mainFrame ? view : {};
    installFloatingBack(view);
    return [view.klasEnableFloatingBack('https://klasplus.yuntae.in' + expectedRoute), dataset.klasFloatingBack];
  }

  assert.deepEqual(open('iOSApp_v9', '/lectureHome'), [1040, '/lectureHome']);
  assert.deepEqual(open('iOSApp_v9', '/lecturePlan'), [880, '/lecturePlan']);
  assert.deepEqual(open('iOSApp_v9', '/boardView?boardNo=1'), [null, undefined]);
  assert.deepEqual(open('iOSApp_v8', '/lectureHome'), [null, undefined]);
  assert.deepEqual(open('AndroidApp_v99', '/lectureHome'), [null, undefined]);
  assert.deepEqual(open('Safari', '/lectureHome'), [null, undefined]);
  assert.deepEqual(open('iOSApp_v9', '/feed'), [null, undefined]);
  assert.deepEqual(open('iOSApp_v9', '/onlineLecture', '/lectureHome'), [null, undefined]);
  assert.deepEqual(open('iOSApp_v9', '/lectureHome', '/lectureHome', false), [null, undefined]);
  assert.deepEqual(open('iOSApp_v9', '/lectureHome', '/lectureHome', true, ''), [null, undefined]);
});

test('combined schedule starts with the native four-tab layout', () => {
  const { isNativeFeatureCompatible } = loadCore('nativeApp.ts');
  for (const [platform, version] of [['android', 38], ['ios', 10]]) {
    assert.equal(isNativeFeatureCompatible('schedule', { platform, version }), true);
    assert.equal(isNativeFeatureCompatible('timetablePreview', { platform, version: version - 1 }), false);
    assert.equal(isNativeFeatureCompatible('timetablePreview', { platform, version }), true);
    assert.equal(isNativeFeatureCompatible('schedule', { platform, version: version - 1 }), false);
  }
});

test('widget mode overrides the saved schedule mode and normal opens restore it', t => {
  const { initialScheduleMode } = loadCore('../timetable/scheduleMode.ts');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const oldWindow = globalThis.window;
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
    if (oldWindow) globalThis.window = oldWindow;
    else delete globalThis.window;
  });
  let saved = 'calendar';
  globalThis.window = { location: { search: '' } };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => saved } });
  assert.equal(initialScheduleMode(), 'calendar');
  window.location.search = '?yearHakgi=2026,2&mode=timetable';
  assert.equal(initialScheduleMode(), 'timetable');
  saved = 'timetable';
  window.location.search = '?mode=calendar';
  assert.equal(initialScheduleMode(), 'calendar');
  window.location.search = '';
  localStorage.getItem = () => { throw new Error('unavailable'); };
  assert.equal(initialScheduleMode(), 'timetable');
});
