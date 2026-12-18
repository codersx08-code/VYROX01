import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ensureTempDir } from './security';

export const TEMP_CACHE_DIR = '/tmp/vyrox-cache';

export function checkFfmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

export interface TranscodeOptions {
  inputUrl: string;
  targetFormat: 'mp4' | 'mp3' | 'wav';
  quality?: '1080p' | '720p' | '480p' | 'original';
  isHls?: boolean;
  referer?: string;
  maxDurationSec?: number;
}

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export async function transcodeToTempFile(options: TranscodeOptions): Promise<string> {
  ensureTempDir(TEMP_CACHE_DIR);
  const outName = `vyrox_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${options.targetFormat}`;
  const outputPath = path.join(TEMP_CACHE_DIR, outName);

  const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error'];

  if (options.inputUrl.startsWith('http://') || options.inputUrl.startsWith('https://')) {
    args.push('-user_agent', BROWSER_UA);
    if (options.referer) {
      args.push('-headers', `Referer: ${options.referer}\r\n`);
    }
  }

  if (options.isHls) {
    args.push('-allowed_extensions', 'ALL');
  }

  args.push('-i', options.inputUrl);

  if (options.maxDurationSec && options.maxDurationSec > 0) {
    args.push('-t', String(options.maxDurationSec));
  }

  if (options.targetFormat === 'mp3') {
    args.push('-vn', '-acodec', 'libmp3lame', '-b:a', '320k', '-f', 'mp3');
  } else if (options.targetFormat === 'wav') {
    args.push('-vn', '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '2', '-f', 'wav');
  } else {
    // mp4
    if (options.isHls && (!options.quality || options.quality === 'original' || options.quality === '1080p')) {
      args.push('-c', 'copy', '-bsf:a', 'aac_adtstoasc', '-movflags', '+faststart', '-f', 'mp4');
    } else {
      if (options.quality === '720p') {
        args.push('-vf', 'scale=-2:720');
      } else if (options.quality === '480p') {
        args.push('-vf', 'scale=-2:480');
      }
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-f', 'mp4');
    }
  }

  args.push(outputPath);

  await new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    const timeout = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error('Media conversion timed out after 90 seconds.'));
    }, 90_000);

    proc.on('error', (err) => {
      clearTimeout(timeout);
      reject(new Error(`FFmpeg execution failed: ${err.message}`));
    });

    proc.on('close', (code) => {
      clearTimeout(timeout);
      if (code === 0 && fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
        resolve();
      } else {
        try {
          if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
        } catch {}
        reject(new Error(stderr.trim() || `FFmpeg exited with code ${code}`));
      }
    });
  });

  return outputPath;
}
