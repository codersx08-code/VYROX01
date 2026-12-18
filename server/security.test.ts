import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateOrReservedIp, SlidingWindowRateLimiter, validatePublicUrl } from './security';

test('validatePublicUrl blocks SSRF targets and non-HTTP schemes', () => {
  assert.equal(validatePublicUrl('http://localhost:3000/api').valid, false);
  assert.equal(validatePublicUrl('http://127.0.0.1:8080/secret').valid, false);
  assert.equal(validatePublicUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validatePublicUrl('http://192.168.1.1/admin').valid, false);
  assert.equal(validatePublicUrl('ftp://example.com/file.mp4').valid, false);
  assert.equal(validatePublicUrl('javascript:alert(1)').valid, false);
  assert.equal(validatePublicUrl('').valid, false);
});

test('validatePublicUrl allows valid public HTTPS and HTTP URLs', () => {
  const res = validatePublicUrl('https://archive.org/details/BigBuckBunny_124');
  assert.equal(res.valid, true);
  assert.equal(res.url?.hostname, 'archive.org');
});

test('isPrivateOrReservedIp detects IPv4 and IPv6 private blocks', () => {
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.5.1'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});

test('SlidingWindowRateLimiter enforces request limits', () => {
  const limiter = new SlidingWindowRateLimiter();
  assert.equal(limiter.check('1.2.3.4', 2, 60_000).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 2, 60_000).allowed, true);
  const third = limiter.check('1.2.3.4', 2, 60_000);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
});
