const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../3wa_netflix/subtitle-core.js');
const { test } = require('node:test');

const txt = (nodeValue) => Object.freeze({ nodeType: 3, nodeValue });
const el = (nodeName, ...childNodes) => Object.freeze({
  nodeType: 1, nodeName, childNodes: Object.freeze(childNodes),
});

test('read native subtitle line breaks without mutating the source', () => {
  const a = el('DIV', el('SPAN', txt('First & second'), el('BR'), txt('Third')), el('BR'), el('BR'), el('I', txt('Fourth')));
  const b = el('DIV', txt('Fifth'));
  const nodes = Object.freeze([a, b]);
  const before = JSON.stringify(nodes);
  assert.equal(core.readNativeSubtitleText(nodes), 'First & second\nThird\n\nFourth\nFifth');
  assert.equal(core.readNativeSubtitleText(nodes), 'First & second\nThird\n\nFourth\nFifth');
  assert.equal(JSON.stringify(nodes), before);
  assert.equal(core.readNativeSubtitleText([]), '');
});

test('primary DOM fallback never injects a line-break marker', () => {
  const background = fs.readFileSync(path.join(__dirname, '../3wa_netflix/background.js'), 'utf8');
  assert.equal(background.includes('__3WA__N__'), false);
  assert.match(background, /window\['lastWord_a'\] = appClass.method.readNativeSubtitleText\(/);
});
