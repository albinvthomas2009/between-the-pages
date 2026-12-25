import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageFor, routes } from '../src/routes.ts'

test('Pages navigation restores each tab on refresh, with safe fallback', () => {
  for (const [name, hash] of Object.entries(routes)) {
    const direct = new URL(hash, 'https://example.github.io/between-the-pages/')
    assert.equal(direct.pathname, '/between-the-pages/')
    assert.equal(pageFor(direct.hash), name)
  }
  for (const hash of ['', '#/unknown', '#/https://example.com', '#/../secret'])
    assert.equal(pageFor(hash), 'Home')
})
