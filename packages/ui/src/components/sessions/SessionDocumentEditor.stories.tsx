import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent, within } from 'storybook/test';
import { delay, http, HttpResponse } from 'msw';
import { SessionDocumentEditor } from './SessionDocumentEditor';
const meta = {
  title: 'Product/Session document editor', component: SessionDocumentEditor, tags: ['autodocs'],
  args: { kind: 'answer', initialBody: 'Use an explicit ok discriminator. Keep the old response behind an adapter while existing consumers migrate.', endpoint: '/storybook-api/session-document/success', onSaved: fn(), onCancel: fn() },
  decorators: [Story => <div className="dm-product-panel" style={{ maxWidth: 800 }}><Story/></div>],
  parameters: { msw: { handlers: [
    http.post('/storybook-api/session-document/pending', async () => { await delay('infinite'); return HttpResponse.json({ ok: true, data: {} }); }),
    http.post('/storybook-api/session-document/failure', () => HttpResponse.json({ ok: false, error: { code: 'unavailable', message: 'Your draft could not be saved. Try again; your text is still here.' } }, { status: 503 })),
    http.post('/storybook-api/session-document/success', async ({ request }) => HttpResponse.json({ ok: true, data: await request.json() })),
  ] }, docs: { description: { component: 'Mentor authoring for E04 #27–29. Drafts stay with the mentor; posting an answer or sending a note requires an explicit selection. Bodies accept 1–20,000 characters. The host allows answer authoring from the session start and replacement until the private note is approved. Notes require a posted answer and sent versions stay read-only until the mentee decides. Failed requests retain text and intent.' } } },
} satisfies Meta<typeof SessionDocumentEditor>;
export default meta;
type Story = StoryObj<typeof meta>;
export const WrittenAnswer: Story = {};
export const FirstNote: Story = { args: { kind: 'note', initialBody: '' } };
export const RevisedNote: Story = { args: { kind: 'note' } };
export const Empty: Story = { args: { initialBody: '' } };
const submit: NonNullable<Story['play']> = async ({ canvasElement }) => { await userEvent.click(within(canvasElement).getByRole('button', { name: 'Save changes' })); };
export const Pending: Story = { args: { endpoint: '/storybook-api/session-document/pending' }, play: submit };
export const SaveFailure: Story = { args: { endpoint: '/storybook-api/session-document/failure' }, play: submit };
