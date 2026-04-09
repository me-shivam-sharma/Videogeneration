import { useRef, useEffect } from 'react';
import { useTimeline } from './TimelineContext';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Find which video-track clip contains the given playhead position,
 * and return the clip along with the local time offset within the clip.
 *
 * @param {Array} videoClips  - edlState.tracks.video
 * @param {number} position   - playheadPosition in seconds
 * @returns {{ clip: object|null, localTime: number, clipIndex: number }}
 */
function findActiveClip(videoClips, position) {
  if (!videoClips || videoClips.length === 0) {
    return { clip: null, localTime: 0, clipIndex: -1 };
  }

  for (let i = 0; i < videoClips.length; i++) {
    const clip = videoClips[i];
    const start = clip.start ?? 0;
    const end = clip.end ?? start;

    if (position >= start && position < end) {
      const trimIn = clip.trim_in ?? 0;
      // localTime = offset from start of clip + trim_in
      const localTime = trimIn + (position - start);
      return { clip, localTime, clipIndex: i };
    }
  }

  return { clip: null, localTime: 0, clipIndex: -1 };
}

/**
 * Format seconds as HH:MM:SS:FF (frames at 24fps).
 */
function formatTimecode(seconds, fps = 24) {
  const totalFrames = Math.floor(seconds * fps);
  const frames = totalFrames % fps;
  const totalSecs = Math.floor(seconds);
  const secs = totalSecs % 60;
  const mins = Math.floor(totalSecs / 60) % 60;
  const hours = Math.floor(totalSecs / 3600);

  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * PreviewPanel — shows video preview synced to the timeline playhead.
 *
 * Props:
 *   videoUrlMap {Object} — mapping of scene_id → video URL string
 *                          (passed down from TimelinePage after fetching generations)
 */
export default function PreviewPanel({ videoUrlMap = {} }) {
  const { edlState, playheadPosition, isPlaying, setUiState } = useTimeline();
  const videoRef = useRef(null);
  const lastSrcRef = useRef(null);        // track the last src we set to avoid thrash
  const playheadRef = useRef(playheadPosition); // kept in sync for RAF loop

  // Keep ref in sync with latest playheadPosition
  useEffect(() => {
    playheadRef.current = playheadPosition;
  }, [playheadPosition]);

  const videoClips = edlState.tracks?.video ?? [];
  const { clip: activeClip, localTime, clipIndex } = findActiveClip(videoClips, playheadPosition);

  // Determine which URL to display
  const activeSceneId = activeClip?.scene_id ?? null;
  const currentVideoUrl = activeSceneId ? (videoUrlMap[activeSceneId] ?? null) : null;

  // ── Sync video src when the active scene changes ─────────────────────────
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (currentVideoUrl !== lastSrcRef.current) {
      lastSrcRef.current = currentVideoUrl;
      if (currentVideoUrl) {
        video.src = currentVideoUrl;
        video.load();
      } else {
        video.removeAttribute('src');
        video.load();
      }
    }
  }, [currentVideoUrl]);

  // ── Sync video.currentTime when playhead changes (scrubbing) ─────────────
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentVideoUrl) return;

    // Only seek if the delta is significant to avoid fighting playback
    if (Math.abs(video.currentTime - localTime) > 0.15) {
      video.currentTime = localTime;
    }
  }, [localTime, currentVideoUrl]);

  // ── Play / pause the HTML video element when isPlaying changes ───────────
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentVideoUrl) return;

    if (isPlaying) {
      // Seek to correct position before playing
      video.currentTime = localTime;
      video.play().catch(() => {
        // Autoplay blocked or no src — silently ignore
      });
    } else {
      video.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, currentVideoUrl]);

  // ── RAF playback loop — advances playheadPosition while playing ───────────
  useEffect(() => {
    if (!isPlaying) return;

    let animId;
    let lastTime = performance.now();

    const tick = (now) => {
      const delta = (now - lastTime) / 1000;
      lastTime = now;
      // Use ref so we always read the latest position without stale closure
      const next = playheadRef.current + delta;
      playheadRef.current = next;
      setUiState({ playheadPosition: next });
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, setUiState]);

  // ── Derived display info ──────────────────────────────────────────────────
  const sceneLabel =
    clipIndex >= 0
      ? `Scene ${clipIndex + 1} of ${videoClips.length}`
      : null;
  const sceneTitle = activeClip?.name ?? activeClip?.scene_id ?? null;
  const timecode = formatTimecode(playheadPosition);

  const hasClips = videoClips.length > 0;

  return (
    <div className="w-full h-full bg-[#0B0B0B] flex flex-col select-none">
      {/* Video area — fills available space */}
      <div className="flex-1 relative flex items-center justify-center min-h-0 overflow-hidden bg-black">
        {/*
          Single <video> always in the DOM so videoRef is stable.
          We show/hide it via visibility rather than conditional rendering.
        */}
        <video
          ref={videoRef}
          className="max-w-full max-h-full"
          style={{
            objectFit: 'contain',
            display: 'block',
            visibility: currentVideoUrl ? 'visible' : 'hidden',
            position: currentVideoUrl ? 'relative' : 'absolute',
          }}
          playsInline
          preload="auto"
        />

        {/* Placeholder overlay — shown when there is no video to display */}
        {!currentVideoUrl && (
          <div className="flex flex-col items-center gap-3 text-center px-6">
            <div
              className="rounded border border-[#2A2A2A] flex items-center justify-center"
              style={{ width: 160, height: 90, background: '#111' }}
            >
              <span className="text-[#444444] text-xs">No Video</span>
            </div>
            <p className="text-xs">
              {hasClips
                ? <span className="text-[#666666]">No generation available for this clip</span>
                : <span className="text-[#444444]">Press Play or scrub the timeline</span>}
            </p>
          </div>
        )}
      </div>

      {/* Scene info bar */}
      <div
        className="shrink-0 flex items-center justify-between px-3 bg-[#0F0F0F] border-t border-[#1F1F1F]"
        style={{ height: 36 }}
      >
        {/* Left: scene title */}
        <span className="text-xs text-[#A0A0A0] truncate max-w-[50%]">
          {sceneTitle ?? (hasClips ? '' : 'No clips')}
        </span>

        {/* Right: timecode + scene counter */}
        <div className="flex items-center gap-3 shrink-0">
          {sceneLabel && (
            <span className="text-xs text-[#666666]">{sceneLabel}</span>
          )}
          <span className="text-xs font-['JetBrains_Mono'] text-[#F5F5F5]">{timecode}</span>
        </div>
      </div>
    </div>
  );
}
