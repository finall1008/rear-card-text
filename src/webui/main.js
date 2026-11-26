(function () {
  'use strict';

  var renderer = window.TextCardRenderer;
  var bridge = window.bridge;
  if (!renderer) return;

  var dom = {
    bridgeNotice: document.getElementById('bridge-notice'),
    preview: document.getElementById('preview'),
    previewMeta: document.getElementById('preview-meta'),
    textInput: document.getElementById('text-input'),
    clearBtn: document.getElementById('clear-btn'),
    charCount: document.getElementById('char-count'),
    swatches: document.getElementById('swatches'),
    colorLabel: document.getElementById('color-label'),
    colorPicker: document.getElementById('color-picker'),
    colorHex: document.getElementById('color-hex'),
    contrastWarn: document.getElementById('contrast-warn'),
    saveBtn: document.getElementById('save-btn'),
    status: document.getElementById('status'),
    errorBanner: document.getElementById('error-banner')
  };

  var state = { text: '', color: renderer.DEFAULT_COLOR };
  var dirty = false;
  var saving = false;
  var previewQueued = false;

  function setStatus(message) {
    dom.status.textContent = message || '';
  }

  function setError(message) {
    if (message) {
      dom.errorBanner.textContent = message;
      dom.errorBanner.hidden = false;
    } else {
      dom.errorBanner.hidden = true;
      dom.errorBanner.textContent = '';
    }
  }

  function renderPreview() {
    var result = renderer.render(dom.preview, state);
    var layout = result.layout;
    if (layout.isEmpty) {
      dom.previewMeta.textContent = '默认占位预览';
    } else if (layout.truncated) {
      dom.previewMeta.textContent = '字号 ' + layout.fontSize + 'px · ' + layout.lines.length + ' 行（已截断）';
    } else {
      dom.previewMeta.textContent = '字号 ' + layout.fontSize + 'px · ' + layout.lines.length + ' 行';
    }
  }

  function schedulePreview() {
    if (previewQueued) return;
    previewQueued = true;
    window.requestAnimationFrame(function () {
      previewQueued = false;
      renderPreview();
    });
  }

  function updateColorUi(syncHexInput) {
    dom.colorLabel.textContent = state.color;
    dom.colorPicker.value = state.color;
    if (syncHexInput) dom.colorHex.value = state.color;
    var buttons = dom.swatches.querySelectorAll('.swatch');
    for (var i = 0; i < buttons.length; i += 1) {
      var btn = buttons[i];
      var match = btn.getAttribute('data-color') === state.color;
      btn.setAttribute('aria-checked', match ? 'true' : 'false');
    }
    dom.contrastWarn.hidden = renderer.colorLuminance(state.color) >= 0.04;
  }

  function updateCharCount() {
    var count = renderer.splitCodePoints(state.text).length;
    dom.charCount.textContent = count + ' 字';
  }

  function applyLoadedConfig(cfg) {
    var next = renderer.normalizeState(cfg || {});
    state.text = next.text;
    state.color = next.color;
    dom.textInput.value = state.text;
    updateCharCount();
    updateColorUi(true);
    schedulePreview();
  }

  function buildSwatches() {
    dom.swatches.innerHTML = '';
    renderer.PRESET_COLORS.forEach(function (preset) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('data-color', preset.hex);
      btn.setAttribute('aria-checked', preset.hex === state.color ? 'true' : 'false');

      var dot = document.createElement('span');
      dot.className = 'swatch-dot';
      dot.style.background = preset.hex;

      var name = document.createElement('span');
      name.textContent = preset.name;

      btn.appendChild(dot);
      btn.appendChild(name);
      btn.addEventListener('click', function () {
        dirty = true;
        state.color = preset.hex;
        setError('');
        setStatus('');
        updateColorUi(true);
        schedulePreview();
      });
      dom.swatches.appendChild(btn);
    });
  }

  dom.textInput.addEventListener('input', function () {
    dirty = true;
    state.text = dom.textInput.value;
    setError('');
    setStatus('');
    updateCharCount();
    schedulePreview();
  });

  dom.clearBtn.addEventListener('click', function () {
    dirty = true;
    state.text = '';
    dom.textInput.value = '';
    setError('');
    setStatus('');
    updateCharCount();
    schedulePreview();
  });

  dom.colorPicker.addEventListener('input', function () {
    dirty = true;
    state.color = renderer.normalizeColor(dom.colorPicker.value);
    setError('');
    setStatus('');
    updateColorUi(true);
    schedulePreview();
  });

  dom.colorHex.addEventListener('input', function () {
    var raw = dom.colorHex.value.trim();
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)) {
      dirty = true;
      state.color = renderer.normalizeColor(raw);
      setError('');
      setStatus('');
      updateColorUi(false);
      schedulePreview();
    }
  });

  dom.colorHex.addEventListener('blur', function () {
    dom.colorHex.value = state.color;
  });

  dom.saveBtn.addEventListener('click', async function () {
    if (!bridge || saving) return;
    saving = true;
    dom.saveBtn.disabled = true;
    setError('');
    setStatus('正在保存…');
    try {
      await bridge.config.set('text', state.text);
      await bridge.config.set('color', state.color);
      if (bridge.card && bridge.card.saveSnapshot) {
        await bridge.card.saveSnapshot({
          schemaVersion: 1,
          text: state.text,
          color: state.color
        });
      }
      if (bridge.card && bridge.card.requestRefresh) {
        await bridge.card.requestRefresh();
      }
      dirty = false;
      setStatus('已保存并同步到背屏');
    } catch (error) {
      setStatus('');
      setError('保存失败：' + (error && error.message ? error.message : String(error)));
    } finally {
      saving = false;
      dom.saveBtn.disabled = false;
    }
  });

  buildSwatches();
  updateCharCount();
  updateColorUi(true);
  renderPreview();

  if (!bridge) {
    dom.bridgeNotice.hidden = false;
    dom.saveBtn.disabled = true;
    setStatus('未检测到卡片桥环境');
  } else {
    dom.bridgeNotice.hidden = true;
    bridge.config.get().then(function (cfg) {
      if (!dirty) applyLoadedConfig(cfg);
    }).catch(function (error) {
      setError('读取当前配置失败：' + (error && error.message ? error.message : String(error)));
    });
    if (bridge.config.onChange) {
      bridge.config.onChange(function (cfg) {
        if (!dirty && !saving) applyLoadedConfig(cfg);
      });
    }
  }
})();
