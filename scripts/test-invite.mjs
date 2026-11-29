import assert from 'node:assert/strict';
import * as config from '../src/core/config.js';

assert.equal(config.INVITE_CODE, '2026456', 'invite code must be 2026456');
assert.equal('GIFT_CODE' in config, false, 'old gift-code export must be removed');
assert.equal('UNBOUNDED' in config, false, 'no unbounded config remains');

console.log('DAYLINE invitation-code smoke test passed.');
