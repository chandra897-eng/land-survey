// Makes the PDF inside the app (no browser print, so no web address or browser page footer).
// layoutPages() splits report HTML into real A4 sheets; pagesToPDF() draws each sheet at 300 dpi with a hidden text layer.
const PX = 96 / 25.4, W = 210 * PX, H = 297 * PX, BODY_H = 254 * PX;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const offstage = () => { const h = el('div', 'offstage'); document.body.append(h); return h; };

// html: .plan-page divs become one sheet each; everything in .sched flows over as many sheets as it needs.
export function layoutPages(html, footLeft) {
  const host = offstage(), src = el('div', '', html), pages = [];
  let body = null, wm = false, head = null;
  const sheet = () => { const p = el('div', 'a4'); host.append(p); pages.push(p); return p; };
  const newPage = () => {
    const carry = body?.lastElementChild?.tagName === 'H3' ? body.lastElementChild : null;     // a heading never stays alone at the bottom
    const p = sheet(); body = el('div', 'a4-body sched'); p.append(body);
    if (wm) p.append(el('div', 'wm', 'PRACTICE · SIMULATED GPS'));
    if (head) body.append(head.cloneNode(true));
    body.base = body.childElementCount; if (carry) body.append(carry);
  };
  const fits = () => body.offsetHeight <= BODY_H, fresh = () => body.childElementCount <= body.base;
  const flow = (node, items, shellOf, into) => {                                                 // tables by row, lists by item
    let shell = null;
    items.forEach((it, i) => {
      if (!shell) { shell = shellOf(i); body.append(shell); }
      into(shell).append(it);
      if (!fits() && into(shell).childElementCount + (fresh() ? 0 : 1) > 1) {
        it.remove(); if (!into(shell).childElementCount) shell.remove();
        newPage(); shell = shellOf(i); body.append(shell); into(shell).append(it);
      }
    });
  };
  const place = node => {
    body.append(node); if (fits()) return;
    const tall = node.offsetHeight > BODY_H * .8; node.remove();
    if (node.tagName === 'TABLE') {
      const th = node.tHead, rows = [...node.tBodies].flatMap(b => [...b.rows]); [...(node.tFoot?.rows || [])].forEach(r => { r.classList.add('tf'); rows.push(r); });
      return flow(node, rows, () => { const t = node.cloneNode(false); if (th) t.append(th.cloneNode(true)); t.append(el('tbody')); return t; }, t => t.tBodies[0]);
    }
    if (node.tagName === 'OL' || node.tagName === 'UL') return flow(node, [...node.children], i => { const t = node.cloneNode(false); if (t.tagName === 'OL') t.start = i + 1; return t; }, t => t);
    if (tall && node.children.length) return [...node.children].forEach(place);
    if (!fresh()) newPage();
    body.append(node);
  };
  [...src.children].forEach(pg => {
    if (pg.classList.contains('plan-page')) { const p = sheet(), b = el('div', 'a4-plan'); b.append(...pg.childNodes); p.append(b); return; }
    wm = !!pg.querySelector('.wm'); pg.querySelector('.wm')?.remove();
    head = null; body = null; newPage();
    [...pg.children].forEach(place);
  });
  pages.forEach((p, i) => { const f = el('div', 'a4-foot'); f.append(el('span', '', ''), el('span', '', `Sheet ${i + 1} of ${pages.length}`)); f.firstChild.textContent = footLeft; p.append(f); });
  host.remove(); pages.forEach(p => p.remove());
  return pages;
}

const clear = c => !c || c === 'transparent' || /^rgba\(.*, 0\)$/.test(c);
const loadSVG = (svg, w, h) => new Promise((ok, no) => {
  const c = svg.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', w); c.setAttribute('height', h); c.removeAttribute('class'); c.querySelectorAll('image').forEach(i => i.remove());      // photos are drawn on their own: Safari leaves them out here
  const img = new Image(); img.onload = () => ok(img); img.onerror = () => no(new Error('A drawing could not be added to the PDF.'));
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c));
});

async function paint(page, ctx, k, words, links) {
  const o = page.getBoundingClientRect(), jobs = [];
  const text = (node, cs) => {
    const s = node.nodeValue; if (!s.trim()) return;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = cs.color;
    const m = ctx.measureText('Hg'), fs = parseFloat(cs.fontSize), fa = m.fontBoundingBoxAscent ?? fs * .8, fd = m.fontBoundingBoxDescent ?? fs * .2;
    const up = cs.textTransform === 'uppercase', spaced = parseFloat(cs.letterSpacing) > 0, r = document.createRange();
    const put = (a, b, note) => {
      r.setStart(node, a); r.setEnd(node, b); const q = r.getClientRects();
      if (!q.length) return; if (q.length > 1 && b - a > 1) { for (let i = a; i < b; i++) put(i, i + 1, note); return; }
      const t = up ? s.slice(a, b).toUpperCase() : s.slice(a, b), x = q[0].left - o.left, y = q[0].top - o.top + (q[0].height - fa - fd) / 2 + fa;
      ctx.fillText(t, x, y); if (note) words.push([t, x, y, fs, q[0].width]);
    };
    for (const w of s.matchAll(/\S+/g)) {
      const a = w.index, b = a + w[0].length;
      if (spaced && /^[\x20-\x7e]+$/.test(w[0])) { for (let i = a; i < b; i++) put(i, i + 1, false); r.setStart(node, a); r.setEnd(node, b); const q = r.getBoundingClientRect(); words.push([up ? w[0].toUpperCase() : w[0], q.left - o.left, q.bottom - o.top - fd, fs, q.width]); }
      else put(a, b, true);
    }
  };
  const walk = async e => {
    if (e.nodeType === 3) return text(e, getComputedStyle(e.parentElement));
    if (e.nodeType !== 1) return;
    const cs = getComputedStyle(e), b = e.getBoundingClientRect(), x = b.left - o.left, y = b.top - o.top;
    if (cs.display === 'none') return;
    const link = n => { const r = n.getBoundingClientRect(); links.push([n.dataset.link, r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]); return r; };
    if (e.dataset.link) link(e);
    if (e.classList.contains('wm')) {
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-35 * Math.PI / 180); ctx.font = `800 ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = cs.color; ctx.textAlign = 'center'; ctx.fillText(e.textContent, 0, 0); ctx.restore(); return;
    }
    if (e.tagName.toLowerCase() === 'svg') {
      e.querySelectorAll('[data-link]').forEach(n => { const r = link(n); words.push([n.dataset.text, r.left - o.left + 20, r.bottom - o.top - 10, 10]); });   // tap to open, copy as text
      const img = await loadSVG(e, Math.round(b.width * k), Math.round(b.height * k)); ctx.drawImage(img, x, y, b.width, b.height);
      for (const i of e.querySelectorAll('image')) { const r = i.getBoundingClientRect(), pic = new Image(); pic.src = i.getAttribute('href'); await pic.decode(); ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(pic, r.left - o.left, r.top - o.top, r.width, r.height); ctx.restore(); }
      return;
    }
    if (e !== page && !clear(cs.backgroundColor)) { ctx.fillStyle = cs.backgroundColor; ctx.fillRect(x, y, b.width, b.height); }
    const half = cs.borderCollapse === 'collapse' && /^(TD|TH)$/.test(e.tagName) ? .5 : 0;
    for (const [side, f] of [['Top', t => [x, y - t * half, b.width, t]], ['Bottom', t => [x, y + b.height - t * (1 - half), b.width, t]], ['Left', t => [x - t * half, y, t, b.height]], ['Right', t => [x + b.width - t * (1 - half), y, t, b.height]]]) {
      const t = parseFloat(cs[`border${side}Width`]); if (!(t > 0) || cs[`border${side}Style`] === 'none' || clear(cs[`border${side}Color`])) continue;
      ctx.fillStyle = cs[`border${side}Color`]; ctx.fillRect(...f(t));
    }
    if (e.tagName === 'LI') {
      const l = e.parentElement, n = l.tagName === 'OL' ? `${(l.start || 1) + [...l.children].indexOf(e)}.` : '•';
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = cs.color; ctx.textAlign = 'right';
      ctx.fillText(n, x - 4, y + parseFloat(cs.fontSize) * .95 + (parseFloat(cs.lineHeight) - parseFloat(cs.fontSize) * 1.2 || 0) / 2); ctx.textAlign = 'left';
    }
    for (const c of e.childNodes) await walk(c);
  };
  await walk(page);
}

const ANSI = { '′': "'", '″': '"', '–': '\x96', '—': '\x97', '−': '-', '’': '\x92', '…': '\x85', '•': '\x95', '≈': '~' };
const pdfText = s => [...s].map(c => ANSI[c] ?? (c.charCodeAt(0) < 256 && c.length === 1 ? c : '?')).join('').replace(/[\\()]/g, '\\$&');
const latin = s => Uint8Array.from(s, c => c.charCodeAt(0));

export async function pagesToPDF(pages, title, progress = () => {}) {
  const host = offstage(), dpi = 300, k = dpi / 96, cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  const chunks = [], at = []; let size = 0;
  const out = d => { const b = typeof d === 'string' ? latin(d) : d; chunks.push(b); size += b.length; };
  const obj = (n, ...d) => { at[n] = size; out(`${n} 0 obj\n`); d.forEach(out); out('\nendobj\n'); };
  const hex = s => '<FEFF' + [...Array(s.length)].map((_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('') + '>';
  try {
    const ctx = cv.getContext('2d', { alpha: false }), pt = 72 / 96, first = 5;
    out('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    obj(1, '<</Type/Catalog/Pages 2 0 R>>');
    obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${first + i * 3} 0 R`).join(' ')}]>>`);
    obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    const d = new Date(), z = n => String(n).padStart(2, '0');
    obj(4, `<</Title ${hex(title)}/Creator(Land Survey)/CreationDate(D:${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}Z)>>`);
    for (let i = 0; i < pages.length; i++) {
      progress(i + 1, pages.length); await new Promise(r => setTimeout(r, 20));
      const p = pages[i].cloneNode(true), words = [], links = []; host.replaceChildren(p);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      await paint(p, ctx, k, words, links);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .94)); if (!blob) throw new Error('The phone ran out of memory while making the PDF.');
      const jpg = new Uint8Array(await blob.arrayBuffer()), n = first + i * 3, f = v => v.toFixed(2);
      const body = `q 595.28 0 0 841.89 0 0 cm /I Do Q\nBT 3 Tr\n${words.map(([t, x, y, s]) => `/F ${f(s * pt)} Tf 1 0 0 1 ${f(x * pt)} ${f(841.89 - y * pt)} Tm (${pdfText(t)}) Tj`).join('\n')}\nET`;
      obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${n + 1} 0 R>>/Font<</F 3 0 R>>>>/Contents ${n + 2} 0 R${links.length ? `/Annots[${links.map(([u, a, b, c, d]) => `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${f(a * pt)} ${f(841.89 - d * pt)} ${f(c * pt)} ${f(841.89 - b * pt)}]/A<</S/URI/URI(${pdfText(u)})>>>>`).join('')}]` : ''}>>`);
      obj(n + 1, `<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`, jpg, '\nendstream');
      obj(n + 2, `<</Length ${body.length}>>\nstream\n${body}\nendstream`);
    }
    const start = size, total = first + pages.length * 3;
    out(`xref\n0 ${total}\n0000000000 65535 f \n${Array.from({ length: total - 1 }, (_, i) => String(at[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${total}/Root 1 0 R/Info 4 0 R>>\nstartxref\n${start}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  } finally { host.remove(); cv.width = cv.height = 0; }
}
