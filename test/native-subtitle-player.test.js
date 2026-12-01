const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

for (const bundle of ['3wa_netflix', 'firefox_extension/3wa_netflix']) {
  test(bundle + ' loads the native bridge in the page world', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', bundle, 'manifest.json'), 'utf8'));
    assert.ok(manifest.content_scripts.some(script => script.world === 'MAIN' &&
      script.run_at === 'document_start' && script.js.includes('page-hook.js')));
  });

  test(bundle + ' only selects an unambiguous track from the current player', () => {
    let handler;
    let result;
    let selected;
    let switches = 0;
    let matchingPlayer = true;
    let active = true;
    let playerMovieId = 42;
    const english = { trackId: '2', displayName: 'English' };
    const chinese = { trackId: '1', displayName: 'Chinese' };
    const tracks = [chinese, english, { trackId: '3', displayName: 'English', isForcedNarrative: true }];
    selected = chinese;
    class Video {
      matches() { return active; }
      get isConnected() { return true; }
      dispatchEvent(event) {
        assert.equal(event.type, '3waNetflix:subtitle-player-response');
        result = event.detail;
      }
    }
    const video = new Video();
    const player = {
      getElement: () => ({ contains: element => matchingPlayer && element === video }),
      getMovieId: () => playerMovieId,
      getTimedTextTrackList: () => tracks,
      getTimedTextTrack: () => selected,
      setTimedTextTrack: track => { assert.equal(track, english); switches++; selected = track; },
    };
    const videoPlayer = {
      getAllPlayerSessionIds: () => ['prefetch', 'playing'],
      getVideoPlayerBySessionId: id => id === 'playing' ? player : { getMovieId: () => 43 },
    };
    const window = {
      netflix: { appContext: { state: { playerApp: { getAPI: () => ({ videoPlayer }) } } } },
      addEventListener: (type, callback) => {
        if (type === '3waNetflix:subtitle-player-request') handler = callback;
      },
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', bundle, 'page-hook.js'), 'utf8'),
      { window, location: { pathname: '/watch/42' }, HTMLVideoElement: Video, CustomEvent });
    assert.equal(typeof handler, 'function');
    const send = (action, label = 'English', movieId = '42') => {
      result = 'unavailable';
      handler({ target: video, detail: JSON.stringify({ action, label, movieId }) });
      return result;
    };

    assert.equal(send('status'), 'available');
    assert.equal(send('select', 'English', '43'), 'unavailable');
    playerMovieId = 43;
    assert.equal(send('select'), 'unavailable');
    playerMovieId = 42;
    matchingPlayer = false;
    assert.equal(send('select'), 'unavailable');
    matchingPlayer = true;
    active = false;
    assert.equal(send('select'), 'unavailable');
    active = true;
    tracks.push({ trackId: '4', displayName: 'English' });
    assert.equal(send('select'), 'unavailable');
    tracks.pop();
    tracks.push({ trackId: '5', displayName: 'Image only', isImageBased: true });
    assert.equal(send('select', 'Image only'), 'unavailable');
    assert.equal(switches, 0);
    assert.equal(send('select'), 'requested');
    assert.equal(send('status'), 'selected');
    assert.equal(send('select'), 'selected');
    assert.equal(switches, 1);
  });
}
