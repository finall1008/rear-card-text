function asyncGeneratorStep(n, t, e, r, o, a, c) { try { var i = n[a](c), u = i.value; } catch (n) { return void e(n); } i.done ? t(u) : Promise.resolve(u).then(r, o); }
function _asyncToGenerator(n) { return function () { var t = this, e = arguments; return new Promise(function (r, o) { var a = n.apply(t, e); function _next(n) { asyncGeneratorStep(a, r, o, _next, _throw, "next", n); } function _throw(n) { asyncGeneratorStep(a, r, o, _next, _throw, "throw", n); } _next(void 0); }); }; }
(function () {
  'use strict';

  var canvas = document.getElementById('rear');
  var renderer = window.TextCardRenderer;
  if (!canvas || !renderer) return;
  var state = {
    text: '',
    color: renderer.DEFAULT_COLOR
  };
  var queued = false;
  var hasDrawn = false;
  var lastKey = null;
  function draw() {
    hasDrawn = true;
    renderer.render(canvas, state);
  }
  function requestDraw() {
    if (queued) return;
    queued = true;
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(function () {
        queued = false;
        draw();
      });
    } else {
      queued = false;
      draw();
    }
  }
  function serialize(s) {
    return JSON.stringify({
      text: s.text,
      color: s.color
    });
  }
  function applyState(raw, persistSnapshot) {
    var next = renderer.normalizeState(raw);
    var key = serialize(next);
    if (key !== lastKey || !hasDrawn) {
      state = next;
      lastKey = key;
      requestDraw();
    }
    if (persistSnapshot && typeof bridge !== 'undefined' && bridge.card && bridge.card.saveSnapshot) {
      try {
        var pending = bridge.card.saveSnapshot({
          schemaVersion: 1,
          text: next.text,
          color: next.color
        });
        if (pending && typeof pending.catch === 'function') {
          pending.catch(function () {});
        }
      } catch (_) {}
    }
  }
  function load() {
    return _load.apply(this, arguments);
  } // AOD 唤醒时宿主只截取最初一两帧，必须在任何 await 之前同步绘制上次快照。
  function _load() {
    _load = _asyncToGenerator(function* () {
      if (typeof bridge === 'undefined' || !bridge.config) {
        requestDraw();
        return;
      }
      try {
        var cfg = yield bridge.config.get();
        applyState(cfg || {}, true);
      } catch (error) {
        if (bridge.log && bridge.log.warn) {
          bridge.log.warn('读取配置失败: ' + error);
        }
        if (!hasDrawn) requestDraw();
      }
    });
    return _load.apply(this, arguments);
  }
  if (typeof bridge !== 'undefined' && bridge.card && bridge.card.readSnapshot) {
    try {
      var snapshot = bridge.card.readSnapshot();
      if (snapshot && (typeof snapshot.text === 'string' || typeof snapshot.color === 'string')) {
        state = renderer.normalizeState(snapshot);
        lastKey = serialize(state);
        draw();
      }
    } catch (_) {}
  }
  if (typeof bridge !== 'undefined') {
    if (bridge.config && bridge.config.onChange) {
      bridge.config.onChange(function (cfg) {
        applyState(cfg || {}, true);
      });
    }
    if (bridge.card && bridge.card.onRefresh) {
      bridge.card.onRefresh(load);
    }
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden === true || document.visibilityState === 'hidden') return;
      if (typeof bridge !== 'undefined' && bridge.card && bridge.card.readSnapshot) {
        try {
          var latest = bridge.card.readSnapshot();
          if (latest && (typeof latest.text === 'string' || typeof latest.color === 'string')) {
            applyState(latest, false);
          }
        } catch (_) {}
      }
      requestDraw();
      load();
    });
  }
  load();
  requestDraw();
})();