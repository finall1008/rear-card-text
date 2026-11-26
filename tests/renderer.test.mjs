import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const rendererSource = fs.readFileSync(path.join(root, 'src/shared/renderer.js'), 'utf8');
const sandbox = { window: undefined };
sandbox.globalThis = sandbox;
vm.runInNewContext(rendererSource, sandbox, { filename: 'src/shared/renderer.js' });
const renderer = sandbox.TextCardRenderer;

function parseFontPx(fontStr) {
  const m = /(\d+(?:\.\d+)?)px/.exec(String(fontStr || ''));
  return m ? Number(m[1]) : 16;
}

function measureWidth(text, fontSize) {
  let width = 0;
  for (const ch of renderer.splitCodePoints(text)) {
    const code = ch.codePointAt(0);
    if (ch === ' ') {
      width += fontSize * 0.32;
    } else if (code <= 0x007f) {
      width += fontSize * 0.62;
    } else {
      width += fontSize * 1.0;
    }
  }
  return width;
}

function createMockCanvas() {
  const draws = [];
  const ctx = {
    font: 'bold 16px sans-serif',
    fillStyle: '#000000',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    setTransform() {},
    fillRect() {},
    measureText(text) {
      const px = parseFontPx(ctx.font);
      return { width: measureWidth(String(text || ''), px) };
    },
    fillText(text, x, y) {
      const px = parseFontPx(ctx.font);
      draws.push({
        text,
        x,
        y,
        fontSize: px,
        width: measureWidth(text, px),
        fillStyle: ctx.fillStyle
      });
    }
  };
  return {
    width: renderer.DESIGN_W,
    height: renderer.DESIGN_H,
    draws,
    ctx,
    getContext() {
      return ctx;
    }
  };
}

function assertDrawsWithinSafeArea(draws) {
  assert.ok(draws.length >= 1, 'expected at least one drawn line');
  for (const d of draws) {
    const glyphHalf = d.fontSize * renderer.GLYPH_HALF_RATIO;
    const xLeft = d.x - d.width / 2;
    const xRight = d.x + d.width / 2;
    const yTop = d.y - glyphHalf;
    const yBottom = d.y + glyphHalf;
    const maxRight = renderer.maxRightForBand(yTop, yBottom);

    assert.ok(xLeft >= renderer.SAFE_L - 0.5, `left overflow: ${xLeft} < ${renderer.SAFE_L} (${d.text})`);
    assert.ok(xRight <= maxRight + 0.5, `right/corner overflow: ${xRight} > ${maxRight} (${d.text})`);
    assert.ok(yTop >= renderer.SAFE_T - 0.5, `top overflow: ${yTop} < ${renderer.SAFE_T} (${d.text})`);
    assert.ok(yBottom <= renderer.SAFE_B + 0.5, `bottom overflow: ${yBottom} > ${renderer.SAFE_B} (${d.text})`);
  }
}

test('normalizeColor handles short hex, uppercase, and invalid inputs', () => {
  assert.equal(renderer.normalizeColor('#FFF'), '#ffffff');
  assert.equal(renderer.normalizeColor(' #ffE600 '), '#ffe600');
  assert.equal(renderer.normalizeColor('not-a-color'), '#ffffff');
  assert.equal(renderer.normalizeColor(null), '#ffffff');
});

test('empty or whitespace text renders hint with empty color', () => {
  const canvas = createMockCanvas();
  const res = renderer.render(canvas, { text: '   \n  ', color: '#ffe600' });
  assert.equal(res.layout.isEmpty, true);
  assert.ok(res.layout.fontSize <= 72);
  assertDrawsWithinSafeArea(canvas.draws);
  assert.equal(canvas.draws[0].fillStyle, renderer.EMPTY_COLOR);
});

test('single CJK character uses huge font size inside safe area', () => {
  const canvas = createMockCanvas();
  const res = renderer.render(canvas, { text: '忙', color: '#00ff6a' });
  assert.equal(res.layout.isEmpty, false);
  assert.ok(res.layout.fontSize >= 380, `expected >= 380px, got ${res.layout.fontSize}`);
  assert.equal(canvas.draws.length, 1);
  assert.equal(canvas.draws[0].fillStyle, '#00ff6a');
  assertDrawsWithinSafeArea(canvas.draws);
});

test('4 CJK characters balance into 2+2 lines for much larger font size', () => {
  const canvas = createMockCanvas();
  const res = renderer.render(canvas, { text: '请勿打扰', color: '#ffe600' });
  assert.equal(res.layout.lines.length, 2);
  assert.deepEqual(Array.from(res.layout.lines.map((l) => l.text)), ['请勿', '打扰']);
  assert.ok(res.layout.fontSize >= 200, `expected >= 200px, got ${res.layout.fontSize}`);
  assertDrawsWithinSafeArea(canvas.draws);
});

test('longer CJK sentence keeps punctuation attached and maximizes font size', () => {
  const canvas = createMockCanvas();
  const res = renderer.render(canvas, { text: '正在写代码，有事请发微信联系', color: '#00e5ff' });
  for (const line of res.layout.lines) {
    assert.ok(!/^[，。！？、]/.test(line.text), `line must not start with punctuation: ${line.text}`);
  }
  assert.ok(res.layout.fontSize >= 90, `expected >= 90px, got ${res.layout.fontSize}`);
  assertDrawsWithinSafeArea(canvas.draws);
});

test('English words wrap cleanly on spaces without mid-word split', () => {
  const canvas = createMockCanvas();
  const res = renderer.render(canvas, { text: 'DO NOT DISTURB', color: '#ffffff' });
  const joined = res.layout.lines.map((l) => l.text).join(' ');
  assert.equal(joined, 'DO NOT DISTURB');
  for (const line of res.layout.lines) {
    for (const word of line.text.split(' ')) {
      assert.ok(['DO', 'NOT', 'DISTURB'].includes(word), `unexpected split word: ${word}`);
    }
  }
  assertDrawsWithinSafeArea(canvas.draws);
});

test('explicit newlines are preserved', () => {
  const canvas = createMockCanvas();
  const res = renderer.render(canvas, { text: '开会中\n请勿打扰', color: '#ff9500' });
  assert.equal(res.layout.lines[0].text, '开会中');
  assert.equal(res.layout.lines.slice(1).map((l) => l.text).join(''), '请勿打扰');
  assertDrawsWithinSafeArea(canvas.draws);
});

test('emoji surrogate pairs stay intact', () => {
  const canvas = createMockCanvas();
  const res = renderer.render(canvas, { text: '🔥 加班中', color: '#ff3b30' });
  const combined = res.layout.lines.map((l) => l.text).join('');
  assert.ok(combined.includes('🔥'));
  assertDrawsWithinSafeArea(canvas.draws);
});

test('very long unbroken ASCII string and long essay stay within bounds', () => {
  const longTokenCanvas = createMockCanvas();
  renderer.render(longTokenCanvas, {
    text: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    color: '#ffffff'
  });
  assertDrawsWithinSafeArea(longTokenCanvas.draws);

  const essayCanvas = createMockCanvas();
  const essay = '今天要完成需求开发、单元测试、模拟器部署、背屏实机截图验证以及代码整理。'.repeat(12);
  const res = renderer.render(essayCanvas, { text: essay, color: '#ffffff' });
  assert.ok(res.layout.fontSize >= renderer.MIN_FONT);
  assertDrawsWithinSafeArea(essayCanvas.draws);
});
