// Each scenario uses the verified build in a fresh, synthetic Antigravity profile.
import assert from 'node:assert/strict';
const test=process.env.IME_SCENARIO;
assert.ok(['embed','responder','toggles','chinese','refresh','reentry','tone','cancel','retry','signal','held','burst','arrival','features','reopen','order','launch','client','match','keys','mouse','panels','words','engine','edges','outline','targets','transitions','tab','variants','insert'].includes(test));
await import('./scenario-'+test+'.mjs');
