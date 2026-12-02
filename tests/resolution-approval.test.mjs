import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getResolutionApprovalView } from '../src/lib/resolution-approval.ts';

const policy = (types) => ({ campaignVersionId: 'pinned', status: 'ready', allowedApprovalTypes: types, blockingReason: null, reviewReason: null });
test('replacement-only approval stays fixed even with a stale refund override', () => {
  assert.deepEqual(getResolutionApprovalView(policy(['replacement']), 'replacement', 'refund'), { mode: 'fixed', type: 'replacement', options: ['replacement'] });
});
test('missing, blocked and mismatched policy cannot default to approval', () => {
  for (const value of [undefined, { ...policy([]), status: 'blocked' }, { ...policy(['replacement']), reviewReason: 'requested_type_mismatch' }]) {
    assert.equal(getResolutionApprovalView(value, 'replacement', null).mode, 'blocked');
  }
});
test('a supported two-remedy version allows only its server-provided choices', () => {
  assert.equal(getResolutionApprovalView(policy(['replacement', 'refund']), 'replacement', 'refund').type, 'refund');
  assert.equal(getResolutionApprovalView(policy(['refund']), 'refund', null).mode, 'fixed');
});
