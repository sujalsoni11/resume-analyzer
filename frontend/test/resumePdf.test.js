import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { renderResume } from '../src/pages/resumePdf.js'

test('creates a single-page PDF for a short draft and paginates long drafts', async () => {
  const draft = 'Applicant\nExperience\n• Built reports for 12 teams.\n'
  const small = await PDFDocument.load(await renderResume(draft))
  assert.equal(small.getPageCount(), 1)
  const large = await PDFDocument.load(await renderResume(draft + 'Edited bullet\n'.repeat(120)))
  assert.ok(large.getPageCount() > 1)
})
