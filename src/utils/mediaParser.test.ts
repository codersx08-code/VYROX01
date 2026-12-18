import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPlatform,
  extractArchiveId,
  extractDailymotionId,
  extractVimeoId,
  extractWikimediaTitle,
  extractYouTubeId,
  formatBytes,
  formatDuration,
  normalizeUrlInput,
  sanitizeFilename,
} from './mediaParser';

test('normalizeUrlInput prepends https when scheme is omitted for domain inputs', () => {
  assert.equal(normalizeUrlInput('  youtube.com/watch?v=aqz-KE-bpKQ  '), 'https://youtube.com/watch?v=aqz-KE-bpKQ');
  assert.equal(normalizeUrlInput('https://archive.org/details/BigBuckBunny_124'), 'https://archive.org/details/BigBuckBunny_124');
  assert.equal(normalizeUrlInput('   '), '');
});

test('detectPlatform accurately classifies supported platforms and direct files', () => {
  assert.equal(detectPlatform('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), 'youtube');
  assert.equal(detectPlatform('https://youtu.be/aqz-KE-bpKQ'), 'youtube');
  assert.equal(detectPlatform('https://www.instagram.com/reel/abc123/'), 'instagram');
  assert.equal(detectPlatform('https://www.tiktok.com/@tiktok/video/7106594312292453675'), 'tiktok');
  assert.equal(detectPlatform('https://www.dailymotion.com/video/x84sh87'), 'dailymotion');
  assert.equal(detectPlatform('https://vimeo.com/76979871'), 'vimeo');
  assert.equal(detectPlatform('https://archive.org/details/BigBuckBunny_124'), 'archive');
  assert.equal(detectPlatform('https://archive.org/download/BigBuckBunny_124/video.mp4'), 'direct');
  assert.equal(detectPlatform('https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm'), 'wikimedia');
  assert.equal(detectPlatform('https://example.com/audio/track.mp3'), 'direct');
});

test('platform ID extractors parse standard, short, and embed URLs', () => {
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'), 'aqz-KE-bpKQ');
  assert.equal(extractYouTubeId('https://youtu.be/aqz-KE-bpKQ?t=10'), 'aqz-KE-bpKQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/shorts/abc12345'), 'abc12345');
  assert.equal(extractDailymotionId('https://www.dailymotion.com/video/x84sh87'), 'x84sh87');
  assert.equal(extractDailymotionId('https://dai.ly/x84sh87'), 'x84sh87');
  assert.equal(extractVimeoId('https://vimeo.com/channels/staffpicks/76979871'), '76979871');
  assert.equal(extractArchiveId('https://archive.org/details/BigBuckBunny_124'), 'BigBuckBunny_124');
  assert.equal(extractWikimediaTitle('https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm'), 'File:Big_Buck_Bunny_4K.webm');
});

test('formatting helpers produce human-readable sizes, durations, and safe filenames', () => {
  assert.equal(formatBytes(1024 * 1024 * 12.5), '12.5 MB');
  assert.equal(formatBytes(undefined), 'Variable');
  assert.equal(formatDuration(125), '2:05');
  assert.equal(formatDuration(3665), '1:01:05');
  assert.equal(sanitizeFilename('My: Video / Test?* <2026>'), 'My Video Test 2026');
});
