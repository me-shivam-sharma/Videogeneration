import { useRef, useEffect, useCallback, useState } from 'react';
import { useTimeline } from './TimelineContext';
import { useTimelineInteractions } from './useTimelineInteractions';

// ─── Layout Constants ────────────────────────────────────────────────────────
const GUTTER_WIDTH = 100;      // left track-label area, px
const RULER_HEIGHT = 30;       // time ruler, px
const TRACK_HEIGHTS = {
  video: 80,
  audio_veo: 60,
  audio_music: 60,
  audio_voiceover: 60,
  audio_sfx: 60,
  subtitle: 40,
};
const MINIMAP_HEIGHT = 24;
const CLIP_RADIUS = 4;
const TRIM_HANDLE_WIDTH = 6;

// Track display order & metadata
const TRACK_ORDER = [
  { key: 'video',         label: 'Video',      color: '#3B82F6' },
  { key: 'audio_veo',     label: 'Veo Audio',  color: '#10B981' },
  { key: 'audio_music',   label: 'Music',      color: '#8B5CF6' },
  { key: 'audio_voiceover', label: 'Voiceover', color: '#F59E0B' },
  { key: 'audio_sfx',     label: 'SFX',        color: '#EAB308' },
  { key: 'subtitle',      label: 'Subtitles',  color: '#6B7280' },
];

const TRACK_KEY_TO_EDL = {
  video: 'video',
  audio_veo: 'audio_veo',
  audio_music: 'audio_music',
  audio_voiceover: 'audio_voiceover',
  audio_sfx: 'audio_sfx',
  subtitle: null, // subtitles come from edlState.subtitles.entries
};

// Clip selected highlight
function lighten(hex) {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((num >> 16) & 0xff) + 60);
  const g = Math.min(255, ((num >> 8) & 0xff) + 60);
  const b = Math.min(255, (num & 0xff) + 60);
  return `rgb(${r},${g},${b})`;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function computeTrackTop(trackIndex) {
  let y = RULER_HEIGHT;
  for (let i = 0; i < trackIndex; i++) {
    y += TRACK_HEIGHTS[TRACK_ORDER[i].key] ?? 60;
  }
  return y;
}

function totalTracksHeight() {
  return TRACK_ORDER.reduce((sum, t) => sum + (TRACK_HEIGHTS[t.key] ?? 60), 0);
}

function roundedRect(ctx, x, y, w, h, r) {
  if (w < 2 * r) r = w / 2;
  if (h < 2 * r) r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ─── Main Component ──────────────────────────────────────────────────────────

export default function TimelineCanvas() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const animFrameRef = useRef(null);
  const dprRef = useRef(window.devicePixelRatio || 1);

  const { edlState, dispatch, selectedClipId, playheadPosition, zoom, activeTool, setUiState } = useTimeline();

  const [scrollOffset, setScrollOffset] = useState(0); // px horizontal scroll
  const [localZoom, setLocalZoom] = useState(zoom);    // px / second, local copy
  const [containerSize, setContainerSize] = useState({ width: 800, height: 400 });
  const [hoveredX, setHoveredX] = useState(null);      // mouse x for trim handle rendering

  // Keep localZoom in sync when context zoom changes externally
  useEffect(() => { setLocalZoom(zoom); }, [zoom]);

  // ── Interaction hook (drag, trim, split, snapping, selection) ────────────
  useTimelineInteractions({
    canvasRef,
    edlState,
    dispatch,
    zoom: localZoom,
    scrollOffset,
    playheadPosition,
    activeTool,
    setScrollOffset,
    setUiState,
  });

  // ── Resize Observer ──────────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      const { width, height } = entry.contentRect;
      setContainerSize({ width, height });
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Sync canvas physical size when container or DPR changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    dprRef.current = dpr;
    canvas.width = containerSize.width * dpr;
    canvas.height = containerSize.height * dpr;
    canvas.style.width = `${containerSize.width}px`;
    canvas.style.height = `${containerSize.height}px`;
  }, [containerSize]);

  // ── Draw ─────────────────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = dprRef.current;
    const W = containerSize.width;
    const H = containerSize.height;
    const z = localZoom;
    const scroll = scrollOffset;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#030712'; // gray-950
    ctx.fillRect(0, 0, W, H);

    // ── Gutter background ───────────────────────────────────────────────────
    ctx.fillStyle = '#111827'; // gray-900
    ctx.fillRect(0, 0, GUTTER_WIDTH, H);

    // ── Time Ruler ──────────────────────────────────────────────────────────
    ctx.fillStyle = '#1F2937'; // gray-800
    ctx.fillRect(GUTTER_WIDTH, 0, W - GUTTER_WIDTH, RULER_HEIGHT);

    // Ruler ticks: choose an interval so ticks are at least ~40px apart
    const minTickPx = 40;
    const candidateIntervals = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    let tickInterval = candidateIntervals.find((s) => s * z >= minTickPx) ?? 300;

    const visibleStart = scroll / z;
    const visibleEnd = visibleStart + (W - GUTTER_WIDTH) / z;
    const firstTick = Math.floor(visibleStart / tickInterval) * tickInterval;

    ctx.strokeStyle = '#4B5563'; // gray-600
    ctx.fillStyle = '#9CA3AF';   // gray-400
    ctx.font = `10px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 1;

    for (let t = firstTick; t <= visibleEnd + tickInterval; t += tickInterval) {
      const x = GUTTER_WIDTH + t * z - scroll;
      if (x < GUTTER_WIDTH || x > W) continue;

      const isMajor = Math.round(t) % Math.max(1, tickInterval * 4) === 0 || tickInterval >= 5;
      ctx.beginPath();
      ctx.moveTo(x, isMajor ? RULER_HEIGHT - 14 : RULER_HEIGHT - 7);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();

      if (isMajor) {
        // Format timecode
        const mins = Math.floor(t / 60);
        const secs = Math.floor(t % 60);
        const label = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        ctx.fillText(label, x, RULER_HEIGHT - 16);
      }
    }

    // Ruler bottom border
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(GUTTER_WIDTH, RULER_HEIGHT);
    ctx.lineTo(W, RULER_HEIGHT);
    ctx.stroke();

    // ── Tracks ──────────────────────────────────────────────────────────────
    TRACK_ORDER.forEach((track, trackIdx) => {
      const trackTop = computeTrackTop(trackIdx);
      const trackH = TRACK_HEIGHTS[track.key] ?? 60;

      // Track background (alternate shading)
      ctx.fillStyle = trackIdx % 2 === 0 ? '#0F172A' : '#111827';
      ctx.fillRect(GUTTER_WIDTH, trackTop, W - GUTTER_WIDTH, trackH);

      // Track separator
      ctx.strokeStyle = '#1F2937';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(GUTTER_WIDTH, trackTop + trackH);
      ctx.lineTo(W, trackTop + trackH);
      ctx.stroke();

      // Track label in gutter
      ctx.fillStyle = '#6B7280'; // gray-500
      ctx.font = `11px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(track.label, GUTTER_WIDTH - 8, trackTop + trackH / 2 + 4);

      // Gutter separator line
      ctx.strokeStyle = '#1F2937';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(GUTTER_WIDTH, trackTop);
      ctx.lineTo(GUTTER_WIDTH, trackTop + trackH);
      ctx.stroke();

      // ── Clips for this track ──────────────────────────────────────────────
      let clips = [];
      if (track.key === 'subtitle') {
        clips = (edlState.subtitles?.entries || []).map((e, i) => ({
          id: `sub_${i}`,
          start: e.start_time ?? 0,
          end: e.end_time ?? 0,
          name: e.text ?? '',
        }));
      } else {
        const edlKey = TRACK_KEY_TO_EDL[track.key];
        clips = edlState.tracks?.[edlKey] || [];
      }

      const CLIP_PADDING_Y = 4;
      const clipY = trackTop + CLIP_PADDING_Y;
      const clipH = trackH - CLIP_PADDING_Y * 2;

      clips.forEach((clip) => {
        const clipStart = clip.start ?? 0;
        const clipEnd = clip.end ?? clip.start + 1;
        const clipX = GUTTER_WIDTH + clipStart * z - scroll;
        const clipW = Math.max((clipEnd - clipStart) * z, 2);

        // Skip if fully outside view
        if (clipX + clipW < GUTTER_WIDTH || clipX > W) return;

        const isSelected = clip.id === selectedClipId;
        const fillColor = isSelected ? lighten(track.color) : track.color;

        // Main clip rectangle
        roundedRect(ctx, clipX, clipY, clipW, clipH, CLIP_RADIUS);
        ctx.fillStyle = fillColor;
        ctx.fill();

        if (isSelected) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Clip label (clipped to clip width)
        if (clipW > 20) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(Math.max(clipX + 4, GUTTER_WIDTH), clipY, clipW - 8, clipH);
          ctx.clip();
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.font = `bold 11px ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(clip.name || clip.scene_id || 'Clip', Math.max(clipX + 6, GUTTER_WIDTH + 2), clipY + clipH / 2 + 4);
          ctx.restore();
        }

        // ── Waveform rendering (audio clips with waveform_data) ──────────────
        const isAudioTrack = track.key !== 'video' && track.key !== 'subtitle';
        if (isAudioTrack && clip.waveform_data && Array.isArray(clip.waveform_data) && clip.waveform_data.length > 0 && clipW > 2) {
          ctx.save();
          // Clip drawing region to clip bounds
          ctx.beginPath();
          ctx.rect(Math.max(clipX, GUTTER_WIDTH), clipY, Math.min(clipX + clipW, W) - Math.max(clipX, GUTTER_WIDTH), clipH);
          ctx.clip();

          const peaks = clip.waveform_data;
          const centerY = clipY + clipH / 2;
          const maxPeakHeight = clipH / 2 - 2;

          // Semi-transparent waveform color derived from track color
          const hex = track.color.replace('#', '');
          const r = parseInt(hex.slice(0, 2), 16);
          const g = parseInt(hex.slice(2, 4), 16);
          const b = parseInt(hex.slice(4, 6), 16);

          ctx.strokeStyle = `rgba(${r},${g},${b},0.5)`;
          ctx.lineWidth = 1;
          ctx.beginPath();

          // Map the visible portion of the clip to the peaks array.
          // peaks are evenly distributed over the clip's source duration.
          const clipDuration = (clipEnd - clipStart);
          // Number of canvas pixels this clip spans
          const totalClipPx = clipW;

          for (let px = 0; px < totalClipPx; px++) {
            const canvasX = clipX + px;
            if (canvasX < GUTTER_WIDTH || canvasX > W) continue;

            // Fraction through the clip [0,1]
            const fraction = px / totalClipPx;
            // Map fraction to peaks index
            const peakIdx = Math.min(peaks.length - 1, Math.floor(fraction * peaks.length));
            const rawPeak = peaks[peakIdx];
            // Normalize peak: assume 0-1 range; if larger scale it
            const normalizedPeak = typeof rawPeak === 'number' ? Math.min(1, Math.abs(rawPeak)) : 0;
            const peakHeight = normalizedPeak * maxPeakHeight;

            ctx.moveTo(canvasX, centerY - peakHeight);
            ctx.lineTo(canvasX, centerY + peakHeight);
          }
          ctx.stroke();

          // ── Volume envelope overlay ─────────────────────────────────────
          const keyframes = clip.volume_keyframes;
          if (keyframes && Array.isArray(keyframes) && keyframes.length > 1) {
            ctx.strokeStyle = 'rgba(255,255,255,0.7)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();

            keyframes.forEach((kf, i) => {
              // kf.time is relative to clip start (seconds); kf.value is 0-2
              const kfTime = typeof kf.time === 'number' ? kf.time : 0;
              const kfValue = typeof kf.value === 'number' ? kf.value : 1;
              const kfX = clipX + (kfTime / clipDuration) * clipW;
              // Map volume 0-2 to Y: volume=2 → top of clip, volume=0 → bottom
              const kfY = clipY + clipH - (kfValue / 2) * clipH;
              if (i === 0) ctx.moveTo(kfX, kfY);
              else ctx.lineTo(kfX, kfY);
            });
            ctx.stroke();

            // Draw keyframe circles
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            keyframes.forEach((kf) => {
              const kfTime = typeof kf.time === 'number' ? kf.time : 0;
              const kfValue = typeof kf.value === 'number' ? kf.value : 1;
              const kfX = clipX + (kfTime / clipDuration) * clipW;
              const kfY = clipY + clipH - (kfValue / 2) * clipH;
              ctx.beginPath();
              ctx.arc(kfX, kfY, 4, 0, Math.PI * 2);
              ctx.fill();
            });
          }

          ctx.restore();
        }

        // Trim handles on hover (when mouse is near clip edges)
        if (hoveredX !== null) {
          const leftEdgeDist = Math.abs(hoveredX - clipX);
          const rightEdgeDist = Math.abs(hoveredX - (clipX + clipW));
          const HANDLE_HIT = 12;

          if (leftEdgeDist < HANDLE_HIT || rightEdgeDist < HANDLE_HIT) {
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            if (leftEdgeDist < HANDLE_HIT) {
              ctx.fillRect(clipX, clipY + 4, TRIM_HANDLE_WIDTH, clipH - 8);
            }
            if (rightEdgeDist < HANDLE_HIT) {
              ctx.fillRect(clipX + clipW - TRIM_HANDLE_WIDTH, clipY + 4, TRIM_HANDLE_WIDTH, clipH - 8);
            }
          }
        }
      });
    });

    // ── Gutter top-left corner fill (above ruler) ───────────────────────────
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, GUTTER_WIDTH, RULER_HEIGHT);
    ctx.fillStyle = '#374151';
    ctx.font = `10px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6B7280';
    ctx.fillText('Tracks', GUTTER_WIDTH / 2, RULER_HEIGHT / 2 + 4);

    // Gutter right border
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(GUTTER_WIDTH, 0);
    ctx.lineTo(GUTTER_WIDTH, H - MINIMAP_HEIGHT);
    ctx.stroke();

    // ── Playhead ────────────────────────────────────────────────────────────
    const playX = GUTTER_WIDTH + playheadPosition * z - scroll;
    if (playX >= GUTTER_WIDTH && playX <= W) {
      // Red line
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, RULER_HEIGHT - 2);
      ctx.lineTo(playX, H - MINIMAP_HEIGHT);
      ctx.stroke();

      // Triangle marker in ruler
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(playX, RULER_HEIGHT - 2);
      ctx.lineTo(playX - 6, RULER_HEIGHT - 12);
      ctx.lineTo(playX + 6, RULER_HEIGHT - 12);
      ctx.closePath();
      ctx.fill();
    }

    // ── Minimap ──────────────────────────────────────────────────────────────
    const minimapY = H - MINIMAP_HEIGHT;
    ctx.fillStyle = '#1F2937';
    ctx.fillRect(0, minimapY, W, MINIMAP_HEIGHT);
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, minimapY);
    ctx.lineTo(W, minimapY);
    ctx.stroke();

    // Minimap label
    ctx.fillStyle = '#4B5563';
    ctx.font = `9px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('Overview', 4, minimapY + MINIMAP_HEIGHT / 2 + 3);

    // Compute total timeline duration for minimap scaling
    let maxEnd = 30; // minimum 30s
    TRACK_ORDER.forEach((track) => {
      let clips = [];
      if (track.key === 'subtitle') {
        clips = (edlState.subtitles?.entries || []).map((e) => ({ end: e.end_time ?? 0 }));
      } else {
        const edlKey = TRACK_KEY_TO_EDL[track.key];
        clips = edlState.tracks?.[edlKey] || [];
      }
      clips.forEach((c) => { if ((c.end ?? 0) > maxEnd) maxEnd = c.end; });
    });

    const minimapContentWidth = W - GUTTER_WIDTH - 60; // leave room for label
    const minimapScale = minimapContentWidth / maxEnd;

    // Mini clips in minimap
    TRACK_ORDER.forEach((track, trackIdx) => {
      const mmTrackH = Math.max(2, (MINIMAP_HEIGHT - 4) / TRACK_ORDER.length);
      const mmTrackY = minimapY + 2 + trackIdx * mmTrackH;

      let clips = [];
      if (track.key === 'subtitle') {
        clips = (edlState.subtitles?.entries || []).map((e, i) => ({
          id: `sub_${i}`,
          start: e.start_time ?? 0,
          end: e.end_time ?? 0,
        }));
      } else {
        const edlKey = TRACK_KEY_TO_EDL[track.key];
        clips = edlState.tracks?.[edlKey] || [];
      }

      clips.forEach((clip) => {
        const mmX = GUTTER_WIDTH + 60 + (clip.start ?? 0) * minimapScale;
        const mmW = Math.max(1, ((clip.end ?? 0) - (clip.start ?? 0)) * minimapScale);
        ctx.fillStyle = track.color + 'AA';
        ctx.fillRect(mmX, mmTrackY, mmW, mmTrackH - 1);
      });
    });

    // Viewport indicator in minimap
    const viewportStart = scroll / z;
    const viewportDur = (W - GUTTER_WIDTH) / z;
    const vpX = GUTTER_WIDTH + 60 + viewportStart * minimapScale;
    const vpW = Math.max(4, viewportDur * minimapScale);
    ctx.strokeStyle = '#9CA3AF';
    ctx.lineWidth = 1;
    ctx.strokeRect(vpX, minimapY + 1, vpW, MINIMAP_HEIGHT - 2);
    ctx.fillStyle = 'rgba(156, 163, 175, 0.1)';
    ctx.fillRect(vpX, minimapY + 1, vpW, MINIMAP_HEIGHT - 2);

    ctx.restore();
  }, [containerSize, edlState, selectedClipId, playheadPosition, localZoom, scrollOffset, hoveredX]);

  // ── RAF loop ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const loop = () => {
      draw();
      animFrameRef.current = requestAnimationFrame(loop);
    };
    animFrameRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [draw]);

  // ── Wheel handler ────────────────────────────────────────────────────────
  const onWheel = useCallback((e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // Zoom
      const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
      setLocalZoom((prev) => {
        const next = Math.min(200, Math.max(10, prev * zoomFactor));
        setUiState({ zoom: next });
        return next;
      });
    } else {
      // Horizontal scroll
      setScrollOffset((prev) => Math.max(0, prev + e.deltaY + e.deltaX));
    }
  }, [setUiState]);

  // ── Mouse move handler: update hoveredX for trim handle rendering ─────────
  const onMouseMove = useCallback((e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHoveredX(e.clientX - rect.left);
  }, []);

  const onMouseLeave = useCallback(() => setHoveredX(null), []);

  return (
    <div ref={containerRef} className="w-full h-full relative overflow-hidden bg-gray-950">
      <canvas
        ref={canvasRef}
        onWheel={onWheel}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        style={{ display: 'block', cursor: 'default' }}
      />
    </div>
  );
}
