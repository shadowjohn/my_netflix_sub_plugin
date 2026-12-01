const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const bg = fs.readFileSync(require('node:path').join(__dirname, '../3wa_netflix/background.js'), 'utf8');

test('native fallback only clicks an available track and trusts a confirmed native selection', () => {
  const source = bg.match(/getNativeSubtitleRow: function[\s\S]*?(?=            readNativeSubtitleText:)/);
  assert.ok(source, 'native source must be checked before reading fallback');
  const flag = { inControl: false, timeLineSliding: false };
  const video = { seeking: false };
  let rows = [], selected = '', clicks = 0, pending = [], movie = 'A', menuOpen = true;
  const appClass = { flag };
  const $ = selector => selector === 'video' ? [video] : !selector.endsWith(' li') ? { length: Number(menuOpen) } : {
    filter: predicate => ({ get: () => rows.find(row => predicate.call(row)) })
  };
  const row = (key, checked) => ({
    getAttribute: name => name === 'data-uia' ? (checked ? 'subtitle-item-selected-' : 'subtitle-item-') + key : null,
    click: () => { clicks++; selected = key; }
  });
  let now = 1000;
  const methods = vm.runInNewContext('({' + source[0] + '})', { appClass, $, Date: { now: () => now } });
  appClass.method = Object.assign(methods, {
    getMovieID: () => movie,
    setSubtitleCapturePending: (...args) => pending.push(args)
  });

  assert.equal(methods.requestNativeSubtitle('sub2', 'English'), false);
  assert.deepEqual(pending, []);
  rows = [row('Chinese', true), row('English', false)];
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), false);
  flag.inControl = true;
  assert.equal(methods.requestNativeSubtitle('sub2', 'English'), false);
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), false);
  assert.equal(methods.requestNativeSubtitle('sub1', 'Chinese'), true);
  assert.equal(methods.canReadNativeSubtitle('A', 'Chinese'), true);
  flag.timeLineSliding = true;
  assert.equal(methods.canReadNativeSubtitle('A', 'Chinese'), true);
  assert.equal(clicks, 0);
  flag.timeLineSliding = false;
  flag.inControl = false;
  assert.equal(methods.requestNativeSubtitle('sub2', 'English'), true);
  assert.equal(clicks, 1);
  assert.equal(selected, 'English');
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), false);
  rows = [row('Chinese', false), row('English', true)];
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), true);
  assert.equal(methods.requestNativeSubtitle('sub1', 'Chinese'), false, 'an in-flight secondary capture must not be interrupted by the primary');
  assert.equal(methods.requestNativeSubtitle('sub2', 'English'), true);
  assert.deepEqual(pending, [['sub2', 'English']]);
  rows = [];
  menuOpen = false;
  flag.inControl = true;
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), true);
  assert.equal(methods.canReadNativeSubtitle('A', 'Chinese'), false);
  assert.equal(methods.requestNativeSubtitle('sub2', 'English'), true);
  assert.equal(clicks, 1);
  menuOpen = true;
  rows = [row('Chinese', true), row('English', false)];
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), false);
  menuOpen = false;
  rows = [];
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), false);
  assert.equal(clicks, 1);
  video.seeking = true;
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), false);
  video.seeking = false;
  movie = 'B';
  assert.equal(methods.canReadNativeSubtitle('A', 'English'), false);
  movie = 'A';
  menuOpen = true;
  flag.inControl = false;
  rows = [row('Chinese', false), row('English', true)];
  now += 1800;
  assert.equal(methods.requestNativeSubtitle('sub1', 'Chinese'), true, 'a missing track can try again after the capture window');
});

test('the capture loop preserves cached rows on hover and never copies the wrong native row', () => {
  const loop = bg.match(/appClass\.flag\.isSubGet = false;\s*var useSub1Xml[\s\S]*?(?=\}, 600\);)/);
  assert.ok(loop);
  for (const [cachedSecondary, hovering, selectedAfterClick, expected] of [
    [true, true, false, 'English XML'],
    [false, true, false, ''],
    [false, false, false, ''],
    [false, false, true, 'English native'],
  ]) {
    const timers = [];
    const flag = { sub1: 'Chinese', sub2: 'English', inControl: hovering };
    let nativeClicks = 0;
    const window = {};
    const method = {
      getMovieID: () => 'A',
      getSubtitleStorageKey: (_, track) => track,
      getMemory: key => key === 'Chinese' ? 'Chinese XML' : cachedSecondary ? 'English XML' : null,
      isSubtitleOffSelected: () => false,
      isSubtitleOffLabel: () => false,
      xmlSubParse: data => data,
      requestNativeSubtitle: () => { if (hovering) return false; nativeClicks++; return true; },
      canReadNativeSubtitle: () => !hovering && selectedAfterClick
    };
    const $ = selector => selector === 'video' ? [{ currentTime: 12 }] :
      selector === '.player-timedtext-text-container' ? { length: 1, eq: () => ({ text: () => selectedAfterClick ? 'English native' : 'Chinese native' }) } :
      { length: 0 };
    vm.runInNewContext('(function () {' + loop[0] + '})()', { appClass: { flag, method }, window, $, setTimeout: fn => timers.push(fn) });
    for (const fn of timers) fn();
    assert.equal(window.lastWord_a, 'Chinese XML');
    assert.equal(window.lastWord_b, expected);
    assert.equal(nativeClicks, cachedSecondary || hovering ? 0 : 1);
  }
});
