/* 原理图符号绘制：返回 SVG 片段（局部坐标，原点=器件中心） */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var SY = (NS.symbols = {});
  var E = NS.engine;

  function stub(x1, y1, x2, y2, cls) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="' + (cls || 'sym-wire') + '"/>';
  }
  function l(x1, y1, x2, y2) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="sym-line"/>'; }
  function rect(x, y, w, h, r) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (r || 0) + '" class="sym-body"/>'; }
  function circle(cx, cy, r, cls) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" class="' + (cls || 'sym-body') + '"/>'; }
  function text(x, y, s, cls) { return '<text x="' + x + '" y="' + y + '" class="' + (cls || 'sym-text') + '" text-anchor="middle" dominant-baseline="middle">' + s + '</text>'; }
  function poly(pts) { return '<polygon points="' + pts + '" class="sym-body"/>'; }
  function path(d) { return '<path d="' + d + '" class="sym-body"/>'; }

  /* 引脚到器件体的短连线（仅给外观，不参与连接） */
  function pinStubs(type) {
    var dev = E.DEVICES[type];
    if (!dev) return '';
    var out = '';
    var bodyHalfW, bodyHalfH, kind = dev.kind;
    var W = dev.size[0] / 2, H = dev.size[1] / 2;
    if (type === 'ADDER4') { bodyHalfW = 74; bodyHalfH = 80; }
    else if (type === 'COUNTER4' || type === 'SHIFT4') { bodyHalfW = 50; bodyHalfH = 40; }
    else if (type === 'DEC38') { bodyHalfW = 52; bodyHalfH = 64; }
    else if (type === 'LUT4' || type === 'DAC4' || type === 'ADC4') { bodyHalfW = 60; bodyHalfH = 40; }
    else if (type === 'MUX4') { bodyHalfW = 52; bodyHalfH = 50; }
    else if (type === 'SEG7') { bodyHalfW = 34; bodyHalfH = 42; }
    else if (type === 'NE555') { bodyHalfW = 44; bodyHalfH = 48; }
    else if (kind === 'gate') { bodyHalfW = 27; bodyHalfH = 15; }
    else if (kind === 'dff' || kind === 'jkff' || kind === 'tff') { bodyHalfW = 28; bodyHalfH = 26; }
    else if (kind === 'clock') { bodyHalfW = 28; bodyHalfH = 16; }
    else if (kind === 'opamp' || kind === 'comparator') { bodyHalfW = 30; bodyHalfH = 34; }
    else if (kind === 'bjt') { bodyHalfW = 26; bodyHalfH = 30; }
    else if (kind === 'mos') { bodyHalfW = 26; bodyHalfH = 34; }
    else { bodyHalfW = W - 14; bodyHalfH = H - 6; }
    dev.pins.forEach(function (p) {
      var x2 = p.x, y2 = p.y;
      if (Math.abs(p.x) > bodyHalfW) x2 = Math.sign(p.x) * bodyHalfW;
      if (Math.abs(p.y) > bodyHalfH) y2 = Math.sign(p.y) * bodyHalfH;
      /* 斜向引脚：沿指向中心方向收进 */
      if (p.x !== 0 && p.y !== 0 && (Math.abs(p.x) > bodyHalfW || Math.abs(p.y) > bodyHalfH)) {
        var t = Math.min(bodyHalfW / Math.abs(p.x), bodyHalfH / Math.abs(p.y));
        x2 = p.x * t; y2 = p.y * t;
      }
      out += stub(p.x, p.y, x2, y2);
    });
    return out;
  }

  SY.draw = function (type) {
    var dev = E.DEVICES[type];
    if (!dev) return rect(-30, -20, 60, 40, 4) + text(0, 0, type);
    var s = '', W = dev.size[0] / 2, H = dev.size[1] / 2;
    var k = dev.kind || '';
    switch (type) {
      case 'GND':
        s = l(0, 0, 0, 8) + l(-14, 8, 14, 8) + l(-9, 13, 9, 13) + l(-4, 18, 4, 18); break;
      case 'VCC':
        s = l(0, 0, 0, -6) + l(-10, -6, 10, -6) + text(0, -15, 'VCC', 'sym-text'); break;
      case 'VDC':
        s = circle(0, 0, 18, 'sym-body sym-src') + l(-5, -7, 5, -7) + l(0, -12, 0, -2) + l(-5, 7, 5, 7); break;
      case 'VSIN':
        s = circle(0, 0, 18, 'sym-body sym-src') + path('M-11,2 Q-5.5,-9 0,2 T11,2'); break;
      case 'VPULSE':
        s = circle(0, 0, 18, 'sym-body sym-src') + path('M-11,6 L-11,-6 L-4,-6 L-4,6 L4,6 L4,-6 L11,-6'); break;
      case 'IDC':
        s = circle(0, 0, 18, 'sym-body sym-src') + l(-6, 0, 7, 0) + path('M3,-5 L8,0 L3,5 Z'); break;
      case 'R':
        s = rect(-28, -10, 56, 20, 0); break;
      case 'C':
        s = l(-6, -16, -6, 16) + l(6, -16, 6, 16); break;
      case 'L':
        s = path('M-30,0 A7.5,10 0 0 1 -15,0 A7.5,10 0 0 1 0,0 A7.5,10 0 0 1 15,0 A7.5,10 0 0 1 30,0'); break;
      case 'D':
        s = poly('-14,-12 -14,12 12,0') + l(12, -12, 12, 12); break;
      case 'LED':
        s = poly('-14,-12 -14,12 12,0') + l(12, -12, 12, 12) +
          path('M18,-14 L26,-22 M22,-10 L30,-18 M16,-18 L14,-24 M24,-14 L22,-20'); break;
      case 'ZENER':
        s = poly('-14,-12 -14,12 12,0') + path('M12,-12 L12,12 L20,10 M12,-12 L5,-14'); break;
      case 'NPN':
      case 'PNP':
        var eArrow = type === 'NPN' ? 'M20,40 L6,16 M20,40 L8,30 M20,40 L16,26' : 'M20,40 L6,16 M6,16 L13,13 M6,16 L9,23';
        s = circle(0, 0, 28) + l(-40, 0, -10, 0) + l(-10, -20, -10, 20) + l(-10, -10, 20, -40) + l(-10, 10, 20, 40) +
          '<path d="' + eArrow + '" class="sym-line"/>'; break;
      case 'NMOS':
      case 'PMOS':
        s = circle(0, 0, 30) + l(-40, 0, -16, 0) + l(-16, -20, -16, 20) + l(-6, -22, -6, -10) + l(-6, -6, -6, 6) + l(-6, 10, -6, 22) +
          l(-6, -14, 20, -40) + l(-6, 14, 20, 40) + l(-6, 0, 20, 0) +
          (type === 'NMOS' ? '' : path('M0,-24 L6,-20')); break;
      case 'OPAMP':
      case 'COMPARE':
        s = '<polygon points="-30,-34 -30,34 30,0" class="sym-body"/>' + text(-18, -20, '+', 'sym-text') + text(-18, 20, '−', 'sym-text'); break;
      case 'SW':
        s = circle(-22, 0, 3) + circle(22, 0, 3) + l(-22, 0, 14, -12); break;
      case 'NE555':
        s = rect(-44, -48, 88, 96, 6) + text(0, -34, '555', 'sym-text'); break;
      case 'AND': case 'NAND':
        s = path('M-27,-15 L0,-15 A15,15 0 0 1 0,15 L-27,15 Z') + (type === 'NAND' ? circle(17, 0, 4) : '') + text(-8, 0, '&', 'sym-text'); break;
      case 'OR': case 'NOR':
        s = path('M-27,-15 Q-12,0 -27,15 Q0,15 14,0 Q0,-15 -27,-15 Z') + (type === 'NOR' ? circle(18, 0, 4) : '') + text(-10, 0, '≥1', 'sym-text'); break;
      case 'XOR': case 'XNOR':
        s = path('M-27,-15 Q-12,0 -27,15 Q0,15 14,0 Q0,-15 -27,-15 Z') + path('M-33,-15 Q-18,0 -33,15') + (type === 'XNOR' ? circle(18, 0, 4) : '') + text(-10, 0, '=1', 'sym-text'); break;
      case 'NOT':
        s = '<polygon points="-20,-16 -20,16 14,0" class="sym-body"/>' + circle(18, 0, 4); break;
      case 'DFF': case 'TFF': case 'JKFF':
        s = rect(-28, -26, 56, 52, 4) + l(-28, 20, -20, 20) + text(0, -8, type === 'DFF' ? 'D' : type === 'TFF' ? 'T' : 'JK', 'sym-text'); break;
      case 'CLOCK':
        s = rect(-28, -16, 56, 32, 4) + path('M-18,8 L-18,-8 L-8,-8 L-8,8 L2,8 L2,-8 L12,-8 L12,8 L18,8'); break;
      case 'COUNTER4': case 'SHIFT4':
        s = rect(-50, -40, 100, 80, 6) + text(0, 0, type === 'COUNTER4' ? 'CNT 4' : 'SHIFT 4', 'sym-text'); break;
      case 'ADDER4':
        s = rect(-74, -80, 148, 160, 6) + text(0, -20, 'Σ', 'sym-big') + text(0, 14, 'A + B + Cin', 'sym-text'); break;
      case 'MUX4':
        s = rect(-52, -50, 104, 100, 6) + text(0, 0, 'MUX 4:1', 'sym-text'); break;
      case 'DEC38':
        s = rect(-52, -64, 104, 128, 6) + text(0, 0, 'DEC 3→8', 'sym-text'); break;
      case 'LUT4':
        s = rect(-60, -40, 120, 80, 6) + text(0, 0, 'ROM 16×4', 'sym-text'); break;
      case 'DAC4':
        s = rect(-60, -40, 120, 80, 6) + text(0, 0, 'DAC 4', 'sym-text'); break;
      case 'ADC4':
        s = rect(-60, -40, 120, 80, 6) + text(0, 0, 'ADC 4', 'sym-text'); break;
      case 'SEG7':
        s = rect(-34, -42, 68, 84, 6) +
          '<g class="seg-shape"><rect x="-18" y="-34" width="36" height="5" rx="2"/><rect x="20" y="-28" width="5" height="26" rx="2"/><rect x="20" y="2" width="5" height="26" rx="2"/><rect x="-18" y="29" width="36" height="5" rx="2"/><rect x="-25" y="2" width="5" height="26" rx="2"/><rect x="-25" y="-28" width="5" height="26" rx="2"/><rect x="-18" y="-2" width="36" height="5" rx="2"/></g>';
        break;
      case 'LAMP':
        s = circle(0, 0, 13) + l(-5, -5, 5, 5) + l(5, -5, -5, 5); break;
      default:
        s = rect(-W + 10, -H + 4, dev.size[0] - 20, dev.size[1] - 8, 4) + text(0, 0, dev.short || type);
    }
    return pinStubs(type) + s;
  };

  /* 生成 SVG 元件组（含引脚点） */
  SY.compSvg = function (c, opts) {
    opts = opts || {};
    var dev = E.DEVICES[c.type];
    if (!dev) return '';
    var tf = 'translate(' + c.x + ',' + c.y + ') rotate(' + (c.rot || 0) + ') scale(' + (c.flip ? -1 : 1) + ',1)';
    var s = '<g class="comp' + (opts.sel ? ' sel' : '') + '" data-id="' + c.id + '" transform="' + tf + '">' + SY.draw(c.type);
    /* 引脚命中区（小圆点用于显示；触屏另有更大的透明命中圆 .pin-hit） */
    dev.pins.forEach(function (p) {
      s += '<circle cx="' + p.x + '" cy="' + p.y + '" r="6" class="pin" data-pin="' + p.name + '" data-id="' + c.id + '"/>';
      s += '<circle cx="' + p.x + '" cy="' + p.y + '" r="15" class="pin-hit" data-pin="' + p.name + '" data-id="' + c.id + '"/>';
    });
    s += '</g>';
    return s;
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
