// The demo branch shows one thing: the phone of one person changing career, from the end of
// their call. These tests load the page's entry (main.tsx) the way a browser would.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// jsdom has no modal dialogs yet.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}

beforeEach(() => {
  // No Routes server answers in these tests.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })))
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-founders')
  document.body.innerHTML = ''
  history.replaceState(null, '', '/')
})

async function visit(search: string) {
  vi.resetModules()
  history.replaceState(null, '', '/' + search)
  document.body.innerHTML = '<div id="root"></div>'
  await act(async () => { await import('./main') })
  return document.querySelector('#root')!
}

test('every address opens the same phone, on the private note right after the call', async () => {
  for (const search of ['', '?phone', '?student', '?role=mentor', '?scenario=university&paired', '?demo&founders&solo']) {
    const page = await visit(search)
    // The phone is the whole page: no guide beside it, no frames and no second phone.
    expect(page.children).toHaveLength(1)
    expect(page.firstElementChild!.id).toBe('app')
    expect(document.querySelector('iframe, aside, .demo, .toolbar')).toBeNull()
    const sheet = page.querySelector('dialog[open]')!
    expect(sheet.textContent).toContain('After your call')
    expect(sheet.textContent).toContain('María LeónYour call just now')
    expect(sheet.textContent).toContain('Only you see your notes and rating')
    // Nobody else to switch to.
    expect(page.querySelector('[data-act="switcher"]')).toBeNull()
  }
})

test('from the note the person goes on to the invitation and into the community', async () => {
  const user = userEvent.setup()
  const page = await visit('')
  await user.click(screen.getByText('Continue'))
  expect(page.textContent).toContain('Call with María ended')
  await user.click(screen.getByText('Join the Community'))
  expect([...page.querySelectorAll('nav button')].map((b) => b.textContent)).toEqual(['Community', 'Routes', 'Messages1'])
  expect(page.querySelector('[data-act="switcher"]')).toBeNull()
})

test('?preview starts inside the community, and ?clinical swaps in the nurse', async () => {
  document.documentElement.setAttribute('data-founders', '')
  let page = await visit('?preview')
  expect(page.querySelector('dialog[open]')).toBeNull()
  expect(page.querySelector('h1')!.textContent).toBe('Founders')
  expect(page.textContent).toContain('Paquita · Aspiring founder')
  page = await visit('?preview&clinical')
  expect(page.querySelector('h1')!.textContent).toBe('Clinical Research')
  page = await visit('?preview&qa')
  expect(page.querySelector('.qaTop')!.textContent).toContain('Q/A')
})
