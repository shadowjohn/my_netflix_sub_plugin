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

// 句號後緊跟右引號、右括號時，後面是新句子。
assert.equal(core.toSentenceCase('HE SAID "GO." THEN HE LEFT.'), 'He said "go." Then he left.');
assert.equal(core.toSentenceCase('(HE LEAVES.) SHE CRIES.'), '(He leaves.) She cries.');
assert.equal(core.toSentenceCase('SHE SAID “NO.” THEN SHE LEFT.'), 'She said “no.” Then she left.');
assert.equal(core.toSentenceCase("HE SAID 'NO.' THEN LEFT."), "He said 'no.' Then left.");
assert.equal(core.toSentenceCase('HE SAID "GO."'), 'He said "go."');
// 問號、驚嘆號後接右引號時，後面常是 she said 這類說明，維持小寫。
assert.equal(core.toSentenceCase('"HELLO!" SHE SAID.'), '"Hello!" she said.');
assert.equal(core.toSentenceCase('HE YELLED "RUN!" AND WE RAN.'), 'He yelled "run!" and we ran.');
// 刪節號後接右引號仍不算句尾。
assert.equal(core.toSentenceCase('"WAIT..." HE SAID.'), '"Wait..." he said.');

// 英文 CC 軌：各介面語言的名稱都認，不再只認繁中的「英語 (CC)」。
assert.equal(core.isEnglishCcSubtitleName('English (CC)'), true);
assert.equal(core.isEnglishCcSubtitleName(' English  (CC) '), true);
assert.equal(core.isEnglishCcSubtitleName('English [CC]'), true);
assert.equal(core.isEnglishCcSubtitleName('English CC'), true);
assert.equal(core.isEnglishCcSubtitleName('英語 (CC)'), true);
assert.equal(core.isEnglishCcSubtitleName('英文 (CC)'), true);
assert.equal(core.isEnglishCcSubtitleName('英语（CC）'), true);
assert.equal(core.isEnglishCcSubtitleName('Inglés (CC)'), true);
assert.equal(core.isEnglishCcSubtitleName('English'), false);
assert.equal(core.isEnglishCcSubtitleName('Spanish (CC)'), false);
assert.equal(core.isEnglishCcSubtitleName('Español (CC)'), false);
assert.equal(core.isEnglishCcSubtitleName('Englisch-Spanish (CC)'), false);
assert.equal(core.isEnglishCcSubtitleName('Chinese (Simplified)'), false);
assert.equal(core.isEnglishCcSubtitleName('Off'), false);
assert.equal(core.isEnglishCcSubtitleName(null), false);

// 勾選「自動修正英文字幕大小寫」後：主字幕、次字幕都走 fixEnglishCcCase，
// 英文介面的英文 CC 仍會修正，西文原樣保留（不能把人名 ANA 改成 ana）。
const enabled = true;
const mainEnglishCc = { sub: 'English (CC)', text: 'WHERE IS ANA?' };
const secondaryEnglishCc = { sub: 'English (CC)', text: '- WHO IS IT?\n- IT\'S ME.' };
assert.equal(core.fixEnglishCcCase(enabled, mainEnglishCc.sub, mainEnglishCc.text), 'Where is ana?');
assert.equal(core.fixEnglishCcCase(enabled, secondaryEnglishCc.sub, secondaryEnglishCc.text), '- Who is it?\n- It\'s me.');
for (const spanishSub of ['Spanish (CC)', 'Español (CC)', 'Spanish']) {
  assert.equal(core.fixEnglishCcCase(enabled, spanishSub, '¿DÓNDE ESTÁ ANA?'), '¿DÓNDE ESTÁ ANA?', 'main/secondary Spanish must stay as is: ' + spanishSub);
}
// 繁中介面的「英語 (CC)」仍然有效。
assert.equal(core.fixEnglishCcCase(enabled, '英語 (CC)', 'WHAT ARE YOU DOING?'), 'What are you doing?');
// 英文 CC 但不是全大寫：原樣保留。
assert.equal(core.fixEnglishCcCase(enabled, 'English (CC)', 'Where is Ana?'), 'Where is Ana?');
// 沒有勾選選項：一律不改。
assert.equal(core.fixEnglishCcCase(false, 'English (CC)', 'WHAT ARE YOU DOING?'), 'WHAT ARE YOU DOING?');
// 中文字幕、空值不受影響。
assert.equal(core.fixEnglishCcCase(enabled, 'Chinese (Simplified)', '我在 FBI 工作'), '我在 FBI 工作');
assert.equal(core.fixEnglishCcCase(enabled, 'English (CC)', ''), '');
assert.equal(core.fixEnglishCcCase(enabled, 'English (CC)', null), null);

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
