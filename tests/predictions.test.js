import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runsToBucket,
  computePredictionPoints,
  checkPredictionLock,
} from '../server/engine/predictions.js';

test('runsToBucket maps runs into 0-5, 6-10, 11+', () => {
  assert.equal(runsToBucket(0), '0-5');
  assert.equal(runsToBucket(5), '0-5');
  assert.equal(runsToBucket(6), '6-10');
  assert.equal(runsToBucket(10), '6-10');
  assert.equal(runsToBucket(11), '11+');
  assert.equal(runsToBucket(24), '11+');
});

test('computePredictionPoints awards 10 exact, 3 adjacent, 0 otherwise', () => {
  assert.equal(computePredictionPoints('0-5', '0-5'), 10);
  assert.equal(computePredictionPoints('6-10', '6-10'), 10);
  assert.equal(computePredictionPoints('11+', '11+'), 10);

  assert.equal(computePredictionPoints('0-5', '6-10'), 3);
  assert.equal(computePredictionPoints('6-10', '0-5'), 3);
  assert.equal(computePredictionPoints('6-10', '11+'), 3);
  assert.equal(computePredictionPoints('11+', '6-10'), 3);

  assert.equal(computePredictionPoints('0-5', '11+'), 0);
  assert.equal(computePredictionPoints('11+', '0-5'), 0);
});

test('checkPredictionLock blocks started overs, past innings, and invalid ranges', () => {
  const match = { status: 'live', currentInnings: 1, oversPerInnings: 5 };

  assert.equal(checkPredictionLock({ match, overHasStarted: false, innings: 1, over: 2 }).allowed, true);
  assert.equal(checkPredictionLock({ match, overHasStarted: true, innings: 1, over: 2 }).status, 409);
  assert.equal(checkPredictionLock({ match, overHasStarted: false, innings: 1, over: 0 }).status, 400);
  assert.equal(checkPredictionLock({ match, overHasStarted: false, innings: 1, over: 6 }).status, 400);

  const inn2Match = { status: 'live', currentInnings: 2, oversPerInnings: 5 };
  assert.equal(checkPredictionLock({ match: inn2Match, overHasStarted: false, innings: 1, over: 5 }).status, 409);

  const doneMatch = { status: 'completed', currentInnings: 2, oversPerInnings: 5 };
  assert.equal(checkPredictionLock({ match: doneMatch, overHasStarted: false, innings: 2, over: 5 }).status, 409);
});
