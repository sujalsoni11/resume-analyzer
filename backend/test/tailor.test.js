const test = require('node:test');
const assert = require('node:assert/strict');
const { sourceLines, buildPrompt, validate } = require('../src/services/tailorService');
const lines = sourceLines(' Alex\r\n\n  Built 12 reports using SQL for the sales team.\n');
const posting = 'SQL and Docker';
function check(replacement, line = 1) {
  const edit = { line, replacement, reason: 'Highlight reporting' };
  return validate(JSON.stringify({ keywords: ['SQL', 'Docker', 'invented', 'SQL'], suggestions: [edit, edit] }), lines, posting);
}

test('stable line IDs and delimited job data', () => {
  assert.equal(lines.length, 2);
  assert.ok(buildPrompt(lines, 'Engineer', posting).includes('"line":1'));
});
test('valid suggestions and posting phrases are deduplicated', () => {
  const result = check('Created 12 SQL reports for the sales team.');
  assert.deepEqual(result.keywords, ['sql', 'docker']);
  assert.equal(result.suggestions.length, 1);
});
test('rejects invalid references, injected lines, altered numbers, links and new JD skills', () => {
  assert.equal(check(lines[1], -1).suggestions.length, 0);
  for (const value of ['Created 22 SQL reports', 'Used Docker for 12 reports', 'SQL 12\nNext', '12 https://example.com']) {
    assert.equal(check(value).suggestions.length, 0);
  }
});
test('rejects invalid response shape', () => {
  for (const value of ['oops', '{}', 'null']) assert.throws(() => validate(value, lines, posting));
});
