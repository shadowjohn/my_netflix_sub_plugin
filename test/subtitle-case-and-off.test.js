const assert = require('node:assert/strict');
const core = require('../3wa_netflix/subtitle-core.js');

// 全大寫判斷：不看字幕名稱，只看文字本身。
assert.equal(core.isAllCapsSubtitle('WHAT ARE YOU DOING?'), true);
assert.equal(core.isAllCapsSubtitle('- WHO IS IT?\n- IT\'S ME.'), true);
assert.equal(core.isAllCapsSubtitle('¿QUÉ PASÓ?'), true);
assert.equal(core.isAllCapsSubtitle('What are you doing?'), false);
assert.equal(core.isAllCapsSubtitle('I'), false);
assert.equal(core.isAllCapsSubtitle('...'), false);
assert.equal(core.isAllCapsSubtitle(''), false);
assert.equal(core.isAllCapsSubtitle(null), false);
assert.equal(core.isAllCapsSubtitle('我在 FBI 工作'), false);
assert.equal(core.isAllCapsSubtitle('NASAの計画'), false);

// 句子大小寫：保留原本的空白與標點。
assert.equal(core.toSentenceCase('WHAT ARE YOU DOING?'), 'What are you doing?');
assert.equal(core.toSentenceCase('- WHO IS IT?\n- IT\'S ME.'), '- Who is it?\n- It\'s me.');
assert.equal(core.toSentenceCase('I\'M FINE. THANKS.'), 'I\'m fine. Thanks.');
assert.equal(core.toSentenceCase('YOU AND I. I\'LL GO.'), 'You and I. I\'ll go.');
assert.equal(core.toSentenceCase('WAIT... WHAT?'), 'Wait... what?');
assert.equal(core.toSentenceCase('...AND THEN'), '...And then');
assert.equal(core.toSentenceCase('MR. SMITH IS HERE!'), 'Mr. Smith is here!');
assert.equal(core.toSentenceCase('IT COSTS 3.5 DOLLARS.'), 'It costs 3.5 dollars.');
assert.equal(core.toSentenceCase('HEY, OK? TURN ON THE TV.'), 'Hey, OK? Turn on the TV.');
assert.equal(core.toSentenceCase('[LAUGHS]'), '[Laughs]');
assert.equal(core.toSentenceCase('THE FBI CALLED.\nI KNOW.'), 'The FBI called.\nI know.');
assert.equal(core.toSentenceCase('10 A.M. TOMORROW'), '10 a.m. Tomorrow');
assert.equal(core.toSentenceCase(null), '');

// 「關閉」在各語言介面的叫法。
assert.equal(core.isSubtitleOffLabel('關閉'), true);
assert.equal(core.isSubtitleOffLabel('关闭'), true);
assert.equal(core.isSubtitleOffLabel('Off'), true);
assert.equal(core.isSubtitleOffLabel(' Off '), true);
assert.equal(core.isSubtitleOffLabel('オフ'), true);
assert.equal(core.isSubtitleOffLabel(null), true);
assert.equal(core.isSubtitleOffLabel(''), true);
assert.equal(core.isSubtitleOffLabel('English (CC)'), false);
assert.equal(core.isSubtitleOffLabel('Chinese (Simplified)'), false);
// 其他語言介面：用字幕選單第一項的實際名稱判斷。
assert.equal(core.isSubtitleOffLabel('Desactivados', 'Desactivados'), true);
assert.equal(core.isSubtitleOffLabel('Español', 'Desactivados'), false);
assert.equal(core.isSubtitleOffLabel('English', ''), false);

console.log('subtitle case and off-label tests passed');
