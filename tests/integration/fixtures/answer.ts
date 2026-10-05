import { MikroORM, User, entities } from '@devmentor/db';
import { signInCookieHeader } from '../agent-browser';

/**
 * A second mentor, who holds the `mentor` role but is not a party to the fixture sessions.
 *
 * "The mentor of a *different* session" is the case the party check exists for: a role check
 * would let them in, a party check does not. The mock sign-in creates the user the first time a
 * login is used, so the row exists only after one sign-in; the role is then granted directly
 * (the product's own grant path is an invitation) and a fresh cookie is issued, because the
 * first one was minted before the role existed.
 */
export const OTHER_MENTOR_LOGIN = 'mock-other-mentor';
const OTHER_MENTOR_EMAIL = `${OTHER_MENTOR_LOGIN}@devmentor.test`;

export async function seedOtherMentor(baseUrl: string, databaseUrl: string): Promise<string> {
  await signInCookieHeader(baseUrl, OTHER_MENTOR_LOGIN);
  const orm = await MikroORM.init({ clientUrl: databaseUrl, entities });
  await orm.connect();
  try {
    const em = orm.em.fork();
    const user = await em.findOneOrFail(User, { email: OTHER_MENTOR_EMAIL });
    user.roles = ['mentee', 'mentor'];
    user.sessionVersion += 1;
    await em.flush();
  } finally {
    await orm.close(true);
  }
  return signInCookieHeader(baseUrl, OTHER_MENTOR_LOGIN);
}

export async function resetOtherMentor(databaseUrl: string): Promise<void> {
  const orm = await MikroORM.init({ clientUrl: databaseUrl, entities });
  await orm.connect();
  try {
    await orm.em.fork().nativeDelete(User, { email: OTHER_MENTOR_EMAIL });
  } finally {
    await orm.close(true);
  }
}
