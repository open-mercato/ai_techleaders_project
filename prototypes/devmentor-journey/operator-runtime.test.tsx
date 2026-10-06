import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { apiCall } from '@devmentor/ui/backend';
import { authDemo } from './auth-runtime';
import { INITIAL_SESSION, sessionKey } from './session-view-model';
import { sessionDemo } from './session-runtime';
import { DEFAULT_SETTINGS } from './operator-model';
import { OPERATOR_ENDPOINT, operatorActions, operatorDemo, operatorHandlers, type OperatorAction } from './operator-runtime';
const server=setupServer(...operatorHandlers);
const bodies={raise:{key:sessionKey(INITIAL_SESSION),reason:'The written answer is incomplete.'},invite:{email:'new@example.test',stack:'React'},'open-batch':{},settings:DEFAULT_SETTINGS,resolve:{id:'DM-1042',outcome:'no_refund',note:'Both participants agreed on the written follow-up.'}};
const request=(action:OperatorAction,body:unknown=bodies[action])=>apiCall(`${location.origin}${OPERATOR_ENDPOINT}/${action}`,{body});
beforeAll(()=>server.listen({onUnhandledRequest:'error'}));beforeEach(()=>{authDemo.reset();operatorDemo.reset();sessionDemo.reset();});afterEach(()=>{server.resetHandlers();vi.restoreAllMocks();});afterAll(()=>server.close());
it('routes each mutation and emits refresh events',async()=>{
 authDemo.github('sam','success'); const listener=vi.fn();document.addEventListener('devmentor:operator-result',listener);
 expect(await request('invite')).toMatchObject({ok:true});expect(await request('settings')).toMatchObject({ok:true});expect(await request('resolve')).toMatchObject({ok:true});
 expect(await request('open-batch')).toMatchObject({ok:false,error:{code:'batch_open'}});operatorDemo.setBatchPreview('full');expect(await request('open-batch')).toMatchObject({ok:true});
 expect(listener).toHaveBeenCalledTimes(5);document.removeEventListener('devmentor:operator-result',listener);
});
it.each(operatorActions)('denies unauthorized %s and role changes at mutation time',async action=>{
 expect(await request(action)).toMatchObject({ok:false,error:{code:'unauthorized'}});
 authDemo.github('jordan','success');expect(await request(action)).toMatchObject({ok:false,error:{code:'forbidden'}});
 authDemo.github('sam','success');const original=Request.prototype.json;
 vi.spyOn(Request.prototype,'json').mockImplementationOnce(async function(this:Request){const body=await original.call(this);authDemo.logout();return body;});
 expect(await request(action)).toMatchObject({ok:false,error:{code:'unauthorized'}});
});
it('returns malformed JSON, validation and service failures as recoverable errors',async()=>{
 authDemo.github('sam','success');vi.spyOn(Request.prototype,'json').mockRejectedValueOnce(new Error('bad json'));
 expect(await request('invite')).toMatchObject({ok:false,error:{code:'validation_failed'}});
 expect(await request('invite',null)).toMatchObject({ok:false,error:{code:'validation_failed'}});
 operatorDemo.setFailure(true);expect(await request('settings')).toMatchObject({ok:false,error:{code:'service_unavailable'}});
 expect(await request('resolve',{...bodies.resolve,id:'missing'})).toMatchObject({ok:false,error:{code:'not_found'}});
});

it('takes concern evidence from the session store and refuses missing context and invalid requests',async()=>{
 authDemo.github('jordan','success');
 expect(await request('raise')).toMatchObject({ok:false,error:{code:'forbidden'}});
 expect(await request('raise',{})).toMatchObject({ok:false,error:{code:'validation_failed'}});
 sessionDemo.ensure(INITIAL_SESSION);sessionDemo.preview(INITIAL_SESSION,'ended',0);
 expect(await request('raise')).toMatchObject({ok:false,error:{code:'duplicate'}});
 const booking={...INITIAL_SESSION,slot:{id:'new-session',start:'2026-09-09T12:00:00Z'}};
 sessionDemo.ensure(booking);sessionDemo.preview(booking,'ended',0);
 expect(await request('raise',{key:sessionKey(booking),reason:'The example does not compile.'})).toMatchObject({ok:true});
});

it('rechecks the operator role even when the account id stays the same',async()=>{
 authDemo.github('sam','success');const original=authDemo.getSession.bind(authDemo);let reads=0;
 vi.spyOn(authDemo,'getSession').mockImplementation(()=>{const user=original();reads++;return reads>1 && user ? {...user,roles:['mentor']} : user;});
 expect(await request('settings')).toMatchObject({ok:false,error:{code:'forbidden'}});
 expect(operatorDemo.getSettings()).toEqual(DEFAULT_SETTINGS);
});
