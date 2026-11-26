(function (global) {
  'use strict';

  var DESIGN_W = 912;
  var DESIGN_H = 596;
  var SAFE_L = 312;
  var SAFE_R = 894;
  var SAFE_T = 20;
  var SAFE_B = 576;
  var SAFE_CX = (SAFE_L + SAFE_R) / 2;
  var SAFE_CY = (SAFE_T + SAFE_B) / 2;

  // Physical right-side corner radius is 106px centered at (806, 106) and (806, 490).
  var CORNER_CENTER_X = 806;
  var TOP_CORNER_Y = 106;
  var BOTTOM_CORNER_Y = 490;
  var CORNER_SAFE_R = 90;
  var LINE_HEIGHT_RATIO = 1.14;
  var GLYPH_HALF_RATIO = 0.53;
  var BLANK_LINE_RATIO = 0.55;
  var MIN_FONT = 14;
  var MAX_FONT = 500;
  var EMPTY_MAX_FONT = 72;
  var DP_TOKEN_LIMIT = 160;
  var DEFAULT_COLOR = '#ffffff';
  var EMPTY_HINT = '请在设置页\n填写文案';
  var EMPTY_COLOR = '#7a7f8a';
  var PRESET_COLORS = [{
    hex: '#ffffff',
    name: '纯白'
  }, {
    hex: '#ffe600',
    name: '亮黄'
  }, {
    hex: '#00ff6a',
    name: '荧光绿'
  }, {
    hex: '#00e5ff',
    name: '冰青'
  }, {
    hex: '#3b82ff',
    name: '电光蓝'
  }, {
    hex: '#ff3b30',
    name: '珊瑚红'
  }, {
    hex: '#ff2d92',
    name: '霓虹粉'
  }, {
    hex: '#ff9500',
    name: '活力橙'
  }, {
    hex: '#bf5af2',
    name: '亮紫'
  }, {
    hex: '#5ef2c0',
    name: '薄荷绿'
  }];

  // CJK punctuation rules to avoid awkward line-start/line-end wrapping.
  var NO_START_RE = /^[，。！？；：、）》」』】〉”’…—·～,.!?;:\)\]\}]$/;
  var NO_END_RE = /^[（《「『【〈“‘\(\[\{]$/;
  var ASCII_WORD_CHAR_RE = /^[A-Za-z0-9'`._-]$/;
  var ASCII_TRAIL_PUNCT_RE = /^[,!?;:\.\)\]\}]$/;
  var SPACE_CHAR_RE = /^[ \t\u00a0]$/;
  function clamp(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }
  function normalizeColor(raw) {
    if (typeof raw !== 'string') return DEFAULT_COLOR;
    var trimmed = raw.trim();
    var m3 = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
    if (m3) {
      var s = m3[1].toLowerCase();
      return '#' + s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
    }
    var m6 = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
    if (m6) return '#' + m6[1].toLowerCase();
    return DEFAULT_COLOR;
  }
  function normalizeState(raw) {
    var text = raw && typeof raw.text === 'string' ? raw.text : '';
    var color = normalizeColor(raw && raw.color);
    return {
      text: text,
      color: color
    };
  }
  function colorLuminance(hex) {
    var normalized = normalizeColor(hex);
    var r = parseInt(normalized.slice(1, 3), 16) / 255;
    var g = parseInt(normalized.slice(3, 5), 16) / 255;
    var b = parseInt(normalized.slice(5, 7), 16) / 255;
    var lin = function (c) {
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  function maxRightForBand(yTop, yBottom) {
    var right = SAFE_R;
    if (yTop < TOP_CORNER_Y) {
      var dyTop = TOP_CORNER_Y - yTop;
      if (dyTop >= CORNER_SAFE_R) {
        right = Math.min(right, CORNER_CENTER_X);
      } else {
        right = Math.min(right, CORNER_CENTER_X + Math.sqrt(CORNER_SAFE_R * CORNER_SAFE_R - dyTop * dyTop));
      }
    }
    if (yBottom > BOTTOM_CORNER_Y) {
      var dyBot = yBottom - BOTTOM_CORNER_Y;
      if (dyBot >= CORNER_SAFE_R) {
        right = Math.min(right, CORNER_CENTER_X);
      } else {
        right = Math.min(right, CORNER_CENTER_X + Math.sqrt(CORNER_SAFE_R * CORNER_SAFE_R - dyBot * dyBot));
      }
    }
    return right;
  }
  function isModifierUnit(code) {
    return code === 0xfe0f || code === 0xfe0e || code >= 0x1f3fb && code <= 0x1f3ff || code >= 0x0300 && code <= 0x036f;
  }
  function readSingleUnit(str, index) {
    var code = str.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < str.length) {
      var low = str.charCodeAt(index + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        return {
          text: str.slice(index, index + 2),
          next: index + 2
        };
      }
    }
    return {
      text: str.charAt(index),
      next: index + 1
    };
  }
  function splitCodePoints(str) {
    var units = [];
    var i = 0;
    while (i < str.length) {
      var first = readSingleUnit(str, i);
      var cluster = first.text;
      i = first.next;
      while (i < str.length) {
        var code = str.charCodeAt(i);
        if (isModifierUnit(code)) {
          var mod = readSingleUnit(str, i);
          cluster += mod.text;
          i = mod.next;
        } else if (code === 0x200d && i + 1 < str.length) {
          var after = readSingleUnit(str, i + 1);
          cluster += '\u200d' + after.text;
          i = after.next;
        } else {
          break;
        }
      }
      units.push(cluster);
    }
    return units;
  }
  function tokenize(paragraph) {
    var units = splitCodePoints(paragraph);
    var rawTokens = [];
    var i = 0;
    while (i < units.length) {
      var u = units[i];
      if (SPACE_CHAR_RE.test(u)) {
        var sp = u;
        i += 1;
        while (i < units.length && SPACE_CHAR_RE.test(units[i])) {
          sp += units[i];
          i += 1;
        }
        rawTokens.push({
          text: ' ',
          space: true
        });
      } else if (ASCII_WORD_CHAR_RE.test(u)) {
        var word = u;
        i += 1;
        while (i < units.length && ASCII_WORD_CHAR_RE.test(units[i])) {
          word += units[i];
          i += 1;
        }
        while (i < units.length && ASCII_TRAIL_PUNCT_RE.test(units[i])) {
          word += units[i];
          i += 1;
        }
        rawTokens.push({
          text: word,
          space: false
        });
      } else {
        rawTokens.push({
          text: u,
          space: false
        });
        i += 1;
      }
    }

    // Attach non-breaking opening/closing punctuation so lines stay typographically clean.
    var merged = [];
    var pendingPrefix = '';
    for (i = 0; i < rawTokens.length; i += 1) {
      var tok = rawTokens[i];
      if (tok.space) {
        if (pendingPrefix) {
          merged.push({
            text: pendingPrefix,
            space: false
          });
          pendingPrefix = '';
        }
        if (merged.length > 0 && !merged[merged.length - 1].space) {
          merged.push(tok);
        }
        continue;
      }
      if (!pendingPrefix && NO_START_RE.test(tok.text) && merged.length > 0) {
        var targetIdx = merged.length - 1;
        if (merged[targetIdx].space && targetIdx > 0) {
          merged.pop();
          targetIdx -= 1;
        }
        if (!merged[targetIdx].space) {
          merged[targetIdx].text += tok.text;
          continue;
        }
      }
      if (NO_END_RE.test(tok.text)) {
        pendingPrefix += tok.text;
        continue;
      }
      merged.push({
        text: pendingPrefix + tok.text,
        space: false
      });
      pendingPrefix = '';
    }
    if (pendingPrefix) {
      merged.push({
        text: pendingPrefix,
        space: false
      });
    }
    while (merged.length > 0 && merged[0].space) merged.shift();
    while (merged.length > 0 && merged[merged.length - 1].space) merged.pop();
    return merged;
  }
  function splitOversizedToken(ctx, text, maxW) {
    var units = splitCodePoints(text);
    var parts = [];
    var current = '';
    for (var i = 0; i < units.length; i += 1) {
      var u = units[i];
      if (ctx.measureText(u).width > maxW) return null;
      var candidate = current + u;
      if (current && ctx.measureText(candidate).width > maxW) {
        parts.push(current);
        current = u;
      } else {
        current = candidate;
      }
    }
    if (current) parts.push(current);
    return parts;
  }
  function buildWrapItems(ctx, tokens, maxW, breakLongWords) {
    var items = [];
    var pendingSpace = '';
    for (var i = 0; i < tokens.length; i += 1) {
      var tok = tokens[i];
      if (tok.space) {
        if (items.length > 0) pendingSpace = ' ';
        continue;
      }
      var w = ctx.measureText(tok.text).width;
      if (w <= maxW) {
        items.push({
          text: tok.text,
          spaceBefore: pendingSpace
        });
        pendingSpace = '';
      } else {
        if (!breakLongWords) return null;
        var chunks = splitOversizedToken(ctx, tok.text, maxW);
        if (!chunks) return null;
        for (var c = 0; c < chunks.length; c += 1) {
          items.push({
            text: chunks[c],
            spaceBefore: c === 0 ? pendingSpace : ''
          });
        }
        pendingSpace = '';
      }
    }
    return items;
  }
  function greedyWrapItems(ctx, items, maxW) {
    var lines = [];
    var cur = '';
    var curW = 0;
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (!cur) {
        cur = item.text;
        curW = ctx.measureText(cur).width;
      } else {
        var next = cur + item.spaceBefore + item.text;
        var nextW = ctx.measureText(next).width;
        if (nextW <= maxW) {
          cur = next;
          curW = nextW;
        } else {
          lines.push({
            text: cur,
            width: curW
          });
          cur = item.text;
          curW = ctx.measureText(cur).width;
        }
      }
    }
    if (cur) lines.push({
      text: cur,
      width: curW
    });
    return lines;
  }
  function balancedWrapItems(ctx, items, maxW) {
    var n = items.length;
    if (n === 0) return [];
    if (n > DP_TOKEN_LIMIT) return greedyWrapItems(ctx, items, maxW);
    var dp = new Array(n + 1);
    dp[n] = {
      lines: 0,
      cost: 0,
      nextIndex: n,
      text: '',
      width: 0
    };
    for (var i = n - 1; i >= 0; i -= 1) {
      var best = null;
      var lineStr = '';
      for (var j = i; j < n; j += 1) {
        lineStr = j === i ? items[i].text : lineStr + items[j].spaceBefore + items[j].text;
        var w = ctx.measureText(lineStr).width;
        if (w > maxW) break;
        var tail = dp[j + 1];
        var lineCount = 1 + tail.lines;
        var slack = maxW - w;
        var cost = slack * slack + tail.cost;
        if (!best || lineCount < best.lines || lineCount === best.lines && cost <= best.cost) {
          best = {
            lines: lineCount,
            cost: cost,
            nextIndex: j + 1,
            text: lineStr,
            width: w
          };
        }
      }
      if (!best) return null;
      dp[i] = best;
    }
    var out = [];
    var idx = 0;
    while (idx < n) {
      var step = dp[idx];
      out.push({
        text: step.text,
        width: step.width
      });
      idx = step.nextIndex;
    }
    return out;
  }
  function wrapParagraphs(ctx, paragraphs, maxW, breakLongWords) {
    var wrapped = [];
    for (var i = 0; i < paragraphs.length; i += 1) {
      var p = paragraphs[i];
      if (p.blank) {
        wrapped.push({
          blank: true,
          lines: []
        });
        continue;
      }
      var items = buildWrapItems(ctx, p.tokens, maxW, breakLongWords);
      if (!items) return null;
      var lines = balancedWrapItems(ctx, items, maxW);
      if (!lines) return null;
      wrapped.push({
        blank: false,
        lines: lines
      });
    }
    return wrapped;
  }
  function evaluateLayout(wrapped, fontSize) {
    var lineHeight = fontSize * LINE_HEIGHT_RATIO;
    var glyphHalf = fontSize * GLYPH_HALF_RATIO;
    var maxAvailH = SAFE_B - SAFE_T;
    var positioned = [];
    var relY = 0;
    var first = true;
    var pendingBlankGap = 0;
    for (var i = 0; i < wrapped.length; i += 1) {
      var entry = wrapped[i];
      if (entry.blank) {
        if (!first) pendingBlankGap += lineHeight * BLANK_LINE_RATIO;
        continue;
      }
      for (var j = 0; j < entry.lines.length; j += 1) {
        var line = entry.lines[j];
        if (first) {
          relY = 0;
          first = false;
        } else {
          relY += lineHeight + pendingBlankGap;
          pendingBlankGap = 0;
        }
        positioned.push({
          text: line.text,
          width: line.width,
          relY: relY
        });
      }
    }
    if (positioned.length === 0) return {
      ok: false,
      reason: 'empty'
    };
    var spanY = positioned[positioned.length - 1].relY;
    var totalH = spanY + 2 * glyphHalf;
    if (totalH > maxAvailH) return {
      ok: false,
      reason: 'height'
    };
    var firstY = SAFE_CY - spanY / 2;
    var cxMin = SAFE_L;
    var cxMax = SAFE_R;
    var tightestRight = SAFE_R;
    var lines = [];
    for (i = 0; i < positioned.length; i += 1) {
      var item = positioned[i];
      var y = firstY + item.relY;
      var yTop = y - glyphHalf;
      var yBottom = y + glyphHalf;
      var lineRight = maxRightForBand(yTop, yBottom);
      if (lineRight < tightestRight) tightestRight = lineRight;
      var minCx = SAFE_L + item.width / 2;
      var maxCx = lineRight - item.width / 2;
      if (minCx > cxMin) cxMin = minCx;
      if (maxCx < cxMax) cxMax = maxCx;
      lines.push({
        text: item.text,
        width: item.width,
        y: y
      });
    }
    if (cxMin > cxMax) {
      return {
        ok: false,
        reason: 'width',
        tightestRight: tightestRight
      };
    }
    return {
      ok: true,
      layout: {
        fontSize: fontSize,
        cx: clamp(SAFE_CX, cxMin, cxMax),
        lines: lines
      }
    };
  }
  function tryFit(ctx, paragraphs, fontSize, breakLongWords) {
    ctx.font = 'bold ' + fontSize + 'px sans-serif';
    var nonBlankCount = 0;
    for (var i = 0; i < paragraphs.length; i += 1) {
      if (!paragraphs[i].blank) nonBlankCount += 1;
    }
    var minSpan = Math.max(0, nonBlankCount - 1) * fontSize * LINE_HEIGHT_RATIO;
    if (minSpan + 2 * fontSize * GLYPH_HALF_RATIO > SAFE_B - SAFE_T) {
      return null;
    }
    var maxW = SAFE_R - SAFE_L;
    for (var pass = 0; pass < 3; pass += 1) {
      var wrapped = wrapParagraphs(ctx, paragraphs, maxW, breakLongWords);
      if (!wrapped) return null;
      var check = evaluateLayout(wrapped, fontSize);
      if (check.ok) return check.layout;
      if (check.reason !== 'width') return null;
      var narrowed = Math.floor(check.tightestRight - SAFE_L);
      if (narrowed <= 0 || narrowed >= maxW) return null;
      maxW = narrowed;
    }
    return null;
  }
  function buildParagraphs(rawText) {
    var normalized = String(rawText || '').replace(/\r\n?/g, '\n');
    var rawLines = normalized.split('\n');
    while (rawLines.length > 0 && rawLines[0].trim() === '') rawLines.shift();
    while (rawLines.length > 0 && rawLines[rawLines.length - 1].trim() === '') rawLines.pop();
    var paragraphs = [];
    for (var i = 0; i < rawLines.length; i += 1) {
      var line = rawLines[i];
      if (line.trim() === '') {
        paragraphs.push({
          blank: true,
          tokens: []
        });
      } else {
        var tokens = tokenize(line);
        if (tokens.length === 0) paragraphs.push({
          blank: true,
          tokens: []
        });else paragraphs.push({
          blank: false,
          tokens: tokens
        });
      }
    }
    return paragraphs;
  }
  function searchMaxFont(ctx, paragraphs, lo, hi, breakLongWords) {
    var bestLayout = null;
    while (lo <= hi) {
      var mid = lo + hi >> 1;
      var candidate = tryFit(ctx, paragraphs, mid, breakLongWords);
      if (candidate) {
        bestLayout = candidate;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return bestLayout;
  }
  function fallbackTruncatedLayout(ctx, paragraphs) {
    var fontSize = MIN_FONT;
    ctx.font = 'bold ' + fontSize + 'px sans-serif';
    var lineHeight = fontSize * LINE_HEIGHT_RATIO;
    var glyphHalf = fontSize * GLYPH_HALF_RATIO;
    var maxAvailH = SAFE_B - SAFE_T;
    var maxW = Math.floor(maxRightForBand(SAFE_T, SAFE_B) - SAFE_L);
    var maxLines = Math.max(1, Math.floor((maxAvailH - 2 * glyphHalf) / lineHeight) + 1);
    var lines = [];
    for (var i = 0; i < paragraphs.length; i += 1) {
      var p = paragraphs[i];
      if (p.blank) continue;
      var items = buildWrapItems(ctx, p.tokens, maxW, true);
      if (!items) continue;
      var wrapped = greedyWrapItems(ctx, items, maxW);
      for (var j = 0; j < wrapped.length; j += 1) {
        lines.push(wrapped[j]);
        if (lines.length > maxLines) break;
      }
      if (lines.length > maxLines) break;
    }
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[lines.length - 1];
      var units = splitCodePoints(last.text);
      while (units.length > 0 && ctx.measureText(units.join('') + '…').width > maxW) {
        units.pop();
      }
      last.text = units.join('') + '…';
      last.width = ctx.measureText(last.text).width;
    }
    var spanY = Math.max(0, lines.length - 1) * lineHeight;
    var firstY = SAFE_CY - spanY / 2;
    var cxMin = SAFE_L;
    var cxMax = SAFE_R;
    var positioned = [];
    for (i = 0; i < lines.length; i += 1) {
      var y = firstY + i * lineHeight;
      var lineRight = maxRightForBand(y - glyphHalf, y + glyphHalf);
      cxMin = Math.max(cxMin, SAFE_L + lines[i].width / 2);
      cxMax = Math.min(cxMax, lineRight - lines[i].width / 2);
      positioned.push({
        text: lines[i].text,
        width: lines[i].width,
        y: y
      });
    }
    return {
      fontSize: fontSize,
      cx: cxMin <= cxMax ? clamp(SAFE_CX, cxMin, cxMax) : SAFE_L + maxW / 2,
      lines: positioned,
      truncated: true
    };
  }
  function computeLayout(ctx, rawText) {
    var paragraphs = buildParagraphs(rawText);
    var isEmpty = paragraphs.length === 0;
    if (isEmpty) {
      paragraphs = buildParagraphs(EMPTY_HINT);
    }
    var hi = isEmpty ? EMPTY_MAX_FONT : MAX_FONT;
    var best = searchMaxFont(ctx, paragraphs, MIN_FONT, hi, false);
    if (!best || !isEmpty && best.fontSize < 36) {
      var forced = searchMaxFont(ctx, paragraphs, best ? best.fontSize + 1 : MIN_FONT, hi, true);
      if (forced && (!best || forced.fontSize > best.fontSize)) {
        best = forced;
      }
    }
    if (!best) {
      best = fallbackTruncatedLayout(ctx, paragraphs);
    }
    return {
      fontSize: best.fontSize,
      cx: best.cx,
      lines: best.lines,
      isEmpty: isEmpty,
      truncated: !!best.truncated
    };
  }
  var layoutCache = {
    key: null,
    layout: null
  };
  function render(canvas, rawState) {
    var ctx = canvas.getContext('2d');
    var state = normalizeState(rawState);
    var cacheKey = state.text;
    var layout;
    if (layoutCache.key === cacheKey && layoutCache.layout) {
      layout = layoutCache.layout;
    } else {
      layout = computeLayout(ctx, state.text);
      layoutCache.key = cacheKey;
      layoutCache.layout = layout;
    }
    var w = typeof window !== 'undefined' && window.CANVAS_W || canvas.width || DESIGN_W;
    var h = typeof window !== 'undefined' && window.CANVAS_H || canvas.height || DESIGN_H;
    ctx.save();
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(w / DESIGN_W, 0, 0, h / DESIGN_H, 0, 0);
    }
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
    ctx.fillStyle = layout.isEmpty ? EMPTY_COLOR : state.color;
    ctx.font = 'bold ' + layout.fontSize + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < layout.lines.length; i += 1) {
      var line = layout.lines[i];
      ctx.fillText(line.text, layout.cx, line.y);
    }
    ctx.restore();
    return {
      layout: layout,
      state: state
    };
  }
  var api = {
    DESIGN_W: DESIGN_W,
    DESIGN_H: DESIGN_H,
    SAFE_L: SAFE_L,
    SAFE_R: SAFE_R,
    SAFE_T: SAFE_T,
    SAFE_B: SAFE_B,
    SAFE_CX: SAFE_CX,
    SAFE_CY: SAFE_CY,
    CORNER_CENTER_X: CORNER_CENTER_X,
    TOP_CORNER_Y: TOP_CORNER_Y,
    BOTTOM_CORNER_Y: BOTTOM_CORNER_Y,
    CORNER_SAFE_R: CORNER_SAFE_R,
    LINE_HEIGHT_RATIO: LINE_HEIGHT_RATIO,
    GLYPH_HALF_RATIO: GLYPH_HALF_RATIO,
    MIN_FONT: MIN_FONT,
    MAX_FONT: MAX_FONT,
    DEFAULT_COLOR: DEFAULT_COLOR,
    EMPTY_HINT: EMPTY_HINT,
    EMPTY_COLOR: EMPTY_COLOR,
    PRESET_COLORS: PRESET_COLORS,
    normalizeColor: normalizeColor,
    normalizeState: normalizeState,
    colorLuminance: colorLuminance,
    maxRightForBand: maxRightForBand,
    splitCodePoints: splitCodePoints,
    tokenize: tokenize,
    computeLayout: computeLayout,
    render: render
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.TextCardRenderer = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);