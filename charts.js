(function (global) {
  "use strict";

  function niceStep(span, count) {
    if (span <= 0) return 1;
    var step0 = span / count;
    var mag = Math.pow(10, Math.floor(Math.log10(step0)));
    var err = step0 / mag;
    if (err >= 7.5) return 10 * mag;
    if (err >= 3.5) return 5 * mag;
    if (err >= 1.5) return 2 * mag;
    return mag;
  }

  function scaleOf(values, count, fromZero, padFrac) {
    var min = Infinity, max = -Infinity, seen = false;
    for (var i = 0; i < values.length; i++) {
      var arr = values[i];
      for (var j = 0; j < arr.length; j++) {
        var v = arr[j];
        if (v == null || !isFinite(v)) continue;
        seen = true;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    if (!seen) { min = 0; max = 1; }
    if (fromZero && min > 0) min = 0;
    if (fromZero && max < 0) max = 0;
    if (min === max) {
      var pad0 = Math.max(1, Math.abs(min) * 0.08);
      min -= pad0;
      max += pad0;
    } else {
      var pad = (max - min) * (padFrac || 0.06);
      if (!fromZero) min -= pad;
      max += pad;
    }
    var step = niceStep(max - min, count || 5);
    var t0 = Math.floor(min / step) * step;
    var t1 = Math.ceil(max / step) * step;
    if (fromZero && t0 > 0) t0 = 0;
    if (fromZero && t1 < 0) t1 = 0;
    var ticks = [];
    // avoid infinite loop on tiny step
    var guard = 0;
    for (var t = t0; t <= t1 + step * 0.5 && guard < 40; t = +(t + step).toFixed(12), guard++) {
      ticks.push(t);
    }
    return { min: t0, max: t1, ticks: ticks, step: step };
  }

  function fmtNum(v, d) {
    if (v == null || !isFinite(v)) return "—";
    var n = d == null ? 2 : d;
    var s = Math.abs(v) >= 1000 ? v.toFixed(n) : v.toFixed(n);
    return s;
  }

  function pickXTicks(dates, count) {
    var n = dates.length;
    if (n === 0) return [];
    var k = Math.max(2, Math.min(count || 8, n));
    var out = [];
    for (var i = 0; i < k; i++) {
      var idx = Math.round(i * (n - 1) / (k - 1));
      out.push(idx);
    }
    // unique, preserve order
    var seen = {};
    return out.filter(function (i) {
      if (seen[i]) return false;
      seen[i] = true;
      return true;
    });
  }

  function createChart(box, opts) {
    opts = opts || {};
    var canvas = box.querySelector("canvas") || document.createElement("canvas");
    if (!canvas.parentNode) box.appendChild(canvas);
    var state = {
      dates: opts.dates || [],
      series: opts.series || [],
      bars: opts.bars || null, // {values, name}
      ylabelLeft: opts.ylabelLeft || "基金份额（亿份）",
      ylabelRight: opts.ylabelRight || "",
      fromZeroLeft: !!opts.fromZeroLeft,
      barLabel: opts.barLabel || "每日份额变化（亿份）",
      onIndex: opts.onIndex || null,
      active: (opts.dates || []).length ? opts.dates.length - 1 : 0,
      hover: null
    };

    function setData(next) {
      if (next.dates) state.dates = next.dates;
      if (next.series) state.series = next.series;
      if ("bars" in next) state.bars = next.bars;
      if ("ylabelRight" in next) state.ylabelRight = next.ylabelRight;
      if ("fromZeroLeft" in next) state.fromZeroLeft = next.fromZeroLeft;
      if (state.active >= state.dates.length) state.active = Math.max(0, state.dates.length - 1);
      draw();
    }

    function yOf(v, scale, y0, y1) {
      return y0 - (v - scale.min) / (scale.max - scale.min) * (y0 - y1);
    }

    function draw() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var cssW = Math.max(320, box.clientWidth || 800);
      var hasBars = state.bars && state.bars.values && state.bars.values.length;
      var cssH = opts.height || (cssW < 640 ? (hasBars ? 340 : 250) : (hasBars ? 440 : 340));
      canvas.style.width = cssW + "px";
      canvas.style.height = cssH + "px";
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      var hasRight = state.series.some(function (s) { return s.axis === "right"; });
      var padL = 56;
      var padR = hasRight ? 54 : 16;
      var padT = 18;
      var padB = 24;
      var barH = hasBars ? Math.max(64, Math.round(cssH * 0.22)) : 0;
      var gap = hasBars ? 28 : 0;
      var plotW = cssW - padL - padR;
      var plotTop = padT;
      var plotBot = cssH - padB - barH - gap;
      var plotH = plotBot - plotTop;
      if (plotW < 40 || plotH < 40) return;

      var leftVals = state.series.filter(function (s) { return s.axis !== "right"; }).map(function (s) { return s.values; });
      if (!leftVals.length && hasBars) leftVals = [[0]];
      var left = scaleOf(leftVals, 5, state.fromZeroLeft, 0.06);
      var right = null;
      if (hasRight) {
        right = scaleOf(state.series.filter(function (s) { return s.axis === "right"; }).map(function (s) { return s.values; }), 5, false, 0.06);
      }

      var n = state.dates.length;
      var xAt = function (i) {
        if (n <= 1) return padL + plotW / 2;
        return padL + (i / (n - 1)) * plotW;
      };

      // grid + left ticks
      ctx.font = "11px Segoe UI, PingFang SC, Microsoft YaHei, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (var i = 0; i < left.ticks.length; i++) {
        var t = left.ticks[i];
        var y = yOf(t, left, plotBot, plotTop);
        ctx.strokeStyle = "rgba(236,226,206,0.08)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillStyle = "#738398";
        ctx.fillText(fmtTick(t), padL - 8, y);
      }
      if (right) {
        ctx.textAlign = "left";
        for (var r = 0; r < right.ticks.length; r++) {
          var rt = right.ticks[r];
          var ry = yOf(rt, right, plotBot, plotTop);
          ctx.fillStyle = "#738398";
          ctx.fillText(fmtTick(rt), padL + plotW + 8, ry);
        }
      }

      // zero line if in range
      if (left.min < 0 && left.max > 0) {
        ctx.strokeStyle = "rgba(236,226,206,0.28)";
        ctx.beginPath();
        ctx.moveTo(padL, yOf(0, left, plotBot, plotTop));
        ctx.lineTo(padL + plotW, yOf(0, left, plotBot, plotTop));
        ctx.stroke();
      }

      // lines
      state.series.forEach(function (s) {
        var scale = s.axis === "right" ? right : left;
        if (!scale) return;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.axis === "right" ? 1.4 : 1.7;
        if (s.dashed) ctx.setLineDash([5, 4]);
        else ctx.setLineDash([]);
        ctx.beginPath();
        var started = false;
        for (var i = 0; i < n; i++) {
          var v = s.values[i];
          if (v == null || !isFinite(v)) {
            started = false;
            continue;
          }
          var x = xAt(i);
          var y = yOf(v, scale, plotBot, plotTop);
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      });

      // x labels
      ctx.fillStyle = "#738398";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      var xt = pickXTicks(state.dates, cssW < 640 ? 5 : 8);
      for (var k = 0; k < xt.length; k++) {
        var xi = xt[k];
        var x = xAt(xi);
        if (k === 0) ctx.textAlign = "left";
        else if (k === xt.length - 1) ctx.textAlign = "right";
        else ctx.textAlign = "center";
        ctx.fillText(state.dates[xi], x, plotBot + 6);
      }

      // axis titles
      ctx.save();
      ctx.fillStyle = "#9aabbd";
      ctx.font = "11px Segoe UI, PingFang SC, Microsoft YaHei, sans-serif";
      ctx.translate(12, (plotTop + plotBot) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.ylabelLeft, 0, 0);
      ctx.restore();
      if (hasRight && state.ylabelRight) {
        ctx.save();
        ctx.fillStyle = "#9aabbd";
        ctx.font = "11px Segoe UI, PingFang SC, Microsoft YaHei, sans-serif";
        ctx.translate(cssW - 12, (plotTop + plotBot) / 2);
        ctx.rotate(Math.PI / 2);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(state.ylabelRight, 0, 0);
        ctx.restore();
      }

      // bars
      if (hasBars) {
        var bTop = cssH - padB - barH + 14;
        var bBot = cssH - padB;
        var barScale = scaleOf([state.bars.values], 3, false, 0.08);
        // symmetric if mixed signs
        var absMax = Math.max(Math.abs(barScale.min), Math.abs(barScale.max));
        barScale = scaleOf([[-absMax, absMax]], 3, false, 0);
        var zeroY = yOf(0, barScale, bBot, bTop);
        ctx.strokeStyle = "rgba(236,226,206,0.2)";
        ctx.beginPath();
        ctx.moveTo(padL, zeroY);
        ctx.lineTo(padL + plotW, zeroY);
        ctx.stroke();
        ctx.fillStyle = "#738398";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(fmtTick(barScale.max), padL - 8, yOf(barScale.max, barScale, bBot, bTop));
        ctx.fillText(fmtTick(0), padL - 8, zeroY);
        ctx.fillText(fmtTick(barScale.min), padL - 8, yOf(barScale.min, barScale, bBot, bTop));

        var bw = n > 1 ? plotW / (n - 1) * 0.72 : 4;
        bw = Math.max(0.6, Math.min(6, bw));
        for (var bi = 0; bi < n; bi++) {
          var bv = state.bars.values[bi];
          if (bv == null || !isFinite(bv) || bv === 0) continue;
          var bx = xAt(bi);
          var by = yOf(bv, barScale, bBot, bTop);
          ctx.fillStyle = bv > 0 ? "#ff5d6c" : "#1fbf8a";
          var top = Math.min(by, zeroY);
          var h = Math.max(1, Math.abs(by - zeroY));
          ctx.fillRect(bx - bw / 2, top, bw, h);
        }
        ctx.fillStyle = "#738398";
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.font = "11px Segoe UI, PingFang SC, Microsoft YaHei, sans-serif";
        ctx.fillText(state.barLabel, padL, bTop - 2);
      }

      // active / hover marker
      var mark = state.hover != null ? state.hover : state.active;
      if (n && mark >= 0 && mark < n) {
        var mx = xAt(mark);
        ctx.strokeStyle = "rgba(230,201,138,0.55)";
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(mx, plotTop);
        ctx.lineTo(mx, hasBars ? (cssH - padB) : plotBot);
        ctx.stroke();
        ctx.setLineDash([]);
        state.series.forEach(function (s) {
          var v = s.values[mark];
          if (v == null || !isFinite(v)) return;
          var scale = s.axis === "right" ? right : left;
          if (!scale) return;
          var y = yOf(v, scale, plotBot, plotTop);
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(mx, y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      canvas._geom = { padL: padL, padR: padR, plotW: plotW, n: n, cssW: cssW };
    }

    function fmtTick(t) {
      if (Math.abs(t) >= 1000) return String(Math.round(t));
      if (Math.abs(t) >= 10) return t.toFixed(Math.abs(t % 1) < 1e-8 ? 0 : 1);
      return t.toFixed(Math.abs(t % 1) < 1e-8 ? 0 : 2);
    }

    function indexFromEvent(ev) {
      var geom = canvas._geom;
      if (!geom || geom.n <= 1) return 0;
      var rect = canvas.getBoundingClientRect();
      var x = ev.clientX - rect.left;
      var t = (x - geom.padL) / geom.plotW;
      var i = Math.round(t * (geom.n - 1));
      if (i < 0) i = 0;
      if (i > geom.n - 1) i = geom.n - 1;
      return i;
    }

    function emit(i) {
      state.active = i;
      if (state.onIndex) state.onIndex(i);
      draw();
    }

    canvas.addEventListener("mousemove", function (ev) {
      var i = indexFromEvent(ev);
      state.hover = i;
      emit(i);
    });
    canvas.addEventListener("mouseleave", function () {
      state.hover = null;
      draw();
    });
    canvas.addEventListener("click", function (ev) {
      emit(indexFromEvent(ev));
    });
    canvas.addEventListener("touchstart", function (ev) {
      if (!ev.touches[0]) return;
      emit(indexFromEvent(ev.touches[0]));
    }, { passive: true });
    canvas.addEventListener("touchmove", function (ev) {
      if (!ev.touches[0]) return;
      emit(indexFromEvent(ev.touches[0]));
    }, { passive: true });

    window.addEventListener("resize", draw);
    draw();
    if (state.onIndex && state.dates.length) state.onIndex(state.active);
    return { draw: draw, setData: setData, setActive: function (i) { emit(i); }, getActive: function () { return state.active; } };
  }

  global.MonitorChart = { create: createChart, fmtNum: fmtNum };
})(window);
