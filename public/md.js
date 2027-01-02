// ---------- Markdown: сначала экранируем всё, потом размечаем ----------
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function inline(s) {
  const codes = [];
  s = esc(s.replace(/\u0000/g, '')).replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*\n]+(?:\*[^*\n]+)*)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*\n]*)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}
export function markdown(src) {
  const lines = src.replace(/\r/g, '').split('\n');
  const out = [];
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l || '');
  const cells = (l) => l.trim().slice(1, -1).split('|').map((c) => inline(c.trim()));
  const special = (l) => /^\s*(```|#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/.test(l) || isRow(l) || /^\s*([-*_])\1{2,}\s*$/.test(l);
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) {
      const lang = l.trim().slice(3).trim().split(/\s/)[0];
      const code = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.push(`<div class="code"><header><span>${esc(lang)}</span><button type="button" class="copy">${tr('Копировать')}</button></header><pre><code>${esc(code.join('\n'))}</code></pre></div>`);
    } else if ((m = l.match(/^\s*(#{1,6})\s+(.*)/))) {
      const t = m[1].length <= 2 ? 'h3' : 'h4';
      out.push(`<${t}>${inline(m[2])}</${t}>`); i++;
    } else if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { out.push('<hr>'); i++;
    } else if (isRow(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      const head = cells(l).map((c) => `<th>${c}</th>`).join('');
      let rows = '';
      for (i += 2; isRow(lines[i]); i++) rows += `<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`;
      out.push(`<div class="tablebox"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`);
    } else if (/^\s*>/.test(l)) {
      const q = [];
      for (; /^\s*>/.test(lines[i] || ''); i++) q.push(inline(lines[i].replace(/^\s*>\s?/, '')));
      out.push(`<blockquote>${q.join('<br>')}</blockquote>`);
    } else if ((m = l.match(/^\s*([-*+]|\d+[.)])\s+/))) {
      const ordered = /\d/.test(m[1]);
      const re = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      const items = [];
      while (i < lines.length) {
        if (re.test(lines[i])) items.push(inline(lines[i++].replace(re, '')));
        else if (items.length && lines[i].trim() && /^\s{2,}/.test(lines[i]) && !/^\s*```/.test(lines[i])) items[items.length - 1] += `<br>${inline(lines[i++].trim())}`;
        else if (!lines[i].trim() && re.test(lines[i + 1] || '')) i++;
        else break;
      }
      const t = ordered ? 'ol' : 'ul';
      out.push(`<${t}${ordered ? ` start="${parseInt(m[1], 10)}"` : ''}>${items.map((x) => `<li>${x}</li>`).join('')}</${t}>`);
    } else {
      const p = [inline(l)];
      for (i++; i < lines.length && lines[i].trim() && !special(lines[i]); i++) p.push(inline(lines[i]));
      out.push(`<p>${p.join('<br>')}</p>`);
    }
  }
  return out.join('');
}
