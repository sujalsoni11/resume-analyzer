// PDF drawing commands can paint headings, dates and bullets out of sequence.
function joinRow(items) {
  let result = '';
  let right = -Infinity;
  for (const item of items) {
    if (result && item.x - right > item.size * 0.16 && !/\s$/.test(result)) result += ' ';
    result += item.str;
    right = item.end;
  }
  return result.trim();
}

function orderedText(items) {
  const rows = [];
  for (const item of items.sort((a, b) => a.y - b.y)) {
    let row = rows.at(-1);
    if (!row || item.y - row.y > Math.min(item.size, row.size) * 0.3) {
      row = { y: item.y, size: item.size, items: [] };
      rows.push(row);
    }
    row.items.push(item);
  }
  for (const row of rows) row.items.sort((a, b) => a.x - b.x);
  if (!rows.length) return '';

  // Only split sustained columns with a clear gutter and substantial text
  // on both sides. Short right-aligned dates belong to the left-hand row.
  const left = items.reduce((x, i) => Math.min(x, i.x), Infinity);
  const width = items.reduce((x, i) => Math.max(x, i.end), left) - left;
  let split, best = 0;
  for (let step = 5; step <= 15; step++) {
    const x = left + width * step / 20;
    const counts = [0, 0];
    let overlap = 0;
    for (const row of rows) {
      if (row.items.some(i => i.x < x + 7 && i.end > x - 7)) continue;
      const parts = [row.items.filter(i => i.x < x), row.items.filter(i => i.x >= x)];
      if (parts.every(part => part.length)) overlap++;
      parts.forEach((part, side) => {
        if (part.length && part.at(-1).end - part[0].x > width * 0.17) counts[side]++;
      });
    }
    const score = Math.min(...counts);
    if (overlap >= 3 && score >= 4 && score > best) {
      split = x;
      best = score;
    }
  }
  if (split === undefined) return rows.map(row => joinRow(row.items)).join('\n');
  const output = [], right = [];
  for (const row of rows) {
    if (row.items.some(i => i.x < split && i.end > split)) {
      output.push(...right, joinRow(row.items));
      right.length = 0;
      continue;
    }
    const first = joinRow(row.items.filter(i => i.x < split));
    const second = joinRow(row.items.filter(i => i.x >= split));
    if (first) output.push(first);
    if (second) right.push(second);
  }
  return output.concat(right).join('\n');
}

async function readPage(page) {
  // pdf-parse 1.x bundles PDF.js with the positional viewport API.
  const viewport = page.getViewport(1);
  const { items } = await page.getTextContent({ normalizeWhitespace: true });
  const fragments = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    const size = item.height || Math.hypot(item.transform[2], item.transform[3]) || 10;
    fragments.push({ x, y, size, str: item.str, end: x + item.width });
  }
  return orderedText(fragments);
}

module.exports = { readPage };
