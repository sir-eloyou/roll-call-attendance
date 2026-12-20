/* Print-ready member pass PDF.
   One A4 page, card at true ID-1 size (85.6 x 54 mm), cut marks,
   a size check line, and short instructions under the card. */

const MM = 72 / 25.4;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const CARD_W = 85.6;
const CARD_H = 54;
const CARD_RADIUS = 3.18;

const COLORS = {
  ink: [0.094, 0.094, 0.106],
  soft: [0.16, 0.16, 0.18],
  white: [1, 1, 1],
  cardLine: [0.886, 0.886, 0.906],
  muted: [0.42, 0.42, 0.46],
  light: [0.68, 0.68, 0.72],
  cut: [0.6, 0.6, 0.64],
  faint: [0.78, 0.78, 0.81]
};

const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
];

const CP1252 = {
  0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x2026: 0x85, 0x20ac: 0x80, 0x2122: 0x99
};

function normalize(value) {
  let out = '';
  for (const ch of String(value ?? '')) {
    const code = ch.codePointAt(0);
    if ((code >= 32 && code <= 126) || (code >= 128 && code <= 255)) out += ch;
    else if (CP1252[code]) out += String.fromCharCode(CP1252[code]);
    else if (code === 9 || code === 10 || code === 13) out += ' ';
    else {
      const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      out += plain && /^[\x20-\x7e]+$/.test(plain) ? plain : '?';
    }
  }
  return out;
}

function measure(text, size, bold) {
  let units = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    units += code >= 32 && code <= 126 ? WIDTHS[code - 32] : 556;
  }
  return (units / 1000) * size * (bold ? 1.06 : 1);
}

function fit(value, maxWidth, size, bold) {
  const text = normalize(value);
  if (measure(text, size, bold) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length && measure(`${chars.join('')}...`, size, bold) > maxWidth) chars.pop();
  return `${chars.join('').trimEnd()}...`;
}

function pdfString(value) {
  const text = normalize(value);
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 40 || code === 41 || code === 92) out += `\\${text[i]}`;
    else if (code < 32 || code > 126) out += `\\${code.toString(8).padStart(3, '0')}`;
    else out += text[i];
  }
  return `(${out})`;
}

function wrapLines(value, maxWidth, size, bold, maxLines) {
  const words = normalize(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (!line || measure(test, size, bold) <= maxWidth) {
      line = test;
      continue;
    }
    lines.push(line);
    if (lines.length === maxLines) {
      line = '';
      break;
    }
    line = word;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length) lines[lines.length - 1] = fit(lines[lines.length - 1], maxWidth, size, bold);
  return lines;
}

function mm(value) {
  return value * MM;
}

/* Canvas pixels as an uncompressed RGB image for the PDF. */
function canvasToImage(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const width = canvas.width;
  const height = canvas.height;
  const data = ctx.getImageData(0, 0, width, height).data;
  const bytes = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4) {
    bytes[j] = data[i];
    bytes[j + 1] = data[i + 1];
    bytes[j + 2] = data[i + 2];
    j += 3;
  }
  return { width, height, bytes };
}

function binaryString(bytes) {
  let out = '';
  const step = 8192;
  for (let i = 0; i < bytes.length; i += step) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return out;
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function squarePhoto(img, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  const sourceW = img.naturalWidth || img.width || size;
  const sourceH = img.naturalHeight || img.height || size;
  const side = Math.min(sourceW, sourceH);
  ctx.drawImage(img, (sourceW - side) / 2, (sourceH - side) / 2, side, side, 0, 0, size, size);
  return canvas;
}

function buildFile(qrImage, photoImage, draw) {
  const bodies = [];
  bodies[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  bodies[2] = '<< /Type /Pages /Kids [5 0 R] /Count 1 >>';
  bodies[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  bodies[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  const xobjects = `/Im1 7 0 R${photoImage ? ' /Im2 8 0 R' : ''}`;
  bodies[5] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${xobjects} >> >> /Contents 6 0 R >>`;
  bodies[6] = `<< /Length ${draw.length} >>\nstream\n${draw}endstream`;
  bodies[7] = imageBody(qrImage);

  if (photoImage) bodies[8] = imageBody(photoImage);

  let file = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [0];
  for (let id = 1; id < bodies.length; id += 1) {
    offsets[id] = file.length;
    file += `${id} 0 obj\n${bodies[id]}\nendobj\n`;
  }
  const xrefStart = file.length;
  file += `xref\n0 ${bodies.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < bodies.length; id += 1) {
    file += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  file += `trailer\n<< /Size ${bodies.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(file.length);
  for (let i = 0; i < file.length; i += 1) bytes[i] = file.charCodeAt(i) & 0xff;
  return bytes;
}

function imageBody(image) {
  return `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${image.bytes.length} >>\nstream\n${binaryString(image.bytes)}\nendstream`;
}

export async function buildMemberCardPdf({ name, username, address, code, qrCanvas, photo, printed }) {
  const qrCopy = document.createElement('canvas');
  qrCopy.width = qrCanvas.width;
  qrCopy.height = qrCanvas.height;
  const qrCtx = qrCopy.getContext('2d');
  if (!qrCtx) throw new Error('QR code is not ready.');
  qrCtx.fillStyle = '#ffffff';
  qrCtx.fillRect(0, 0, qrCopy.width, qrCopy.height);
  qrCtx.drawImage(qrCanvas, 0, 0);
  const qrImage = canvasToImage(qrCopy);
  if (!qrImage) throw new Error('QR code is not ready.');

  let photoImage = null;
  if (photo) {
    const img = await loadImage(photo);
    if (img) {
      const square = squarePhoto(img, 240);
      if (square) photoImage = canvasToImage(square);
    }
  }

  const ops = drawCard({ name, username, address, code, photoImage, printed });
  return buildFile(qrImage, photoImage, ops);
}

function drawCard({ name, username, address, code, photoImage, printed }) {
  const C = COLORS;
  const M = mm(20);
  const TEXT_W = PAGE_W - M * 2;
  const CW = mm(CARD_W);
  const CH = mm(CARD_H);
  const x0 = (PAGE_W - CW) / 2;
  const top = PAGE_H - mm(38);
  const cardY = (value) => top - mm(value);
  const pageY = (value) => PAGE_H - mm(value);
  let ops = '';

  const num = (value) => (Math.round(value * 1000) / 1000).toString();
  const setFill = (color) => { ops += `${color.map(num).join(' ')} rg\n`; };
  const setStroke = (color) => { ops += `${color.map(num).join(' ')} RG\n`; };

  function text(x, baseline, value, size, font, color) {
    setFill(color);
    ops += `BT /${font} ${size} Tf 1 0 0 1 ${num(x)} ${num(baseline)} Tm ${pdfString(value)} Tj ET\n`;
  }

  function centerText(center, baseline, value, size, font, color) {
    const width = measure(normalize(value), size, font === 'F2');
    text(center - width / 2, baseline, value, size, font, color);
  }

  function strokeLine(x1, y1, x2, y2, color, width, dash) {
    ops += 'q\n';
    setStroke(color);
    ops += `${num(width)} w\n`;
    if (dash) ops += `[${dash.map(num).join(' ')}] 0 d\n`;
    ops += `${num(x1)} ${num(y1)} m\n${num(x2)} ${num(y2)} l\nS\nQ\n`;
  }

  function rect(x, topY, width, height, fill) {
    setFill(fill);
    ops += `${num(x)} ${num(topY - height)} ${num(width)} ${num(height)} re f\n`;
  }

  function roundedPath(x, topY, width, height, radius) {
    const bottom = topY - height;
    const k = 0.5523 * radius;
    ops += `${num(x + radius)} ${num(bottom)} m\n`;
    ops += `${num(x + width - radius)} ${num(bottom)} l\n`;
    ops += `${num(x + width - radius + k)} ${num(bottom)} ${num(x + width)} ${num(bottom + radius - k)} ${num(x + width)} ${num(bottom + radius)} c\n`;
    ops += `${num(x + width)} ${num(topY - radius)} l\n`;
    ops += `${num(x + width)} ${num(topY - radius + k)} ${num(x + width - radius + k)} ${num(topY)} ${num(x + width - radius)} ${num(topY)} c\n`;
    ops += `${num(x + radius)} ${num(topY)} l\n`;
    ops += `${num(x + radius - k)} ${num(topY)} ${num(x)} ${num(topY - radius + k)} ${num(x)} ${num(topY - radius)} c\n`;
    ops += `${num(x)} ${num(bottom + radius)} l\n`;
    ops += `${num(x)} ${num(bottom + radius - k)} ${num(x + radius - k)} ${num(bottom)} ${num(x + radius)} ${num(bottom)} c\nh\n`;
  }

  function clipRounded(x, topY, width, height, radius) {
    ops += 'q\n';
    roundedPath(x, topY, width, height, radius);
    ops += 'W n\n';
  }

  function circle(cx, cy, radius, fill) {
    const k = 0.5523 * radius;
    setFill(fill);
    ops += `${num(cx + radius)} ${num(cy)} m\n`;
    ops += `${num(cx + radius)} ${num(cy + k)} ${num(cx + k)} ${num(cy + radius)} ${num(cx)} ${num(cy + radius)} c\n`;
    ops += `${num(cx - k)} ${num(cy + radius)} ${num(cx - radius)} ${num(cy + k)} ${num(cx - radius)} ${num(cy)} c\n`;
    ops += `${num(cx - radius)} ${num(cy - k)} ${num(cx - k)} ${num(cy - radius)} ${num(cx)} ${num(cy - radius)} c\n`;
    ops += `${num(cx + k)} ${num(cy - radius)} ${num(cx + radius)} ${num(cy - k)} ${num(cx + radius)} ${num(cy)} c\nf\n`;
  }

  function image(x, topY, width, height, slot) {
    ops += `q\n${num(width)} 0 0 ${num(height)} ${num(x)} ${num(topY - height)} cm /${slot} Do\nQ\n`;
  }

  /* Card body: white base, dark left panel, dark footer strip. */
  ops += 'q\n';
  roundedPath(x0, top, CW, CH, mm(CARD_RADIUS));
  setFill(C.white);
  ops += 'f\nQ\n';

  clipRounded(x0, top, CW, CH, mm(CARD_RADIUS));
  rect(x0, top, mm(46), CH, C.ink);
  rect(x0, cardY(48.5), CW, mm(5.5), C.ink);
  ops += 'Q\n';

  /* Photo or initials. */
  const photoX = x0 + mm(6);
  const photoTop = cardY(8);
  const photoSize = mm(18);
  if (photoImage) {
    clipRounded(photoX, photoTop, photoSize, photoSize, mm(2.5));
    image(photoX, photoTop, photoSize, photoSize, 'Im2');
    ops += 'Q\n';
  } else {
    const cx = photoX + photoSize / 2;
    const cy = photoTop - photoSize / 2;
    circle(cx, cy, photoSize / 2, C.soft);
    const initials = normalize(name).split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
    centerText(cx, cy - 3.2, initials, 10, 'F2', C.white);
  }

  /* Name, username, address on the dark panel. */
  const textX = x0 + mm(6);
  const nameLines = wrapLines(String(name || 'Member').toUpperCase(), mm(38), 7.6, true, 2);
  let lineY = 31.6;
  nameLines.forEach((line) => {
    text(textX, cardY(lineY), line, 7.6, 'F2', C.white);
    lineY += 4.1;
  });
  if (username) {
    text(textX, cardY(lineY + 1.2), fit(`@${username}`, mm(38), 5, false), 5, 'F1', C.light);
    lineY += 5.2;
  }
  if (address) {
    text(textX, cardY(lineY + 1.2), fit(address, mm(38), 4.6, false), 4.6, 'F1', C.faint);
  }

  /* QR code and ID on the white panel. */
  const qrSize = mm(26);
  const qrX = x0 + mm(53);
  const qrTop = cardY(7);
  image(qrX, qrTop, qrSize, qrSize, 'Im1');
  centerText(qrX + qrSize / 2, cardY(36.4), 'SCAN AT MEETING', 3.8, 'F2', C.muted);
  centerText(qrX + qrSize / 2, cardY(41.4), `ID: ${code}`, 4.8, 'F2', C.ink);

  /* Card footer strip. */
  centerText(x0 + CW / 2, cardY(52.2), 'ROLL CALL  ·  MEMBER PASS', 4, 'F2', C.white);

  /* Card border. */
  ops += 'q\n';
  setStroke(C.cardLine);
  ops += '0.6 w\n';
  roundedPath(x0, top, CW, CH, mm(CARD_RADIUS));
  ops += 'S\nQ\n';

  /* Dashed trim line and corner cut marks. */
  strokeLine(x0, top, x0 + CW, top, C.faint, 0.4, [2, 2]);
  strokeLine(x0, top - CH, x0 + CW, top - CH, C.faint, 0.4, [2, 2]);
  strokeLine(x0, top, x0, top - CH, C.faint, 0.4, [2, 2]);
  strokeLine(x0 + CW, top, x0 + CW, top - CH, C.faint, 0.4, [2, 2]);

  const mark = mm(5);
  const gap = mm(2);
  const cutW = 0.5;
  strokeLine(x0 - gap - mark, top, x0 - gap, top, C.cut, cutW);
  strokeLine(x0, top + gap, x0, top + gap + mark, C.cut, cutW);
  strokeLine(x0 + CW + gap, top, x0 + CW + gap + mark, top, C.cut, cutW);
  strokeLine(x0 + CW, top + gap, x0 + CW, top + gap + mark, C.cut, cutW);
  strokeLine(x0 - gap - mark, top - CH, x0 - gap, top - CH, C.cut, cutW);
  strokeLine(x0, top - CH - gap, x0, top - CH - gap - mark, C.cut, cutW);
  strokeLine(x0 + CW + gap, top - CH, x0 + CW + gap + mark, top - CH, C.cut, cutW);
  strokeLine(x0 + CW, top - CH - gap, x0 + CW, top - CH - gap - mark, C.cut, cutW);

  /* Instructions under the card. */
  const how = [
    'Show the QR code to your teacher or leader at each meeting.',
    'Keep the card clean and flat. Do not fold it.',
    'Your code stays the same every time.',
    'If you lose the card, ask your teacher to reset your code.'
  ];
  const printing = [
    'Print at 100% (Actual size). Turn off "Fit to page".',
    'Use thick paper, 200-300 gsm.',
    'Cut along the marks. Laminate the card if you want.',
    'Measure the line below. It must be 85.6 mm.'
  ];

  function bulletList(lines, startY) {
    let y = startY;
    for (const line of lines) {
      circle(M + 1.6, pageY(y) + 2.4, 1.1, C.ink);
      text(M + mm(5), pageY(y), fit(line, TEXT_W - mm(5), 8.5, false), 8.5, 'F1', C.soft);
      y += 6.4;
    }
    return y;
  }

  let y = 118;
  text(M, pageY(y), 'How to use this card', 11, 'F2', C.ink);
  y = bulletList(how, y + 8.5);

  y += 4;
  text(M, pageY(y), 'Print at actual size', 11, 'F2', C.ink);
  y = bulletList(printing, y + 8.5);

  y += 6;
  text(M, pageY(y), 'Size check', 9, 'F2', C.ink);
  text(M + mm(24), pageY(y), 'This line must measure 85.6 mm (3.37 in).', 8, 'F1', C.muted);
  const checkY = pageY(y + 9);
  strokeLine(M, checkY, M + CW, checkY, C.ink, 1);
  strokeLine(M, checkY - mm(3), M, checkY + mm(3), C.ink, 1);
  strokeLine(M + CW, checkY - mm(3), M + CW, checkY + mm(3), C.ink, 1);

  /* Page footer. */
  centerText(PAGE_W / 2, mm(16), `Roll Call  ·  Member pass for ${name}${printed ? `  ·  ${printed}` : ''}`, 7.5, 'F1', C.light);

  return ops;
}
