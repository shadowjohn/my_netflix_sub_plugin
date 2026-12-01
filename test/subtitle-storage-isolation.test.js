const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const settingsCore = require('../3wa_netflix/settings-core.js');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, '3wa_netflix', 'background.js'), 'utf8');
const pageHook = fs.readFileSync(path.join(root, '3wa_netflix', 'page-hook.js'), 'utf8');

assert.ok(
  background.includes("'my_netflix_auto_history_sidebar': { 'default': 'false' }"),
  'history sidebar must default off'
);

assert.equal(
  background.includes('localStorage.setItem("my_netflix___SUB["+movieID+"]["+subTitle+"]", this.response);'),
  false,
  'legacy XHR hook must not write formal subtitle cache with current page movieID'
);

assert.ok(pageHook.includes('movieIdSource:'), 'page hook must report whether movieId came from manifest or location');

assert.deepEqual(
  settingsCore.resolveSubtitleXmlStorage({
    movieId: '9001',
    movieIdSource: 'location',
    language: 'en',
    xml: '<tt><p begin="0" end="1">A</p></tt>'
  }, {
    currentMovieId: '9001',
    pendingSubtitleName: 'English'
  }),
  {
    action: 'quarantine',
    reason: 'location_movie_id_untrusted',
    movieId: '9001',
    subtitleName: 'English'
  }
);

console.log('subtitle storage isolation tests passed');

const vm = require('node:vm');
const handler = background.match(/handleSubtitleXmlMessage: function[\s\S]*?(?=            registerSubtitleMessageBridge:)/)[0];
const cleanup = background.match(/cleanPendingSubtitleStorage: function[\s\S]*?(?=            setMemory:)/)?.[0];
const saved = { 'netflix-setting': 'keep', 'my_netflix_sub1': 'keep', 'my_netflix___SUB_PENDING[1][2][3]': 'legacy', 'my_netflix___SUB_PENDING[1][2][3][META]': 'legacy' };
const localStorage = { ...saved, removeItem: key => { delete localStorage[key]; } };
const subtitleXmlCache = new Map();
const appClass = { flag: {}, method: { getMovieID: () => '9001', getPendingSubtitleName: () => 'English',
  getSettingsCore: () => settingsCore, getSubtitleStorageKey: (id, name) => id + name,
  setMemory: () => { throw Object.assign(new Error('storage is full'), { name: 'QuotaExceededError' }); } } };
const methods = vm.runInNewContext('({' + (cleanup || '') + handler + '})', { window: {}, appClass, localStorage, subtitleXmlCache });
const xml = '<tt><p begin="0" end="1">A</p></tt>';
methods.handleSubtitleXmlMessage({ movieId: '9001', movieIdSource: 'manifest', xml });
assert.equal(subtitleXmlCache.get('9001English'), xml);
methods.handleSubtitleXmlMessage({ movieId: '9001', movieIdSource: 'location', xml });
assert.equal(subtitleXmlCache.size, 1);
methods.cleanPendingSubtitleStorage();
assert.equal(localStorage['netflix-setting'], 'keep');
assert.equal(localStorage.my_netflix_sub1, 'keep');
assert.equal(Object.keys(localStorage).filter(key => key.startsWith('my_netflix___SUB_PENDING[')).length, 0);
