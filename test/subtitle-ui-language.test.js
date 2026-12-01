const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, '3wa_netflix', 'background.js'), 'utf8');

// 大小寫修正不能再綁繁中介面的字幕名稱，否則英文介面的「English (CC)」永遠不會觸發；
// 也不能只看是不是全大寫，否則西文等其他語言會被誤改。主、次字幕都要帶自己的字幕名稱去判斷。
assert.equal(background.includes("== '英語 (CC)'"), false, 'case fix must not depend on the zh-TW label');
assert.ok(
  background.includes("window['lastWord_a'] = appClass.method.fixEnglishCcCase(appClass.flag.sub1, window['lastWord_a']);"),
  'main subtitle case fix must check the main track name'
);
assert.ok(
  background.includes("window['lastWord_b'] = appClass.method.fixEnglishCcCase(appClass.flag.sub2, window['lastWord_b']);"),
  'secondary subtitle case fix must check the secondary track name'
);
assert.equal(background.includes('isAllCapsSubtitle(window['), false, 'case fix must not rely on all-caps text alone');

// 「關閉」不能只認繁中；英文介面是 Off。
for (const legacy of [
  'appClass.flag.sub1 != "關閉"',
  'appClass.flag.sub2 != "關閉"',
  '(window[\'my_netflix_sub2\'] == "關閉")'
]) {
  assert.equal(background.includes(legacy), false, 'legacy zh-TW off check still present: ' + legacy);
}
assert.ok(background.includes('appClass.flag.subtitleOffLabel = offLabel'), 'menu must record the localized off label');

// 從選單選字幕時要同步更新 window 上的值，否則換下一集會用舊值改回去。
for (const legacy of [
  "setMemory('my_netflix_sub1'",
  "setMemory('my_netflix_sub2'",
  'setMemory("my_netflix_sub1"',
  'setMemory("my_netflix_sub2"'
]) {
  assert.equal(background.includes(legacy), false, 'subtitle choice must go through setSettingValue: ' + legacy);
}

// 換集時套用已存的字幕要完全比對名稱，不能用 :contains 部分比對。
assert.equal(background.includes("li div:contains('\" + window['my_netflix_sub"), false, 'saved subtitle must be matched exactly');
assert.ok(background.includes('appClass.method.findSubtitleMenuItem("主要字幕", window[\'my_netflix_sub1\'])'));
assert.ok(background.includes('appClass.method.findSubtitleMenuItem("次要字幕", window[\'my_netflix_sub2\'])'));

// 換走再換回原本的主字幕時，原生選單項目已沒有 -selected，要拿掉才點得到（同 Issue 75 音訊）。
assert.ok(
  background.includes("li[data-uia='\" + String(data_uiaName || \"\").replace(\"-selected\", \"\") + \"']\").trigger(\"click\");"),
  'main subtitle click must strip -selected before clicking the native menu'
);

console.log('subtitle ui-language tests passed');
