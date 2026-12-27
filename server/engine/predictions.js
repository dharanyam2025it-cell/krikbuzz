export const BUCKETS = ['0-5', '6-10', '11+'];

export function isValidBucket(bucket) {
  return BUCKETS.includes(bucket);
}

export function runsToBucket(runs) {
  const n = Math.max(0, Number(runs) || 0);
  if (n <= 5) return '0-5';
  if (n <= 10) return '6-10';
  return '11+';
}

/**
 * Scoring rules (M4):
 * - 10 points for the exact right bucket
 * - 3 points for the adjacent ("next") bucket
 * - 0 points otherwise
 */
export function computePredictionPoints(predictedBucket, actualBucket) {
  const pIdx = BUCKETS.indexOf(predictedBucket);
  const aIdx = BUCKETS.indexOf(actualBucket);
  if (pIdx === -1 || aIdx === -1) return 0;
  const diff = Math.abs(pIdx - aIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Check whether predictions for (innings, over) are open.
 * Locked as soon as the over has started, or if the innings/match has moved past it.
 */
export function checkPredictionLock({ match, overHasStarted, innings, over }) {
  if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
    return { allowed: false, status: 400, reason: 'innings must be 1 or 2.' };
  }
  if (!Number.isInteger(over) || over < 1 || over > match.oversPerInnings) {
    return {
      allowed: false,
      status: 400,
      reason: `over must be an integer between 1 and ${match.oversPerInnings}.`,
    };
  }
  if (match.status === 'completed') {
    return {
      allowed: false,
      status: 409,
      reason: 'Match is completed. Wait for the next match to start predicting.',
    };
  }
  if (innings < match.currentInnings) {
    return {
      allowed: false,
      status: 409,
      reason: `Innings ${innings} is already complete.`,
    };
  }
  if (overHasStarted) {
    return {
      allowed: false,
      status: 409,
      reason: `Predictions for Innings ${innings}, Over ${over} are locked because the over has already started.`,
    };
  }
  return { allowed: true };
}
