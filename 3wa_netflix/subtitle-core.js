(function (root, factory) {
    var core = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = core;
    }
    root.myNetflixSubtitleCore = core;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function decodeHtml(text) {
        if (text == null) return '';
        var value = String(text);
        if (typeof document !== 'undefined' && document.createElement) {
            var textarea = document.createElement('textarea');
            textarea.innerHTML = value;
            return textarea.value;
        }
        return value
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'");
    }

    function parseTimeToSeconds(value) {
        if (value == null) return null;
        var raw = String(value).trim();
        if (raw === '') return null;

        if (/^-?\d+(\.\d+)?t?$/.test(raw)) {
            var ticks = parseFloat(raw.replace(/t$/, ''));
            if (!isFinite(ticks)) return null;
            return Math.abs(ticks) >= 1000000 ? ticks / 10000000 : ticks;
        }

        if (/^-?\d+(\.\d+)?ms$/.test(raw)) {
            return parseFloat(raw.replace(/ms$/, '')) / 1000;
        }

        if (/^-?\d+(\.\d+)?s$/.test(raw)) {
            return parseFloat(raw.replace(/s$/, ''));
        }

        var clock = raw.match(/^(\d+):(\d{2}):(\d{2})(?:[.,](\d+))?$/);
        if (clock) {
            var ms = clock[4] ? parseFloat('0.' + clock[4]) : 0;
            return parseInt(clock[1], 10) * 3600 + parseInt(clock[2], 10) * 60 + parseInt(clock[3], 10) + ms;
        }

        return null;
    }

    function readAttributes(attrText) {
        var attrs = {};
        String(attrText || '').replace(/([\w:-]+)\s*=\s*["']([^"']*)["']/g, function (_, key, value) {
            attrs[key] = value;
            return '';
        });
        return attrs;
    }

    function htmlToSubtitleText(html) {
        var text = String(html || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(?:span|p|div)>/gi, '')
            .replace(/<[^>]+>/g, '');
        text = decodeHtml(text);
        return text
            .split('\n')
            .map(function (line) { return line.trim(); })
            .filter(function (line) { return line !== ''; })
            .join('\n')
            .trim();
    }

    function isSubtitleXml(xmlSource) {
        if (typeof xmlSource !== 'string') return false;
        if (!/<(?:[\w-]+:)?p\b/i.test(xmlSource)) return false;
        return xmlSource.indexOf('<tt') !== -1 ||
            xmlSource.indexOf('tts:') !== -1 ||
            xmlSource.indexOf('xml:lang') !== -1 ||
            xmlSource.indexOf('begin=') !== -1;
    }

    function parseSubtitleXml(xmlSource) {
        if (!isSubtitleXml(xmlSource)) return [];

        var cues = [];
        var pRegex = /<(?:[\w-]+:)?p\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?p>/gi;
        var match;

        while ((match = pRegex.exec(xmlSource)) !== null) {
            var attrs = readAttributes(match[1]);
            var start = parseTimeToSeconds(attrs.begin);
            var end = parseTimeToSeconds(attrs.end);
            var dur = parseTimeToSeconds(attrs.dur);
            var text = htmlToSubtitleText(match[2]);

            if (start == null || (end == null && dur == null) || text === '') continue;
            if (end == null) end = start + dur;
            if (end < start) continue;

            cues.push({
                start: start,
                end: end,
                text: text
            });
        }

        cues.sort(function (a, b) {
            return a.start - b.start || a.end - b.end;
        });
        return cues;
    }

    function findCueText(cues, seconds) {
        if (!Array.isArray(cues) || cues.length === 0) return null;
        if (seconds == null || !isFinite(seconds)) return null;

        var left = 0;
        var right = cues.length - 1;

        while (left <= right) {
            var mid = Math.floor((left + right) / 2);
            var cue = cues[mid];

            if (seconds < cue.start) {
                right = mid - 1;
            }
            else if (seconds > cue.end) {
                left = mid + 1;
            }
            else {
                return cue.text;
            }
        }

        return null;
    }

    function createStorageKey(movieId, subtitleName) {
        if (movieId == null || subtitleName == null) return null;
        return 'my_netflix___SUB[' + String(movieId).trim() + '][' + String(subtitleName).trim() + ']';
    }

    var HISTORY_DEFAULT_LIMIT = 50;
    var HISTORY_ENTRY_DURATION_MS = 1800;
    var HISTORY_PAIR_WINDOW_MS = 1200;
    var HISTORY_DUPLICATE_WINDOW_MS = 4000;
    var HISTORY_RECENT_SCAN_COUNT = 6;

    function normalizeSubtitleHistoryText(value) {
        if (value == null) return '';
        return String(value)
            .replace(/\s+/g, ' ')
            .trim();
    }

    function normalizeHistoryLimit(limit) {
        limit = parseInt(limit, 10);
        if (!isFinite(limit) || limit <= 0) return HISTORY_DEFAULT_LIMIT;
        return limit;
    }

    function createSubtitleHistoryState(limit) {
        return {
            limit: normalizeHistoryLimit(limit),
            rows: []
        };
    }

    function isSameHistoryText(row, mainText, subText) {
        return normalizeSubtitleHistoryText(row.mainText) === mainText &&
            normalizeSubtitleHistoryText(row.subText) === subText;
    }

    function isNearHistoryTime(row, currentMs, windowMs) {
        return Math.abs(currentMs - row.startMs) <= windowMs ||
            Math.abs(currentMs - row.endMs) <= windowMs ||
            (currentMs >= row.startMs - windowMs && currentMs <= row.endMs + windowMs);
    }

    function canPairHistoryRow(row, mainText, subText, currentMs) {
        if (!isNearHistoryTime(row, currentMs, HISTORY_PAIR_WINDOW_MS)) return false;

        var rowMain = normalizeSubtitleHistoryText(row.mainText);
        var rowSub = normalizeSubtitleHistoryText(row.subText);
        var canFillMain = mainText !== '' && rowMain === '' && (subText === '' || rowSub === '' || rowSub === subText);
        var canFillSub = subText !== '' && rowSub === '' && (mainText === '' || rowMain === '' || rowMain === mainText);

        return canFillMain || canFillSub;
    }

    function canMergeOverlappingHistoryRow(row, mainText, subText, currentMs) {
        if (!isNearHistoryTime(row, currentMs, HISTORY_DUPLICATE_WINDOW_MS)) return false;

        var rowMain = normalizeSubtitleHistoryText(row.mainText);
        var rowSub = normalizeSubtitleHistoryText(row.subText);
        var hasMainShift = mainText !== '' && rowMain !== '' && rowMain !== mainText;
        var hasSubShift = subText !== '' && rowSub !== '' && rowSub !== subText;

        return (mainText !== '' && rowMain === mainText && hasSubShift) ||
            (subText !== '' && rowSub === subText && hasMainShift);
    }

    function updateHistoryRow(row, mainText, subText, currentMs) {
        if (mainText !== '') row.mainText = mainText;
        if (subText !== '') row.subText = subText;
        row.startMs = Math.min(row.startMs, currentMs);
        row.endMs = Math.max(row.endMs, currentMs + HISTORY_ENTRY_DURATION_MS);
        return row;
    }

    function trimSubtitleHistoryRows(state) {
        while (state.rows.length > state.limit) {
            var oldestIndex = 0;
            for (var i = 1, max = state.rows.length; i < max; i++) {
                if (state.rows[i].insertedAt < state.rows[oldestIndex].insertedAt) {
                    oldestIndex = i;
                }
            }
            state.rows.splice(oldestIndex, 1);
        }
    }

    function createHistoryId(movieId, currentMs, mainText, subText) {
        return [
            String(movieId || ''),
            String(Math.max(0, parseInt(currentMs, 10) || 0)),
            String(mainText || '').length,
            String(subText || '').length
        ].join(':');
    }

    function recordSubtitleHistory(state, input) {
        if (state == null) state = createSubtitleHistoryState();
        if (!Array.isArray(state.rows)) state.rows = [];
        state.limit = normalizeHistoryLimit(state.limit);

        input = input || {};
        var movieId = normalizeSubtitleHistoryText(input.movieId);
        var currentMs = Math.max(0, parseInt(input.currentMs, 10) || 0);
        var nowMs = input.nowMs == null ? Date.now() : parseInt(input.nowMs, 10);
        if (!isFinite(nowMs)) nowMs = Date.now();

        var mainText = normalizeSubtitleHistoryText(input.mainText);
        var subText = normalizeSubtitleHistoryText(input.subText);
        if (mainText === '' && subText === '') return null;

        for (var i = state.rows.length - 1; i >= 0; i--) {
            var row = state.rows[i];
            if (movieId !== '' && row.movieId !== movieId) continue;

            if (isSameHistoryText(row, mainText, subText) && isNearHistoryTime(row, currentMs, HISTORY_DUPLICATE_WINDOW_MS)) {
                return updateHistoryRow(row, mainText, subText, currentMs);
            }

            if (canPairHistoryRow(row, mainText, subText, currentMs)) {
                return updateHistoryRow(row, mainText, subText, currentMs);
            }

            if (canMergeOverlappingHistoryRow(row, mainText, subText, currentMs)) {
                return updateHistoryRow(row, mainText, subText, currentMs);
            }
        }

        var minRecentIndex = Math.max(0, state.rows.length - HISTORY_RECENT_SCAN_COUNT);
        for (var recentIndex = state.rows.length - 1; recentIndex >= minRecentIndex; recentIndex--) {
            var recentRow = state.rows[recentIndex];
            if (movieId !== '' && recentRow.movieId !== movieId) continue;
            if (isSameHistoryText(recentRow, mainText, subText) && isNearHistoryTime(recentRow, currentMs, HISTORY_DUPLICATE_WINDOW_MS)) {
                return updateHistoryRow(recentRow, mainText, subText, currentMs);
            }
        }

        var newRow = {
            id: createHistoryId(movieId, currentMs, mainText, subText),
            movieId: movieId,
            startMs: currentMs,
            endMs: currentMs + HISTORY_ENTRY_DURATION_MS,
            insertedAt: nowMs,
            mainText: mainText,
            subText: subText
        };
        state.rows.push(newRow);
        trimSubtitleHistoryRows(state);
        return newRow;
    }

    function cloneHistoryRow(row) {
        return {
            id: row.id,
            movieId: row.movieId,
            startMs: row.startMs,
            endMs: row.endMs,
            insertedAt: row.insertedAt,
            mainText: row.mainText,
            subText: row.subText
        };
    }

    function getSubtitleHistoryRows(state) {
        if (state == null || !Array.isArray(state.rows)) return [];
        return state.rows
            .map(cloneHistoryRow)
            .sort(function (a, b) {
                return a.startMs - b.startMs || a.endMs - b.endMs || a.insertedAt - b.insertedAt;
            });
    }

    function searchSubtitleHistoryRows(rows, query) {
        var normalizedQuery = normalizeSubtitleHistoryText(query).toLowerCase();
        if (normalizedQuery === '' || !Array.isArray(rows)) return [];
        var result = [];
        for (var i = 0, max = rows.length; i < max; i++) {
            var haystack = normalizeSubtitleHistoryText((rows[i].mainText || '') + ' ' + (rows[i].subText || '')).toLowerCase();
            if (haystack.indexOf(normalizedQuery) !== -1) result.push(i);
        }
        return result;
    }

    function formatSubtitleHistoryTime(ms) {
        if (ms == null || !isFinite(ms)) return '00:00:00,000';
        var totalMs = Math.max(0, parseInt(ms, 10) || 0);
        var hour = Math.floor(totalMs / 3600000);
        totalMs -= hour * 3600000;
        var minute = Math.floor(totalMs / 60000);
        totalMs -= minute * 60000;
        var second = Math.floor(totalMs / 1000);
        totalMs -= second * 1000;
        return String(hour).padStart(2, '0') + ':' +
            String(minute).padStart(2, '0') + ':' +
            String(second).padStart(2, '0') + ',' +
            String(totalMs).padStart(3, '0');
    }

    // 字幕「關閉」在各語言介面叫法不同（繁中「關閉」、簡中「关闭」、英文「Off」、日文「オフ」）。
    // 只認「關閉」時，英文介面選 Off 會被當成一種語言，跟主字幕輪流切換。
    // menuOffLabel 是字幕選單第一項的實際名稱，用來補上其他語言介面。
    var SUBTITLE_OFF_LABELS = ['關閉', '关闭', 'Off', 'オフ'];

    function isSubtitleOffLabel(label, menuOffLabel) {
        if (label == null) return true;
        var text = String(label).trim();
        if (text === '') return true;
        if (SUBTITLE_OFF_LABELS.indexOf(text) !== -1) return true;
        if (menuOffLabel != null && String(menuOffLabel).trim() !== '' && text === String(menuOffLabel).trim()) return true;
        return false;
    }

    // 平假名、片假名、中日韓漢字、相容漢字、韓文音節
    var CJK_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
    // 拉丁字母大寫 A-Z、À-Ö、Ø-Þ；小寫 a-z、ß-ö、ø-ÿ
    var UPPER_LATIN_PATTERN = /[A-Z\u00c0-\u00d6\u00d8-\u00de]/g;
    var LOWER_LATIN_PATTERN = /[a-z\u00df-\u00f6\u00f8-\u00ff]/;

    // 「自動修正英文字幕大小寫」只處理全大寫字幕，不再依賴字幕名稱（原本只認繁中介面的「英語 (CC)」）。
    // 只看拉丁字母：至少 2 個大寫且沒有小寫；含中日韓文字的不處理，避免改到中文字幕裡的英文縮寫。
    function isAllCapsSubtitle(text) {
        if (text == null) return false;
        var value = String(text);
        if (CJK_PATTERN.test(value)) return false;
        var upper = value.match(UPPER_LATIN_PATTERN);
        if (upper == null || upper.length < 2) return false;
        return LOWER_LATIN_PATTERN.test(value) === false;
    }

    var KEEP_UPPER_WORDS = ['OK', 'TV', 'FBI', 'CIA', 'DNA', 'CEO', 'NYPD', 'NASA', 'USA', 'UK', 'DJ', 'DVD'];
    var KEEP_UPPER_PATTERN = new RegExp('\\b(?:' + KEEP_UPPER_WORDS.join('|') + ')\\b', 'gi');

    function isLowerLatinLetter(ch) {
        return LOWER_LATIN_PATTERN.test(ch);
    }

    function isSentenceBoundary(ch) {
        return ch === '' || /\s/.test(ch);
    }

    // 句號後面緊跟的右引號、右括號（例如 "GO." THEN、(HE LEAVES.) SHE）不影響句尾判斷。
    var CLOSING_DELIMITERS = '"”\'’)]';

    function charAfterClosingDelimiters(text, index) {
        while (index < text.length && CLOSING_DELIMITERS.indexOf(text.charAt(index)) !== -1) index++;
        return text.charAt(index);
    }

    // 全大寫字幕改成一般句子大小寫：開頭、換行後、句號／問號／驚嘆號後的第一個字母大寫，其餘小寫。
    // 刪節號不當句尾，原本的空白與標點都保留（舊版 split('.') 再 join('. ') 會把 "..." 變成 ". . ."）。
    function toSentenceCase(text) {
        if (text == null) return '';
        var lower = String(text).toLowerCase();
        var out = '';
        var capitalizeNext = true;

        for (var i = 0; i < lower.length; i++) {
            var ch = lower.charAt(i);
            if (capitalizeNext && isLowerLatinLetter(ch)) {
                out += ch.toUpperCase();
                capitalizeNext = false;
                continue;
            }
            if (capitalizeNext && /[0-9]/.test(ch)) capitalizeNext = false;
            out += ch;

            var next = lower.charAt(i + 1);
            if (ch === '\n') {
                capitalizeNext = true;
            }
            else if ((ch === '!' || ch === '?') && isSentenceBoundary(next)) {
                // 問號、驚嘆號後若是右引號，後面常接 she said 這類說明，英文慣例小寫，所以不跳過引號。
                capitalizeNext = true;
            }
            else if (ch === '.' && lower.charAt(i - 1) !== '.' && next !== '.' && isSentenceBoundary(charAfterClosingDelimiters(lower, i + 1))) {
                capitalizeNext = true;
            }
        }

        // 英文代名詞 I，包含 I'm、I'll 這類縮寫。
        out = out.replace(/(^|[^A-Za-z0-9\u00c0-\u00ff])i(?=$|[^A-Za-z0-9\u00c0-\u00ff])/g, '$1I');
        // 常見縮寫維持大寫，例如 OK、TV、FBI。
        out = out.replace(KEEP_UPPER_PATTERN, function (word) {
            return word.toUpperCase();
        });
        return out;
    }

    // Netflix 字幕名稱會跟著介面語言變，這裡列出「英文」在常見介面語言裡的寫法。
    // 不在名單裡的介面語言不會觸發大小寫修正，只是不修，不會誤改其他語言。
    var ENGLISH_SUBTITLE_NAMES = [
        'English', '英語', '英语', '英文', '영어',
        'Inglés', 'Inglês', 'Inglese', 'Anglais', 'Englisch',
        'Engels', 'Engelsk', 'Engelska', 'Englanti', 'Angielski', 'Angličtina',
        'Английский', 'İngilizce', 'Αγγλικά', 'Tiếng Anh', 'Bahasa Inggris'
    ];
    // 字幕名稱裡的 CC 標記，例如 (CC)、[CC]、全形括號（CC），或單獨的 CC。
    // （ ） 是全形圓括號，［ ］ 是全形方括號。
    var CC_MARK_PATTERN = /\bCC\b/i;
    var CC_MARK_WITH_BRACKETS_PATTERN = /[(\[（［]?\s*\bCC\b\s*[)\]）］]?/i;

    function isEnglishCcSubtitleName(name) {
        if (name == null) return false;
        var text = String(name).replace(/\s+/g, ' ').trim();
        if (CC_MARK_PATTERN.test(text) === false) return false;

        var language = text.replace(CC_MARK_WITH_BRACKETS_PATTERN, ' ')
            .replace(/[\s\-–—]+$/, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
        for (var i = 0; i < ENGLISH_SUBTITLE_NAMES.length; i++) {
            var english = ENGLISH_SUBTITLE_NAMES[i].toLowerCase();
            if (language === english) return true;
            // 例如 "English [Original] (CC)"
            if (language.indexOf(english + ' ') === 0 || language.indexOf(english + '[') === 0 || language.indexOf(english + '(') === 0) return true;
        }
        return false;
    }

    // 「自動修正英文字幕大小寫」：選項已勾選、這一軌是英文 CC、這句字幕全大寫，三者都成立才轉換。
    // 主字幕和次字幕都走這裡；西文等其他語言的全大寫字幕原樣保留，避免把人名改成小寫。
    function fixEnglishCcCase(enabled, subtitleName, text) {
        if (enabled !== true || text == null) return text;
        if (isEnglishCcSubtitleName(subtitleName) === false) return text;
        if (isAllCapsSubtitle(text) === false) return text;
        return toSentenceCase(text);
    }

    // Read line breaks without writing into the native subtitle DOM.
    function readNativeSubtitleText(containers) {
        function read(node) {
            if (node.nodeType === 3) return node.nodeValue || '';
            if (node.nodeType === 1 && String(node.nodeName).toUpperCase() === 'BR') return '\n';
            if (node.nodeType !== 1 && node.nodeType !== 11) return '';
            var text = '';
            for (var i = 0; i < node.childNodes.length; i++) {
                text += read(node.childNodes[i]);
            }
            return text;
        }
        var lines = [];
        for (var i = 0; i < containers.length; i++) {
            lines.push(read(containers[i]));
        }
        return lines.join('\n');
    }

    return {
        createSubtitleHistoryState: createSubtitleHistoryState,
        readNativeSubtitleText: readNativeSubtitleText,
        createStorageKey: createStorageKey,
        decodeHtml: decodeHtml,
        findCueText: findCueText,
        fixEnglishCcCase: fixEnglishCcCase,
        formatSubtitleHistoryTime: formatSubtitleHistoryTime,
        getSubtitleHistoryRows: getSubtitleHistoryRows,
        htmlToSubtitleText: htmlToSubtitleText,
        isAllCapsSubtitle: isAllCapsSubtitle,
        isEnglishCcSubtitleName: isEnglishCcSubtitleName,
        isSubtitleOffLabel: isSubtitleOffLabel,
        isSubtitleXml: isSubtitleXml,
        normalizeSubtitleHistoryText: normalizeSubtitleHistoryText,
        parseSubtitleXml: parseSubtitleXml,
        parseTimeToSeconds: parseTimeToSeconds,
        recordSubtitleHistory: recordSubtitleHistory,
        searchSubtitleHistoryRows: searchSubtitleHistoryRows,
        toSentenceCase: toSentenceCase
    };
});
