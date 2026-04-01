import { useCallback, useMemo } from 'react';
import { useTimeline } from './TimelineContext';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const FPS = 24;

/**
 * Format a time in seconds as HH:MM:SS:FF (24 fps).
 */
function formatTimecode(seconds) {
  const totalFrames = Math.round(seconds * FPS);
  const ff = totalFrames % FPS;
  const totalSeconds = Math.floor(totalFrames / FPS);
  const ss = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mm = totalMinutes % 60;
  const hh = Math.floor(totalMinutes / 60);
  return [
    String(hh).padStart(2, '0'),
    String(mm).padStart(2, '0'),
    String(ss).padStart(2, '0'),
    String(ff).padStart(2, '0'),
  ].join(':');
}

/**
 * Collect all clip boundary times from all tracks, sorted ascending.
 */
function collectBoundaries(tracks) {
  const set = new Set([0]);
  for (const clips of Object.values(tracks)) {
    for (const clip of clips) {
      if (typeof clip.start === 'number') set.add(clip.start);
      if (typeof clip.end === 'number') set.add(clip.end);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Compute the total duration from the last clip end time across all tracks.
 */
function computeDuration(tracks) {
  let max = 0;
  for (const clips of Object.values(tracks)) {
    for (const clip of clips) {
      if (typeof clip.end === 'number' && clip.end > max) max = clip.end;
    }
  }
  return max;
}

// ─── Button ──────────────────────────────────────────────────────────────────

function ToolbarButton({ onClick, active, title, children, large }) {
  const base = large ? 'w-9 h-9 rounded-full' : 'w-7 h-7 rounded';
  const color = active
    ? 'bg-blue-600 hover:bg-blue-500 text-white'
    : 'bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white border border-gray-700';
  return (
    <button
      onClick={onClick}
      title={title}
      className={`${base} ${color} flex items-center justify-center text-xs font-medium transition-colors shrink-0`}
    >
      {children}
    </button>
  );
}

// ─── TransportControls ───────────────────────────────────────────────────────

export default function TransportControls() {
  const {
    edlState,
    playheadPosition,
    isPlaying,
    activeTool,
    zoom,
    setUiState,
  } = useTimeline();

  const { tracks } = edlState;

  const boundaries = useMemo(() => collectBoundaries(tracks), [tracks]);
  const duration = useMemo(() => computeDuration(tracks), [tracks]);

  // ── Playback actions ──────────────────────────────────────────────────────

  const togglePlay = useCallback(() => {
    setUiState({ isPlaying: !isPlaying });
  }, [isPlaying, setUiState]);

  const skipBackward = useCallback(() => {
    // Find the largest boundary strictly less than current position (or 0).
    const prev = boundaries.filter((b) => b < playheadPosition - 0.001);
    setUiState({
      playheadPosition: prev.length > 0 ? prev[prev.length - 1] : 0,
      isPlaying: false,
    });
  }, [boundaries, playheadPosition, setUiState]);

  const skipForward = useCallback(() => {
    // Find the smallest boundary strictly greater than current position.
    const next = boundaries.filter((b) => b > playheadPosition + 0.001);
    if (next.length > 0) {
      setUiState({ playheadPosition: next[0], isPlaying: false });
    }
  }, [boundaries, playheadPosition, setUiState]);

  const stepBackward = useCallback(() => {
    setUiState({
      playheadPosition: Math.max(0, playheadPosition - 1 / FPS),
      isPlaying: false,
    });
  }, [playheadPosition, setUiState]);

  const stepForward = useCallback(() => {
    const max = duration || Infinity;
    setUiState({
      playheadPosition: Math.min(max, playheadPosition + 1 / FPS),
      isPlaying: false,
    });
  }, [playheadPosition, duration, setUiState]);

  // ── Tool actions ──────────────────────────────────────────────────────────

  const setSelect = useCallback(() => setUiState({ activeTool: 'select' }), [setUiState]);
  const setBlade  = useCallback(() => setUiState({ activeTool: 'blade' }),  [setUiState]);

  const onZoomChange = useCallback(
    (e) => setUiState({ zoom: Number(e.target.value) }),
    [setUiState]
  );

  // ── Derived display ───────────────────────────────────────────────────────

  const timecode = formatTimecode(playheadPosition);
  const durationCode = formatTimecode(duration);

  return (
    <div
      className="flex items-center justify-between px-3 bg-gray-900 border-b border-gray-700 shrink-0 gap-4"
      style={{ height: '48px' }}
    >
      {/* ── Left: playback buttons ── */}
      <div className="flex items-center gap-1">
        {/* Skip to previous clip boundary */}
        <ToolbarButton onClick={skipBackward} title="Skip backward (previous clip)">
          ⏮
        </ToolbarButton>

        {/* Frame step backward */}
        <ToolbarButton onClick={stepBackward} title="Frame step backward">
          ◀
        </ToolbarButton>

        {/* Play / Pause */}
        <ToolbarButton onClick={togglePlay} title={isPlaying ? 'Pause' : 'Play'} large>
          {isPlaying ? '⏸' : '▶'}
        </ToolbarButton>

        {/* Frame step forward */}
        <ToolbarButton onClick={stepForward} title="Frame step forward">
          ▶
        </ToolbarButton>

        {/* Skip to next clip boundary */}
        <ToolbarButton onClick={skipForward} title="Skip forward (next clip)">
          ⏭
        </ToolbarButton>
      </div>

      {/* ── Center: timecode ── */}
      <div className="flex items-center gap-3 select-none">
        <span className="font-mono text-sm text-gray-100 tracking-wider tabular-nums">
          {timecode}
        </span>
        <span className="text-gray-600 text-xs">/</span>
        <span className="font-mono text-xs text-gray-500 tracking-wider tabular-nums">
          {durationCode}
        </span>
      </div>

      {/* ── Right: tools + zoom ── */}
      <div className="flex items-center gap-3">
        {/* Tool selector */}
        <div className="flex items-center gap-1">
          <ToolbarButton
            onClick={setSelect}
            active={activeTool === 'select'}
            title="Select tool (V)"
          >
            V
          </ToolbarButton>
          <ToolbarButton
            onClick={setBlade}
            active={activeTool === 'blade'}
            title="Blade tool (C)"
          >
            C
          </ToolbarButton>
        </div>

        {/* Divider */}
        <div className="w-px h-5 bg-gray-700" />

        {/* Zoom */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500 shrink-0">Zoom</span>
          <input
            type="range"
            min={10}
            max={200}
            value={zoom}
            onChange={onZoomChange}
            className="w-24 accent-blue-500"
            title={`Zoom: ${zoom}px/s`}
          />
          <span className="text-xs text-gray-400 font-mono w-10 text-right shrink-0">
            {zoom}%
          </span>
        </div>
      </div>
    </div>
  );
}
