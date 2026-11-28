(function () {
  "use strict";
  var DATA = window.MONITOR;
  if (!DATA) return;

  function toneOf(label) {
    if (label == null || label === "0.00" || label === "0.00%" || label === "+0.00" || label === "+0.00%") return "flat";
    return String(label).charAt(0) === "-" ? "down" : "up";
  }

  function signed(v, d) {
    if (v == null || !isFinite(v)) return "—";
    var n = (d == null ? 2 : d);
    var x = Number(v);
    var s = Math.abs(x).toFixed(n);
    if (x > 0) return "+" + s;
    if (x < 0) return "-" + s;
    return (0).toFixed(n);
  }

  function fmt2(v) {
    if (v == null || !isFinite(v)) return "—";
    return Number(v).toFixed(2);
  }

  function zoneSumAt(codes, i) {
    var sum = 0, any = false;
    for (var k = 0; k < codes.length; k++) {
      var code = codes[k];
      var first = DATA.fundFirst[code];
      var date = DATA.dates[i];
      if (first && date < first) continue;
      var v = DATA.shares[code][i];
      if (v == null) return null;
      sum += v;
      any = true;
    }
    return any ? sum : null;
  }

  function diffs(values) {
    var out = new Array(values.length);
    out[0] = null;
    for (var i = 1; i < values.length; i++) {
      if (values[i] == null || values[i - 1] == null) out[i] = null;
      else out[i] = values[i] - values[i - 1];
    }
    return out;
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function paintLegend(el, series, activeIdx) {
    if (!el) return;
    el.innerHTML = "";
    series.forEach(function (s) {
      var li = document.createElement("li");
      var i = document.createElement("i");
      i.style.background = s.color;
      if (s.dashed) i.className = "dash";
      var name = document.createElement("span");
      name.textContent = s.name;
      li.appendChild(i);
      li.appendChild(name);
      if (activeIdx != null) {
        var b = document.createElement("b");
        var v = s.values[activeIdx];
        b.textContent = v == null ? "—" : (s.axis === "right" ? fmt2(v) : fmt2(v));
        li.appendChild(document.createTextNode(" "));
        li.appendChild(b);
      }
      el.appendChild(li);
    });
  }

  function initHome() {
    if (!document.body || document.body.getAttribute("data-page") !== "home") return;

    // Long-term zone totals
    var colors = DATA.zoneColors;
    var zoneSeries = DATA.zoneOrder.map(function (z) {
      var values = DATA.dates.map(function (_, i) { return zoneSumAt(z.codes, i); });
      return { name: z.label, color: colors[z.label], axis: "left", values: values, codes: z.codes };
    });
    var allValues = DATA.dates.map(function (_, i) {
      var codes = [];
      DATA.zoneOrder.forEach(function (z) { codes = codes.concat(z.codes); });
      return zoneSumAt(codes, i);
    });
    var allDiff = diffs(allValues);

    var longReadout = document.getElementById("long-readout");
    var longLegend = document.getElementById("long-legend");
    var longChart = MonitorChart.create(document.getElementById("long-chart"), {
      dates: DATA.dates,
      series: zoneSeries,
      bars: { values: allDiff, name: "全部合计变动" },
      ylabelLeft: "基金份额（亿份）",
      fromZeroLeft: true,
      barLabel: "每日份额变化（亿份，全部已上市成分合计）",
      onIndex: function (i) {
        var parts = [];
        parts.push('<span class="date">' + DATA.dates[i] + "</span>");
        var tot = allValues[i];
        parts.push('<span class="level">' + (tot == null ? "—" : fmt2(tot)) + "</span>");
        parts.push('<span class="unit">亿份合计</span>');
        var d = allDiff[i];
        if (d != null) {
          parts.push('<span class="dod ' + (d > 0 ? "up" : d < 0 ? "down" : "flat") + '">' + signed(d) + "</span>");
        }
        var items = zoneSeries.map(function (s) {
          var v = s.values[i];
          return '<span>' + s.name + ' <b>' + (v == null ? "—" : fmt2(v)) + "</b></span>";
        }).join("");
        parts.push('<span class="items">' + items + "</span>");
        longReadout.innerHTML = parts.join(" ");
        paintLegend(longLegend, zoneSeries, i);
      }
    });

    // 25-day chart (existing)
    var r = DATA.recent25;
    var shortBox = document.getElementById("chart-box");
    if (shortBox && r) {
      var mode = "total";
      var shortSeries = function (m) {
        var list = [];
        if (m === "total" || m === "all") {
          list.push({ name: r.total.name, color: r.total.color, axis: "left", values: r.total.values });
        }
        if (m === "zones" || m === "all") {
          r.zones.forEach(function (z) {
            list.push({ name: z.name, color: z.color, axis: "left", values: z.values });
          });
        }
        return list;
      };
      var note = document.getElementById("chart-note");
      var legend = document.getElementById("legend");
      var readout = document.getElementById("readout");
      var scrub = document.getElementById("scrub");
      var fromZero = false;
      var short = MonitorChart.create(shortBox, {
        dates: r.dates,
        series: shortSeries(mode),
        bars: null,
        ylabelLeft: "基金份额（亿份）",
        fromZeroLeft: false,
        height: 340,
        onIndex: function (i) {
          if (scrub) scrub.value = String(i);
          var tot = r.total;
          var html = '<span class="date">' + r.dates[i] + "</span>";
          html += '<span class="level">' + tot.labels[i] + "</span>";
          html += '<span class="unit">亿份</span>';
          if (tot.dod[i]) {
            html += '<span class="dod ' + toneOf(tot.dod[i]) + '">较前一日 ' + tot.dod[i] + "</span>";
          }
          readout.innerHTML = html;
          paintLegend(legend, shortSeries(mode).map(function (s, idx) {
            // attach label from source
            if (s.name === tot.name) s._label = tot.labels[i];
            else {
              var z = r.zones.filter(function (zz) { return zz.name === s.name; })[0];
              s._label = z ? z.labels[i] : "";
            }
            return s;
          }), i);
          // override legend values with pre-rounded labels
          if (legend) {
            Array.prototype.forEach.call(legend.querySelectorAll("li"), function (li, idx) {
              var sname = shortSeries(mode)[idx] && shortSeries(mode)[idx].name;
              var label = null;
              if (sname === tot.name) label = tot.labels[i];
              else {
                var z = r.zones.filter(function (zz) { return zz.name === sname; })[0];
                label = z ? z.labels[i] : "—";
              }
              var b = li.querySelector("b");
              if (b) b.textContent = label;
            });
          }
        }
      });
      if (scrub) {
        scrub.max = String(r.dates.length - 1);
        scrub.value = String(r.dates.length - 1);
        scrub.addEventListener("input", function () { short.setActive(Number(scrub.value)); });
      }
      document.querySelectorAll("[data-mode]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          mode = btn.getAttribute("data-mode");
          document.querySelectorAll("[data-mode]").forEach(function (b) {
            var on = b === btn;
            b.classList.toggle("on", on);
            b.setAttribute("aria-pressed", on ? "true" : "false");
          });
          var fz = mode === "all";
          if (mode === "all") note.textContent = "合计与六个专区画在同一纵轴，单位亿份，纵轴从 0 起。专区线都在合计线下方。";
          else if (mode === "zones") note.textContent = "六条线分别是各专区成分份额之和，单位亿份。纵轴按专区的区间缩放。";
          else note.textContent = "纵轴单位是亿份。合计视图按这 25 天的区间放大；叠加分专区时纵轴从 0 起，用来比较绝对规模。";
          short.setData({ series: shortSeries(mode), fromZeroLeft: fz, bars: null });
        });
      });
    }

    // table zone filter
    var filters = document.getElementById("filters");
    if (filters) {
      filters.addEventListener("click", function (ev) {
        var btn = ev.target.closest("button");
        if (!btn) return;
        var zone = btn.getAttribute("data-zone");
        document.querySelectorAll("#filters button").forEach(function (b) {
          var on = b === btn;
          b.classList.toggle("on", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        document.querySelectorAll("#detail tbody tr").forEach(function (tr) {
          var z = tr.getAttribute("data-zone");
          tr.hidden = zone !== "all" && z !== zone;
        });
      });
    }
  }

  function initZone() {
    if (!document.body || document.body.getAttribute("data-page") !== "zone") return;
    var key = document.body.getAttribute("data-zone");
    var zone = DATA.zoneOrder.filter(function (z) { return z.key === key; })[0];
    if (!zone) return;

    var fundColors = ["#f0a36a", "#7eb6ff", "#e6c98a", "#b9a0ff"];
    var checks = document.getElementById("etf-checks");
    var idxCheck = document.getElementById("idx-check");
    var readout = document.getElementById("zone-readout");
    var legend = document.getElementById("zone-legend");

    function selectedCodes() {
      var out = [];
      checks.querySelectorAll("input[type=checkbox]").forEach(function (inp) {
        if (inp.checked) out.push(inp.value);
      });
      return out;
    }

    function showIndex() {
      return idxCheck && idxCheck.checked;
    }

    // find first date any selected / any constituent has data
    function startIndex(codes) {
      var first = null;
      codes.forEach(function (c) {
        var f = DATA.fundFirst[c];
        if (f && (first == null || f < first)) first = f;
      });
      if (!first) return 0;
      var idx = DATA.dates.indexOf(first);
      return idx < 0 ? 0 : idx;
    }

    var chart = null;
    var currentPayload = null;

    function rebuild() {
      var codes = selectedCodes();
      var start = startIndex(codes.length ? codes : zone.codes);
      var dates = DATA.dates.slice(start);
      var series = [];
      codes.forEach(function (code, n) {
        var fund = DATA.funds.filter(function (f) { return f.code === code; })[0];
        series.push({
          name: fund ? fund.name : code,
          color: fundColors[n % fundColors.length],
          axis: "left",
          values: DATA.shares[code].slice(start)
        });
      });
      if (codes.length > 1) {
        var sum = dates.map(function (_, i) { return zoneSumAt(codes, start + i); });
        series.push({
          name: "已勾选合计",
          color: "#f4ead6",
          axis: "left",
          values: sum
        });
      }
      if (showIndex()) {
        series.push({
          name: zone.index_name,
          color: "#9aa8b8",
          axis: "right",
          dashed: true,
          values: DATA.indexCloses[zone.index_code].slice(start)
        });
      }
      var barSource;
      if (codes.length === 0) barSource = dates.map(function () { return null; });
      else if (codes.length === 1) barSource = diffs(DATA.shares[codes[0]].slice(start));
      else barSource = diffs(dates.map(function (_, i) { return zoneSumAt(codes, start + i); }));

      var payload = {
        dates: dates,
        series: series,
        bars: { values: barSource, name: "每日份额变化" },
        ylabelLeft: "基金份额（亿份）",
        ylabelRight: showIndex() ? "指数点位" : "",
        fromZeroLeft: true,
        barLabel: "每日份额变化（亿份" + (codes.length > 1 ? "，已勾选合计" : "") + "）"
      };

      currentPayload = payload;
      if (!chart) {
        chart = MonitorChart.create(document.getElementById("zone-chart"), Object.assign({}, payload, {
          onIndex: function (i) {
            renderReadout(i, currentPayload);
          }
        }));
      } else {
        chart.setData(payload);
        renderReadout(chart.getActive(), currentPayload);
      }
    }

    function renderReadout(i, payload) {
      if (!payload.dates.length) {
        readout.innerHTML = "";
        return;
      }
      if (i < 0) i = 0;
      if (i >= payload.dates.length) i = payload.dates.length - 1;
      var html = '<span class="date">' + payload.dates[i] + "</span>";
      var items = "";
      payload.series.forEach(function (s) {
        var v = s.values[i];
        items += "<span>" + s.name + " <b>" + (v == null ? "—" : fmt2(v)) + "</b></span>";
      });
      var d = payload.bars && payload.bars.values[i];
      if (d != null) {
        html += '<span class="dod ' + (d > 0 ? "up" : d < 0 ? "down" : "flat") + '">当日变化 ' + signed(d) + " 亿份</span>";
      }
      html += '<span class="items">' + items + "</span>";
      readout.innerHTML = html;
      paintLegend(legend, payload.series, i);
    }

    if (checks) {
      checks.addEventListener("change", function (ev) {
        var label = ev.target && ev.target.closest("label");
        if (label) label.classList.toggle("on", ev.target.checked);
        rebuild();
      });
    }
    if (idxCheck) {
      idxCheck.addEventListener("change", function () {
        var label = idxCheck.closest("label");
        if (label) label.classList.toggle("on", idxCheck.checked);
        rebuild();
      });
    }
    rebuild();
  }

  initHome();
  initZone();
})();
