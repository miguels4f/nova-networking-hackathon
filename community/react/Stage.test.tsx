// The demo branch shows one thing: what happens after the call, for one person changing career.
// These tests pin that promise at the two places it is made: the guide and the page's entry.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Stage } from './Stage'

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
  cleanup()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-founders')
  history.replaceState(null, '', '/')
})

test('the guide shows one person after their call, next to a single phone', () => {
  render(<Stage />)
  const frames = document.querySelectorAll('iframe')
  expect(frames).toHaveLength(1)
  expect(frames[0].title).toBe('Paquita')
  expect(frames[0].src).toContain('?phone')
  expect([...document.querySelectorAll('.sg-steps button')].map((b) => b.textContent))
    .toEqual(['1Call follow-up', '2Joining', '3People', '4Q/A', '5Messages', '6Routes'])
  const guide = document.querySelector('.sg-guide')!.textContent!
  expect(guide).toContain('Paquita Ruiz')
  expect(guide).toContain('Just talked to María León')
  // Nothing before the call, no other scenario and nobody else to switch to.
  expect(guide).not.toMatch(/Before the call|Comillas|Álex|Lucía/)
  expect(screen.queryByRole('button', { name: /María|Mentor|Founders|Clinical/ })).toBeNull()
})

test('the guide walks through the steps and a restart gives a new phone', async () => {
  const user = userEvent.setup()
  render(<Stage />)
  const phone = document.querySelector('iframe')
  expect(screen.getByText('Write the note')).toBeTruthy()
  await user.click(screen.getByLabelText('Next part'))
  expect(screen.getByText('Join')).toBeTruthy()
  await user.keyboard('{ArrowRight}')
  expect(screen.getByText('Open People')).toBeTruthy()
  await user.click(screen.getByText('Restart'))
  await user.click(screen.getByText('Sure?'))
  expect(document.querySelector('iframe')).not.toBe(phone)
  expect(screen.getByText('Write the note')).toBeTruthy()
})

// Loads the page's entry (main.tsx) the way a browser would at this address.
async function visit(search: string) {
  vi.resetModules()
  history.replaceState(null, '', '/' + search)
  document.body.innerHTML = '<div id="root"></div>'
  await act(async () => { await import('./main') })
}
const person = () => document.querySelector('.sg-person')?.textContent

test('no address opens another profile, the other side or the two-phone stage', async () => {
  for (const search of ['', '?student', '?role=mentor', '?scenario=university&paired', '?demo&founders']) {
    await visit(search)
    expect(document.querySelectorAll('iframe')).toHaveLength(1)
    expect(person()).toContain('Paquita Ruiz')
  }
})

test('?phone opens that person’s phone alone, at the end of the call', async () => {
  await visit('?phone')
  expect(document.querySelector('iframe')).toBeNull()
  expect(document.querySelector('.sg-guide')).toBeNull()
  const app = document.querySelector('#app')!
  expect(app.textContent).toContain('After your call')
  expect(app.textContent).toContain('Your call just now')
  expect(app.querySelector('[data-act="switcher"]')).toBeNull()
})

test('the person wants to found a company, or is the nurse with ?clinical', async () => {
  document.documentElement.setAttribute('data-founders', '')
  await visit('')
  expect(person()).toContain('Operations manager → Startup founder')
  await visit('?clinical')
  expect(person()).toContain('ICU nurse · 10 years → Clinical Research Associate')
  expect(document.querySelector('iframe')!.src).toContain('?phone&clinical')
})
