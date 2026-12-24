// Fencing quote: names, dates and terms kept with the fence, and the A4 sheet to send to a customer.
import { KINDS, rupees } from './fence.js';
import { fmtNum, FT } from './geo.js';

const TEXT = { no: 30, date: 10, by: 80, byPhone: 30, byPlace: 160, gst: 20, to: 80, toPhone: 30, toPlace: 160, note: 600 };
const NUMS = { valid: 365, days: 999, adv: 100 };
export function cleanQuote(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
  const o = {};
  for (const [k, n] of Object.entries(TEXT)) if (typeof q[k] === 'string' && q[k].trim()) o[k] = q[k].slice(0, n);
  for (const [k, n] of Object.entries(NUMS)) if (Number.isFinite(q[k]) && q[k] >= 0) o[k] = Math.min(n, Math.round(q[k]));
  for (const k of ['total', 'list', 'sides', 'places']) if (typeof q[k] === 'boolean') o[k] = q[k];
  if (o.date && !(/^\d{4}-\d\d-\d\d$/.test(o.date) && !isNaN(Date.parse(o.date)))) delete o.date;
  return Object.keys(o).length ? o : null;
}
export const todayIST = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const day = (d, add = 0) => new Date(Date.parse(d) + add * 864e5).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
// Starting values: the contractor's own details come from the quote made last, on any survey
export function newQuote(s, all = [], t = Date.now()) {
  const last = all.filter(x => x.id !== s.id && x.fence?.quote).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]?.fence.quote || {}, date = todayIST(t), o = {};
  for (const k of ['by', 'byPhone', 'byPlace', 'gst', 'note', 'adv', 'valid']) if (last[k] != null) o[k] = last[k];
  return { valid: 15, total: false, list: true, ...o, date, no: `Q-${date.replace(/-/g, '')}-${String(s.id).slice(-3).toUpperCase()}` };
}
// 1,23,456 in words, the Indian way
export function inWords(v) {
  const A = ' One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(' '), T = '  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety'.split(' ');
  const two = n => n < 20 ? A[n] : T[Math.floor(n / 10)] + (n % 10 ? ' ' + A[n % 10] : ''), say = n => {
    const out = [], cr = Math.floor(n / 1e7); if (cr) out.push(say(cr) + ' Crore');
    for (const [d, m, w] of [[1e5, 100, 'Lakh'], [1e3, 100, 'Thousand'], [100, 10, 'Hundred']]) { const q = Math.floor(n / d) % m; if (q) out.push(`${two(q)} ${w}`); }
    if (n % 100) out.push(two(n % 100)); return out.join(' '); };
  const n = Math.round(v); return n > 0 ? `Rupees ${say(n)} Only` : 'Rupees Zero Only';
}
// parts: [{ f, r, list, c }] for each kind of fence; pics(x) gives its drawings
export function quoteHTML(s, q, parts, { esc, len, pics, detail = () => '', places = () => '' }) {
  const lines = t => esc(t).replace(/\n/g, '<br>'), many = parts.length > 1, sum = parts.reduce((a, x) => a + x.c.total, 0), run = parts.reduce((a, x) => a + x.r.run, 0), date = q.date || todayIST();
  const who = (title, a) => `<td><small>${title}</small>${a.filter(Boolean).map((t, i) => i ? `<div>${t}</div>` : `<b>${t}</b>`).join('')}</td>`;
  const work = x => { const g = x.r.sides.flatMap(d => d.gates.map(y => `${len(y.width)} on side ${d.name}`)); return `<tr><td class="b">${esc(KINDS[x.f.type])}</td><td class="r b">${fmtNum(x.r.run / FT, 0)} ft</td><td class="r">${len(x.r.height)}</td><td class="r">${x.r.posts + x.r.stays || '—'}</td><td>${x.r.sides.map(d => esc(d.name)).join(', ')}</td><td>${g.length ? esc(g.join('; ')) : 'None'}</td></tr>`; };
  const priced = q.total ? parts.map(x => [`${KINDS[x.f.type]}, ${fmtNum(x.r.run / FT, 0)} ft`, x.f.tax > 0 ? `Supplied and fixed, with ${+x.f.tax.toFixed(1)}% GST` : 'Supplied and fixed', x.c.total]) : null;
  const rows = priced || parts.flatMap(x => x.c.rows.map(([a, b, v]) => [many ? `${KINDS[x.f.type]}: ${a}` : a, b, v]));
  const missing = [...new Set(parts.flatMap(x => x.c.missing))], tax = parts.some(x => x.f.tax > 0);
  const terms = [q.valid > 0 && `This price is valid until ${day(date, q.valid)}.`, q.adv > 0 && `Advance before the work starts: ${q.adv}%, ${rupees(sum * q.adv / 100)}. Balance: ${rupees(sum - Math.round(sum * q.adv / 100))}.`, q.days > 0 && `The work takes about ${q.days} day${q.days === 1 ? '' : 's'} after it starts.`, !tax && 'GST is not included.', 'Lengths come from the survey of the land. The final amount may change if the length measured on site is different.'].filter(Boolean);
  return `<div class="page sched"><div class="sch-head"><div><b>FENCING QUOTE</b><span>${esc(s.project.name || 'Plot')}${s.project.location ? `, ${esc(s.project.location)}` : ''}</span></div><div style="text-align:right"><span>${q.no ? `No. ${esc(q.no)}<br>` : ''}Date ${day(date)}</span></div></div>
    <table class="tbl big quote-who" style="margin-top:12px"><tbody><tr>${who('Quote from', [esc(q.by || '—'), q.byPlace && lines(q.byPlace), q.byPhone && `Phone ${esc(q.byPhone)}`, q.gst && `GSTIN ${esc(q.gst)}`])}${who('Quote for', [esc(q.to || '—'), q.toPlace && lines(q.toPlace), q.toPhone && `Phone ${esc(q.toPhone)}`])}</tr></tbody></table>
    <h3>The work</h3><table class="tbl big"><thead><tr><th>Fence</th><th>Length</th><th>Height</th><th>Pillars</th><th>Sides</th><th>Gates</th></tr></thead><tbody>${parts.map(work).join('')}</tbody></table>
    <h3>Price</h3><table class="tbl big"><thead><tr><th>Item</th><th>${q.total ? 'Details' : 'Quantity and price'}</th><th>Amount</th></tr></thead><tbody>${rows.map(([a, b, v]) => `<tr><td class="b">${esc(a)}</td><td>${esc(b)}</td><td class="r b">${rupees(v)}</td></tr>`).join('')}<tr class="tf"><td class="b" colspan="2">Total for ${fmtNum(run / FT, 0)} ft of fence<small>${inWords(sum)}</small></td><td class="r b">${rupees(sum)}</td></tr></tbody></table>
    ${missing.length ? `<p class="note" style="font-size:11px"><b>Not included in this price:</b> ${esc(missing.join(', '))}.</p>` : ''}
    <div class="keep"><h3>Terms</h3><ol class="notes" style="font-size:11px">${terms.map(t => `<li>${esc(t)}</li>`).join('')}</ol>${q.note ? `<h3>Notes</h3><p class="note" style="font-size:11px">${lines(q.note)}</p>` : ''}</div>
    ${parts.map(x => { const h = detail(x); return h && `<h3>${many ? `${esc(KINDS[x.f.type])}: s` : 'S'}tatement of each side</h3>${h}`; }).join('')}
    ${q.list === false ? '' : parts.map(x => `<h3>Materials${many ? `, ${esc(KINDS[x.f.type]).toLowerCase()}` : ''}</h3><table class="tbl"><thead><tr><th>Item</th><th>Quantity</th><th>Details</th></tr></thead><tbody>${x.list.map(b => `<tr><td class="b">${esc(b.name)}</td><td class="r b">${esc(b.show)}</td><td>${esc(b.why)}</td></tr>`).join('')}</tbody></table>`).join('')}
    ${parts.map(x => `<div class="fence-pics keep"><h3>${many ? `${esc(KINDS[x.f.type])}: one` : 'One'} bay, and pillars around the boundary</h3>${pics(x).map(p => `<div class="pic">${p}</div>`).join('')}</div>`).join('')}${parts.map(x => { const h = places(x); return h && `${many ? `<h3>${esc(KINDS[x.f.type])}</h3>` : ''}${h}`; }).join('')}</div>`;
}
