import { delay, http, HttpResponse } from 'msw';
import { sessionDemo } from './session-runtime';
import { authDemo } from './auth-runtime';
import { createOperatorDemo, disputeSchema, type OperatorResult } from './operator-model';
export const operatorDemo = createOperatorDemo();
export const OPERATOR_ENDPOINT = '/prototype-api/devmentor-journey/operator';
export const operatorActions = ['invite', 'open-batch', 'settings', 'resolve', 'raise'] as const;
export type OperatorAction = typeof operatorActions[number];
const invalid: OperatorResult = { ok: false, error: { code: 'validation_failed', message: 'This request could not be read. Try again.' } };
const status: Record<string, number> = { unauthorized: 401, forbidden: 403, validation_failed: 422, service_unavailable: 503, not_found: 404 };
const handle = (action: OperatorAction) => async ({ request }: { request: Request }) => {
  const initial = authDemo.getSession();
  let result: OperatorResult;
  try {
    const body: unknown = await request.json();
    await delay(180);
    const user = authDemo.getSession();
    if (!initial || user?.id !== initial.id) result = { ok: false, error: { code: 'unauthorized', message: 'Sign in again before saving these changes.' } };
    else {
      switch (action) {
        case 'raise': {
          const parsed = disputeSchema.safeParse(body);
          if (!parsed.success) { result = invalid; break; }
          const booking = sessionDemo.getBookingFor(user, parsed.data.key);
          const state = sessionDemo.read(parsed.data.key, user);
          result = operatorDemo.raise(user, body, booking && state ? { booking, phase: state.phase, messages: state.messages } : null);
          break;
        }
        case 'invite': result = operatorDemo.invite(user, body); break;
        case 'open-batch': result = operatorDemo.openBatch(user); break;
        case 'settings': result = operatorDemo.saveSettings(user, body); break;
        case 'resolve': result = operatorDemo.resolve(user, body); break;
      }
    }
  } catch { result = invalid; }
  document.dispatchEvent(new CustomEvent('devmentor:operator-result', { detail: { action, result } }));
  return HttpResponse.json(result, { status: result.ok ? 200 : (status[result.error.code] ?? 409) });
};
export const operatorHandlers = operatorActions.map(action => http.post(`${OPERATOR_ENDPOINT}/${action}`, handle(action)));
