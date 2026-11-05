// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as api from '../../backend/api/apiCall';
import { SessionDocumentEditor } from './SessionDocumentEditor';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const text = 'Use a discriminated union and test both result branches.';
it.each(['answer', 'note'] as const)('offers private draft and explicit send for %s', async kind => {
  const onSaved = vi.fn(); const onCancel = vi.fn(); const request = vi.spyOn(api, 'apiCall').mockResolvedValue({ ok: true, data: { saved: true } });
  render(<SessionDocumentEditor kind={kind} initialBody={text} endpoint="/session/document" onSaved={onSaved} onCancel={onCancel}/>);
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(text);
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('draft');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); expect(onCancel).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'send' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ saved: true }));
  expect(request).toHaveBeenCalledWith('/session/document', { method: 'POST', body: { body: text, intent: 'send' } });
});
it('keeps the draft and intent after failed submission and retries', async () => {
  vi.spyOn(api, 'apiCall').mockResolvedValueOnce({ ok: false, error: { code: 'unavailable', message: 'Try saving again.' } }).mockResolvedValueOnce({ ok: true, data: {} });
  const onSaved = vi.fn(); render(<SessionDocumentEditor kind="answer" initialBody="" endpoint="/save" onSaved={onSaved} onCancel={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Write the answer or note before saving.');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Try saving again.');
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(text);
  expect(onSaved).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
});
it('accepts a one-character document and rejects over 20,000 characters without a request', async () => {
  const request = vi.spyOn(api, 'apiCall').mockResolvedValue({ ok: true, data: {} });
  const onSaved = vi.fn(); render(<SessionDocumentEditor kind="note" initialBody="A" endpoint="/save" onSaved={onSaved} onCancel={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'N'.repeat(20000) } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'N'.repeat(20001) } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Keep this text within 20,000 characters.'); expect(request).toHaveBeenCalledTimes(2);
});
