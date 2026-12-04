import { NotFoundError, type OwnedRouteParams } from '@devmentor/core';

/** The `[id]` segment of an operator dispute route, or a 404 when Next passed none. */
export function disputeIdFrom(params: OwnedRouteParams): string {
  const value = params?.id;
  const id = Array.isArray(value) ? value[0] : value;
  if (id === undefined) throw new NotFoundError('This dispute does not exist.');
  return id;
}
