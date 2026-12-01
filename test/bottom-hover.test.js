const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const bg = fs.readFileSync(require('node:path').join(__dirname, '../3wa_netflix/background.js'), 'utf8');

test('empty space below the timeline does not hold native subtitle capture', () => {
  const source = bg.match(/isOverNativeControl: function[\s\S]*?(?=            requestNativeSubtitle:)/)?.[0];
  assert.ok(source, 'read the current pointer target when checking subtitle capture');
  const flag = { mouse: { X: 400, Y: 915 }, timeLineSliding: false };
  const video = { seeking: false };
  let target;
  const document = { elementFromPoint: (x, y) => { assert.deepEqual([x, y], [400, 915]); return target; } };
  const appClass = { flag };
  appClass.method = vm.runInNewContext('({' + source + '})', { appClass, document, $: () => [video] });
  const nativeControl = selector => ({ closest: selectors => selectors.includes(selector) ? {} : null });

  target = nativeControl("[data-uia='controls-standard'],");
  assert.equal(appClass.method.canSwitchNativeSubtitle(), true);
  target = nativeControl("[data-uia='timeline-bar']");
  assert.equal(appClass.method.canSwitchNativeSubtitle(), false);
  target = nativeControl("[data-uia='controls-standard'] :is(button");
  assert.equal(appClass.method.canSwitchNativeSubtitle(), false);
  target = nativeControl("[data-uia='scrubber-rail']");
  assert.equal(appClass.method.canSwitchNativeSubtitle(), false);
  target = null;
  flag.timeLineSliding = true;
  assert.equal(appClass.method.canSwitchNativeSubtitle(), false);
  flag.timeLineSliding = false;
  video.seeking = true;
  assert.equal(appClass.method.canSwitchNativeSubtitle(), false);
});

test('timeline hover releases the subtitle capture lock without another mousemove', () => {
  const timer = bg.match(/window\['isPlayTimeLineTimeout'\] = setTimeout\(function \(\) \{([\s\S]*?)\}, 2000\);/);
  assert.ok(timer);
  const flag = { isPlayTimeLine: true, timeLineSliding: true };
  vm.runInNewContext(timer[1], { appClass: { flag } });
  assert.equal(flag.isPlayTimeLine, false);
  assert.equal(flag.timeLineSliding, false);
});

test('the lower video band is used for waking the timeline, not for blocking subtitle capture', () => {
  const source = bg.match(/isNativeBarWakeArea: function[\s\S]*?(?=            canSwitchNativeSubtitle:)/)?.[0];
  assert.ok(source);
  const appClass = { flag: { mouse: { X: 400, Y: 915 } } };
  const $ = () => [{ getBoundingClientRect: () => ({ left: 100, right: 900, top: 100, bottom: 1000, height: 900 }) }];
  const { isNativeBarWakeArea } = vm.runInNewContext('({' + source + '})', { appClass, $ });
  assert.equal(isNativeBarWakeArea(), true);
  for (const [X, Y] of [[400, 700], [950, 915], [400, 1001]]) {
    Object.assign(appClass.flag.mouse, { X, Y });
    assert.equal(isNativeBarWakeArea(), false);
  }
  const menuGuard = bg.match(/else if \(\s*[^\n]*episode-preview[\s\S]*?(?=\) \{)/)?.[0];
  assert.doesNotMatch(menuGuard, /isNativeBarWakeArea/);
  const switchGuard = bg.match(/canSwitchNativeSubtitle: function[\s\S]*?(?=            playerSubtitleRequest:)/)?.[0];
  assert.doesNotMatch(switchGuard, /isNativeBarWakeArea/);
});

test('a trusted mouse entering the lower video wakes missing native timeline once', () => {
  const sources = ['../3wa_netflix/background.js', '../firefox_extension/3wa_netflix/content.js'];
  for (const file of sources) {
    const script = fs.readFileSync(require('node:path').join(__dirname, file), 'utf8');
    const source = script.match(/isNativeBarWakeArea: function[\s\S]*?(?=            canSwitchNativeSubtitle:)/)?.[0];
    assert.match(script, /\.on\("pointermove\.myNetflixNativeBar",[\s\S]*?wakeNativeBar\(e\.originalEvent\)/, file);

    const dispatched = [];
    let hasTimeline = true;
    const button = { getClientRects: () => [1], dispatchEvent: event => dispatched.push(event) };
    const controls = { querySelector: selector => selector.startsWith('button') ? button : hasTimeline ? {} : null };
    class Video {
      closest() { return { querySelector: () => controls }; }
      getBoundingClientRect() { return { left: 100, right: 900, bottom: 1000, height: 900 }; }
    }
    const video = new Video();
    const appClass = { flag: {} };
    appClass.method = vm.runInNewContext('({' + source + '})', {
      appClass, $: () => [video], HTMLVideoElement: Video,
      PointerEvent: class { constructor(type, init) { Object.assign(this, init, { type }); } },
    });
    const move = (changes = {}) => appClass.method.wakeNativeBar({
      isTrusted: true, pointerType: 'mouse', buttons: 0, pointerId: 1,
      isPrimary: true, target: video, clientX: 400, clientY: 920, ...changes,
    });
    move();
    hasTimeline = false;
    move({ isTrusted: false });
    move({ pointerType: 'touch' });
    move({ buttons: 1 });
    move({ target: button });
    move({ clientY: 700 });
    assert.equal(dispatched.length, 0, file);

    move();
    move();
    assert.equal(dispatched.length, 1, file);
    const [event] = dispatched;
    assert.equal(event.type, 'pointerout');
    assert.equal(event.relatedTarget, video);
    assert.equal(event.bubbles, true);
    move({ clientY: 700 });
    move();
    assert.equal(dispatched.length, 2, file);
  }
});
