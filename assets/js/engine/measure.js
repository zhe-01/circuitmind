/* 仪器量测：波形参数、FFT、相位差、自动量测 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var M = (NS.measure = NS.measure || {});

  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }

  /* 分析一段波形（Float64Array + 时间轴） */
  M.analyze = function (t, y) {
    var n = y.length;
    if (!n) return { n: 0 };
    var vmin = Infinity, vmax = -Infinity, sum = 0, sum2 = 0;
    for (var i = 0; i < n; i++) {
      var v = y[i];
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
      sum += v; sum2 += v * v;
    }
    var avg = sum / n;
    var rms = Math.sqrt(sum2 / n);
    var acRms = Math.sqrt(Math.max(rms * rms - avg * avg, 0));
    var vpp = vmax - vmin;
    var t0 = t[0], t1 = t[n - 1], T = t1 - t0;
    /* 过零检测（上升沿）求频率 */
    var mid = (vmax + vmin) / 2;
    var crosses = [];
    for (i = 1; i < n; i++) {
      if (y[i - 1] < mid && y[i] >= mid && vpp > 1e-9) {
        var frac = (mid - y[i - 1]) / (y[i] - y[i - 1] + 1e-30);
        crosses.push(t[i - 1] + frac * (t[i] - t[i - 1]));
      }
    }
    var freq = 0, period = 0;
    if (crosses.length >= 2) {
      period = (crosses[crosses.length - 1] - crosses[0]) / (crosses.length - 1);
      freq = period > 0 ? 1 / period : 0;
    }
    /* 占空比（高于 mid 的时间占比） */
    var hi = 0;
    for (i = 0; i < n; i++) if (y[i] > mid) hi++;
    var duty = n ? hi / n * 100 : 0;
    /* 10%~90% 上升时间（用第一个完整上升沿） */
    var riseTime = 0;
    if (vpp > 1e-9) {
      var lo = vmin + 0.1 * vpp, hiL = vmin + 0.9 * vpp;
      for (i = 1; i < n; i++) {
        if (y[i - 1] < lo && y[i] >= lo) {
          var t10 = i, t90 = -1;
          for (var j = i; j < n; j++) {
            if (y[j - 1] < hiL && y[j] >= hiL) { t90 = j; break; }
          }
          if (t90 > 0) { riseTime = t[t90] - t[t10]; }
          break;
        }
      }
    }
    return { n: n, vmin: vmin, vmax: vmax, vpp: vpp, vavg: avg, vdc: avg, vrms: rms, acRms: acRms, freq: freq, period: period, duty: duty, riseTime: riseTime, tStart: t0, tEnd: t1 };
  };

  /* 相位差（度）：deg>0 表示 a 超前 b，deg<0 表示 a 滞后 b */
  M.phaseDiff = function (t, a, b) {
    var n = a.length;
    if (!n) return { lag: 0, deg: 0, corr: 0 };
    var ma = mean(a), mb = mean(b);
    var sa = 0, sb = 0, i;
    for (i = 0; i < n; i++) { var da = a[i] - ma, db = b[i] - mb; sa += da * da; sb += db * db; }
    if (sa < 1e-18 || sb < 1e-18) return { lag: 0, deg: 0, corr: 0 };
    var best = -1e99, bestLag = 0;
    var maxLag = Math.min(Math.floor(n / 2), 2000);
    for (var lag = -maxLag; lag <= maxLag; lag++) {
      var s = 0, cnt = 0;
      for (i = 0; i < n; i++) {
        var j = i + lag;
        if (j < 0 || j >= n) continue;
        s += (a[i] - ma) * (b[j] - mb); cnt++;
      }
      if (cnt > n * 0.3) {
        var r = s / cnt;
        if (r > best) { best = r; bestLag = lag; }
      }
    }
    var dt = n > 1 ? t[1] - t[0] : 0;
    var info = M.analyze(t, b);
    var period = info.freq > 0 ? 1 / info.freq : 0;
    var lagT = bestLag * dt;
    var deg = period > 0 ? (lagT / period) * 360 : 0;
    while (deg > 180) deg -= 360;
    while (deg < -180) deg += 360;
    return { lag: lagT, deg: deg, corr: best / Math.sqrt(sa * sb / (n * n) + 1e-30) };
  };

  /* 简易 FFT（基 2，返回幅度谱 [ {f, mag} ], 前 N/2 点） */
  M.fft = function (t, y) {
    var n = 1;
    while (n * 2 <= y.length && n < 4096) n *= 2;
    if (n < 4) return [];
    var re = new Float64Array(n), im = new Float64Array(n);
    var avg = 0, i, j;
    for (i = 0; i < n; i++) avg += y[i];
    avg /= n;
    for (i = 0; i < n; i++) re[i] = y[i] - avg;
    /* 位反转 */
    for (i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var tr = re[i]; re[i] = re[j]; re[j] = tr; }
    }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len;
      var wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (var k = 0; k < len / 2; k++) {
          var ur = re[i + k], ui = im[i + k];
          var vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
          var vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
          re[i + k] = ur + vr; im[i + k] = ui + vi;
          re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
          var ncr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
    var dt = n > 1 ? t[1] - t[0] : 1;
    var fs = 1 / dt;
    var out = [];
    for (i = 1; i < n / 2; i++) {
      var mag = 2 * Math.sqrt(re[i] * re[i] + im[i] * im[i]) / n;
      out.push({ f: i * fs / n, mag: mag });
    }
    return out;
  };

  /* 自动量测表（示波器读数） */
  M.autoTable = function (t, y) {
    var a = M.analyze(t, y);
    return [
      { k: 'Vpp', v: NS.util.formatSI(a.vpp, 'V', 3) },
      { k: 'Vmax', v: NS.util.formatSI(a.vmax, 'V', 3) },
      { k: 'Vmin', v: NS.util.formatSI(a.vmin, 'V', 3) },
      { k: 'Vavg(直流)', v: NS.util.formatSI(a.vdc, 'V', 3) },
      { k: 'Vrms(有效值)', v: NS.util.formatSI(a.vrms, 'V', 3) }
    ];
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
