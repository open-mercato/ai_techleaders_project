import { delay, http, HttpResponse } from 'msw';
import { mentorDemo } from './mentor-runtime';
import { authDemo } from './auth-runtime';
import { createSessionDemo, sessionActions, type SessionResult } from './session-model';
export const sessionDemo = createSessionDemo();
export const SESSION_ENDPOINT = '/prototype-api/devmentor-journey/sessions';
const statuses: Record<string, number> = { unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409, validation_failed: 422, service_unavailable: 503 };
export const sessionHandlers = sessionActions.map(action => http.post(`${SESSION_ENDPOINT}/:key/${action}`, async ({ params, request }) => {
  const user = authDemo.getSession();
  let result: SessionResult;
  try {
    const data: unknown = await request.json();
    await delay(120);
    result = !user || user.id !== authDemo.getSession()?.id
      ? { ok: false, error: { code: 'unauthorized', message: 'Sign in again before saving these changes.' } }
      : sessionDemo.act(String(params.key), authDemo.getSession(), action, data);
  } catch {
    result = { ok: false, error: { code: 'validation_failed', message: 'This request could not be read. Please try again.' } };
  }
  if (result.ok && action === 'cancel') {
    const booking = sessionDemo.getBookingFor(user, String(params.key))!;
    mentorDemo.releaseSlot(booking.mentorId, booking.slot.id);
    document.dispatchEvent(new CustomEvent('devmentor:mentor-result'));
  }
  return HttpResponse.json(result, { status: result.ok ? 200 : (statuses[result.error.code] ?? 500) });
}));
