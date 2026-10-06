import { expect,it } from 'vitest';
import { sessionActivity,sessionAmounts } from './activity-model';
import { INITIAL_SESSION } from './session-view-model';
import { createSessionDemo } from './session-model';
import { DEMO_ACCOUNTS } from './auth-model';
const jordan=DEMO_ACCOUNTS[0],alex=DEMO_ACCOUNTS[1];
it('scopes notifications to both participants and routes outcomes to the right task',()=>{
 const state=createSessionDemo().ensure(INITIAL_SESSION);
 expect(sessionActivity(INITIAL_SESSION,null,state)).toEqual([]);
 expect(sessionActivity(INITIAL_SESSION,DEMO_ACCOUNTS[2],state)).toEqual([]);
 expect(sessionActivity(INITIAL_SESSION,jordan,state)[0].description).toContain('Alex');
 expect(sessionActivity(INITIAL_SESSION,alex,state)[0].description).toContain('Jordan');
 const ended={...state,phase:'ended' as const,answer:'Answer'};
 expect(sessionActivity(INITIAL_SESSION,jordan,ended).map(i=>i.href)).toEqual(['#s8','#s8','#s6']);
 expect(sessionActivity(INITIAL_SESSION,alex,ended)[1].href).toBe('#s33');
 for(const status of ['approved','declined','awaiting-approval'] as const){
  const items=sessionActivity(INITIAL_SESSION,jordan,{...ended,notes:[{version:2,body:'Note',comment:'Fix',state:status}]});
  expect(items[0].id).toContain(status);
  expect(items[0].href).toBe(status==='declined'?'#s10':'#s9');
 }
 for(const refund of [0,180]){
  const items=sessionActivity(INITIAL_SESSION,jordan,{...state,phase:'cancelled',refund});
  expect(items).toHaveLength(2);
  expect(items[1].description).toContain(refund?'full refund':'not refunded');
 }
});
it('keeps the booked fee snapshot and rounds to currency precision',()=>{
 expect(sessionAmounts(INITIAL_SESSION)).toEqual({gross:180,fee:36,net:144,rate:20});
 expect(sessionAmounts({...INITIAL_SESSION,price:199,platformFeePercent:17.5})).toEqual({gross:199,fee:34.83,net:164.17,rate:17.5});
 expect(sessionAmounts({...INITIAL_SESSION,platformFeePercent:0}).net).toBe(180);
});
