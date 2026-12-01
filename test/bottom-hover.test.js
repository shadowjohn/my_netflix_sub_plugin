const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const bg = fs.readFileSync(require('node:path').join(__dirname, '../3wa_netflix/background.js'), 'utf8');

test('hovering lower video does not block subtitle capture, but native controls do', () => {
  const handler = bg.match(/appClass\.flag\.mouse\.X = [^\n]+\n[\s\S]*?(?=\s*\}\);)/)[0];
  const flag = { mouse: {} };
  for (const targetIsControl of [false, true]) {
    vm.runInNewContext(handler, {
      appClass: { flag }, window: {}, $: () => ({ height: () => 1000 }),
      e: { originalEvent: { screenX: 100, screenY: 1500, clientX: 100, clientY: 920 },
        target: { closest: selector => targetIsControl && selector.includes('[data-uia=') ? {} : null } },
    });
    assert.equal(flag.inControl, targetIsControl);
    assert.equal(flag.mouse.Y, 920);
  }
});

test('timeline hover releases the subtitle capture lock without another mousemove', () => {
  const timer = bg.match(/window\['isPlayTimeLineTimeout'\] = setTimeout\(function \(\) \{([\s\S]*?)\}, 2000\);/);
  assert.ok(timer);
  const flag = { isPlayTimeLine: true, timeLineSliding: true };
  vm.runInNewContext(timer[1], { appClass: { flag } });
  assert.equal(flag.isPlayTimeLine, false);
  assert.equal(flag.timeLineSliding, false);
});
