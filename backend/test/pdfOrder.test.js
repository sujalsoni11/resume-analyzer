const { readPage } = require('../src/services/pdfOrder');
const test = require('node:test');
const assert = require('node:assert/strict');

function extract(rows) {
  return readPage({
    getViewport: () => ({ convertToViewportPoint: (x, y) => [x, 842 - y] }),
    getTextContent: async () => ({
      items: rows.map(([str, x, y, width]) => ({ str, transform: [10, 0, 0, 10, x, y], width }))
    })
  });
}

test('visual order overrides paint order, including inline dates and split words', async () => {
  const text = await extract([
    ['Projects', 40, 500, 60], ['2026', 490, 711, 30], ['ence', 70, 710, 25],
    ['Applicant', 40, 780, 80], ['Experi', 40, 710, 30]
  ]);
  assert.equal(text, 'Applicant\nExperience 2026\nProjects');
});

test('keeps sustained columns together below a shared heading', async () => {
  const rows = [['Shared heading', 40, 780, 500]];
  for (let i = 1; i <= 4; i++) {
    rows.push(['R' + i, 300, 700 - i * 14, 220], ['L' + i, 40, 700 - i * 14, 165]);
  }
  assert.equal(await extract(rows), 'Shared heading\nL1\nL2\nL3\nL4\nR1\nR2\nR3\nR4');
});

test('empty page does not add content', async () => assert.equal(await extract([]), ''));
