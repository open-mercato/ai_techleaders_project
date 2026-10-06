'use client';
import { z } from 'zod';
import { CrudForm } from '../../backend/forms/CrudForm';

export interface SessionDocumentEditorProps {
  kind: 'answer' | 'note';
  initialBody: string;
  endpoint: string;
  onSaved: (data: unknown) => void;
  onCancel: () => void;
}
const schema = z.object({ body: z.string().trim().min(1, 'Write the answer or note before saving.').max(20000, 'Keep this text within 20,000 characters.'), intent: z.enum(['draft', 'send']) });
/** The host supplies authorization, saved drafts and publication; this form retains failed submissions. */
export function SessionDocumentEditor({ kind, initialBody, endpoint, onSaved, onCancel }: SessionDocumentEditorProps) {
  return <CrudForm schema={schema} endpoint={endpoint} initialValues={{ body: initialBody, intent: 'draft' }}
    fields={[
      { name: 'body', label: kind === 'answer' ? 'Written answer' : 'Private note', type: 'textarea', required: true, description: kind === 'answer' ? 'Explain the solution, include a code example if useful, and list the next steps.' : 'Record the decisions you made together. The mentee approves each version before it becomes the agreed note.' },
      { name: 'intent', label: 'Save as', type: 'select', required: true, options: [{ value: 'draft', label: 'Draft — visible only to you' }, { value: 'send', label: kind === 'answer' ? 'Post answer to the session' : 'Send to the mentee for approval' }] },
    ]} submitLabel="Save changes" onSuccess={onSaved} onCancel={onCancel}/>;
}
