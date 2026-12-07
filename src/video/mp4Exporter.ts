import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { evaluateCameraPath } from '../camera/cameraPaths';
import type { SplatViewportHandle } from '../components/SplatViewport';
import type {
  CameraPathId,
  CameraWaypoint,
  ExportProgress,
  ExportVideoOptions,
  SplatCloudData,
} from '../types/splat';

export interface ExportVideoParams {
  viewport: SplatViewportHandle;
  splatCloud: SplatCloudData;
  bounds?: SplatCloudData['bounds'];
  activePath: CameraPathId;
  durationSeconds: number;
  waypoints: CameraWaypoint[];
  loopPath: boolean;
  options: ExportVideoOptions;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}

export interface ExportVideoResult {
  blob: Blob;
  fileName: string;
  codecLabel: string;
  frameCount: number;
}

interface CodecCandidate {
  webCodecs: string;
  muxerCodec: 'avc' | 'vp9' | 'av1';
  label: string;
  avcFormat?: 'annexb' | 'avc';
}

const CODEC_CANDIDATES: CodecCandidate[] = [
  { webCodecs: 'avc1.64002a', muxerCodec: 'avc', label: 'H.264 High MP4', avcFormat: 'avc' },
  { webCodecs: 'avc1.4d002a', muxerCodec: 'avc', label: 'H.264 Main MP4', avcFormat: 'avc' },
  { webCodecs: 'avc1.42002a', muxerCodec: 'avc', label: 'H.264 Baseline MP4', avcFormat: 'avc' },
  { webCodecs: 'avc1.64001f', muxerCodec: 'avc', label: 'H.264 MP4', avcFormat: 'avc' },
  { webCodecs: 'avc1.42E01E', muxerCodec: 'avc', label: 'H.264 MP4', avcFormat: 'avc' },
  { webCodecs: 'vp09.00.10.08', muxerCodec: 'vp9', label: 'VP9 MP4' },
  { webCodecs: 'av01.0.08M.08', muxerCodec: 'av1', label: 'AV1 MP4' },
];

function sanitizeSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'splat-render';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function pickSupportedCodec(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<{ candidate: CodecCandidate; config: VideoEncoderConfig } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  for (const candidate of CODEC_CANDIDATES) {
    const config: VideoEncoderConfig = {
      codec: candidate.webCodecs,
      width,
      height,
      bitrate,
      framerate: fps,
      ...(candidate.avcFormat ? { avc: { format: candidate.avcFormat } } : {}),
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) {
        return { candidate, config: support.config ?? config };
      }
    } catch {
      // Try next codec candidate
    }
  }
  return null;
}

/**
 * Fallback renderer using MediaRecorder if WebCodecs VideoEncoder is unavailable.
 */
async function exportWithMediaRecorder(
  params: ExportVideoParams,
  width: number,
  height: number
): Promise<ExportVideoResult> {
  const { viewport, splatCloud, activePath, durationSeconds, waypoints, loopPath, options, signal, onProgress } =
    params;

  const mimeCandidates = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
  if (!mimeType) {
    throw new Error('Your browser does not support WebCodecs MP4 encoding or MediaRecorder video capture.');
  }

  const isMp4 = mimeType.startsWith('video/mp4');
  const codecLabel = isMp4 ? 'MP4 (Recorder)' : 'WebM (Browser Fallback)';
  const totalFrames = Math.max(2, Math.round(durationSeconds * options.fps));
  const frameIntervalMs = 1000 / options.fps;

  const exportBounds = params.bounds ?? splatCloud.bounds;
  const restore = viewport.beginExportSession(width, height, options.includeGuides);
  try {
    // Render frame 0 first so the canvas stream initializes cleanly
    const initialPose = evaluateCameraPath(activePath, 0, exportBounds, waypoints, loopPath);
    const canvas = viewport.renderExportFrame(initialPose, width, height);
    if (!canvas) {
      throw new Error('WebGL canvas is not ready for export.');
    }

    const stream = canvas.captureStream(options.fps);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: options.bitrate,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const stoppedPromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start();

    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        recorder.stop();
        await stoppedPromise;
        throw new DOMException('Export cancelled', 'AbortError');
      }

      const t = totalFrames > 1 ? i / (totalFrames - 1) : 0;
      const pose = evaluateCameraPath(activePath, t, exportBounds, waypoints, loopPath);
      viewport.renderExportFrame(pose, width, height);

      onProgress({
        frame: i + 1,
        totalFrames,
        percent: Math.round(((i + 1) / totalFrames) * 100),
        codecLabel,
      });

      await sleep(frameIntervalMs);
    }

    recorder.stop();
    await stoppedPromise;

    const blob = new Blob(chunks, { type: mimeType });
    const ext = isMp4 ? 'mp4' : 'webm';
    return {
      blob,
      fileName: `${sanitizeSlug(splatCloud.name)}-${activePath}.${ext}`,
      codecLabel,
      frameCount: totalFrames,
    };
  } finally {
    restore();
  }
}

export async function exportCameraPathToMp4(params: ExportVideoParams): Promise<ExportVideoResult> {
  const { viewport, splatCloud, activePath, durationSeconds, waypoints, loopPath, options, signal, onProgress } =
    params;

  const width = options.width & ~1;
  const height = options.height & ~1;
  const fps = options.fps;
  const totalFrames = Math.max(2, Math.round(durationSeconds * fps));

  const picked = await pickSupportedCodec(width, height, fps, options.bitrate);
  if (!picked) {
    return exportWithMediaRecorder(params, width, height);
  }

  const { candidate, config } = picked;
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: candidate.muxerCodec,
      width,
      height,
      frameRate: fps,
    },
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  encoder.configure(config);

  const exportBounds = params.bounds ?? splatCloud.bounds;
  const frameDurationUs = Math.round(1_000_000 / fps);
  const restore = viewport.beginExportSession(width, height, options.includeGuides);

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }
      if (encoderError) {
        throw encoderError;
      }

      const t = totalFrames > 1 ? i / (totalFrames - 1) : 0;
      const pose = evaluateCameraPath(activePath, t, exportBounds, waypoints, loopPath);
      const canvas = viewport.renderExportFrame(pose, width, height);
      if (!canvas) {
        throw new Error('WebGL viewport is not ready for frame capture.');
      }

      const videoFrame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });

      try {
        encoder.encode(videoFrame, { keyFrame: i % fps === 0 });
      } finally {
        videoFrame.close();
      }

      onProgress({
        frame: i + 1,
        totalFrames,
        percent: Math.min(99, Math.round(((i + 1) / totalFrames) * 100)),
        codecLabel: candidate.label,
      });

      // Prevent encoder queue buildup and keep UI responsive for progress/cancel
      while (encoder.encodeQueueSize > 8 && !signal.aborted && !encoderError) {
        await sleep(8);
      }
      if (i % 2 === 0) {
        await sleep(0);
      }
    }

    if (signal.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    await encoder.flush();
    if (encoderError) {
      throw encoderError;
    }

    muxer.finalize();
    onProgress({
      frame: totalFrames,
      totalFrames,
      percent: 100,
      codecLabel: candidate.label,
    });

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    return {
      blob,
      fileName: `${sanitizeSlug(splatCloud.name)}-${activePath}.mp4`,
      codecLabel: candidate.label,
      frameCount: totalFrames,
    };
  } finally {
    try {
      if (encoder.state !== 'closed') {
        encoder.close();
      }
    } catch {
      // Ignore close error on abort
    }
    restore();
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
