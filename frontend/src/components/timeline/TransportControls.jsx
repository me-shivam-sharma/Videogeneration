import { useCallback, useMemo } from 'react';
import { useTimeline } from './TimelineContext';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const FPS = 24;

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

function collectBoundaries(tracks) {
  const set = new Set([0]);
  for (const clips of Object.values(tracks)) {
    for (const clip of clips) {
      if (typeof clip.start === 'number') set.add(clip.start);
      if (typeof clip.end   === 'number') set.add(clip.end);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function computeDuration(tracks) {
  let max = 0;
  for (const clips of Object.values(tracks)) {
    for (const clip of clips) {
      if (typeof clip.end === 'number' && clip.end > max) max = clip.end;
    }
  }
  return max;
}

// ─── Small icon button ────────────────────────────────────────────────────────

function TBtn({ onClick, active, title, children, large, disabled }) {
  const size   = large ? 'w-8 h-8 rounded-full text-base' : 'w-6 h-6 rounded text-xs';
  const colors = active
    ? 'bg-blue-600 hover:bg-blue-500 text-white'
    : disabled
      ? 'bg-transparent text-gray-700 cursor-default'
      : 'bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white border border-gray-700/80';
  return (
    <button
      onClick={disabled ? undefined : onClick}
      title={title}
      disabled={disabled}
      className={`${size} ${colors} flex items-center justify-center font-medium transition-colors shrink-0 select-none`}
    >
      {children}
    </button>
  );
}

// ─── TransportControls ───────────────────────────────────────────────────────

/**
 * Compact NLE-style transport bar.
 *
 * Extra props passed through from TimelinePage:
 *   rightSlot  {ReactNode} — optional slot for navigation buttons on the far right
 */
export default function TransportControls({ rightSlot }) {
  const {
    edlState,
    playheadPosition,
    isPlaying,
    activeTool,
    zoom,
    setUiState,
  } = useTimeline();

  const { tracks } = edlState;

  const boundaries  = useMemo(() => collectBoundaries(tracks), [tracks]);
  const duration    = useMemo(() => computeDuration(tracks),   [tracks]);

  // ── Playback ─────────────────────────────────────────────────────────────

  const togglePlay = useCallback(() => {
    setUiState({ isPlaying: !isPlaying });
  }, [isPlaying, setUiState]);

  const goToStart = useCallback(() => {
    setUiState({ playheadPosition: 0, isPlaying: false });
  }, [setUiState]);

  const goToEnd = useCallback(() => {
    setUiState({ playheadPosition: duration, isPlaying: false });
  }, [duration, setUiState]);

  const skipBackward = useCallback(() => {
    const prev = boundaries.filter((b) => b < playheadPosition - 0.001);
    setUiState({
      playheadPosition: prev.length > 0 ? prev[prev.length - 1] : 0,
      isPlaying: false,
    });
  }, [boundaries, playheadPosition, setUiState]);

  const skipForward = useCallback(() => {
    const next = boundaries.filter((b) => b > playheadPosition + 0.001);
    if (next.length > 0) setUiState({ playheadPosition: next[0], isPlaying: false });
  }, [boundaries, playheadPosition, setUiState]);

  const stepBackward = useCallback(() => {
    setUiState({ playheadPosition: Math.max(0, playheadPosition - 1 / FPS), isPlaying: false });
  }, [playheadPosition, setUiState]);

  const stepForward = useCallback(() => {
    setUiState({ playheadPosition: Math.min(duration || Infinity, playheadPosition + 1 / FPS), isPlaying: false });
  }, [playheadPosition, duration, setUiState]);

  // ── Tools ─────────────────────────────────────────────────────────────────

  const setSelect = useCallback(() => setUiState({ activeTool: 'select' }), [setUiState]);
  const setBlade  = useCallback(() => setUiState({ activeTool: 'blade'  }), [setUiState]);

  const onZoomChange = useCallback(
    (e) => setUiState({ zoom: Number(e.target.value) }),
    [setUiState]
  );

  // ── Display ───────────────────────────────────────────────────────────────

  const timecode     = formatTimecode(playheadPosition);
  const durationCode = formatTimecode(duration);

  return (
    <div
      className="flex items-center gap-2 px-3 bg-gray-900 border-b border-gray-700/60 shrink-0 select-none"
      style={{ height: '36px' }}
    >
      {/* ── Playback buttons ──────────────────────────── */}
      <div className="flex items-center gap-0.5">
        <TBtn onClick={goToStart}    title="Go to start (Home)">⏮</TBtn>
        <TBtn onClick={skipBackward} title="Previous edit point">◀◀</TBtn>
        <TBtn onClick={stepBackward} title="Step back one frame">◀</TBtn>
        <TBtn onClick={togglePlay} large title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}>
          {isPlaying ? '⏸' : '▶'}
        </TBtn>
        <TBtn onClick={stepForward} title="Step forward one frame">▶</TBtn>
        <TBtn onClick={skipForward} title="Next edit point">▶▶</TBtn>
        <TBtn onClick={goToEnd}    title="Go to end (End)">⏭</TBtn>
      </div>

      {/* ── Divider ───────────────────────────────────── */}
      <div className="w-px h-4 bg-gray-700 mx-1 shrink-0" />

      {/* ── Timecode ─────────────────────────────────── */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="font-mono text-xs text-gray-100 tracking-widest tabular-nums bg-gray-800 px-2 py-0.5 rounded border border-gray-700/60">
          {timecode}
        </span>
        <span className="text-gray-700 text-xs">/</span>
        <span className="font-mono text-xs text-gray-500 tabular-nums">
          {durationCode}
        </span>
      </div>

      {/* ── Divider ───────────────────────────────────── */}
      <div className="w-px h-4 bg-gray-700 mx-1 shrink-0" />

      {/* ── Tool selector ────────────────────────────── */}
      <div className="flex items-center gap-0.5" title="Tools">
        <TBtn onClick={setSelect} active={activeTool === 'select'} title="Select (V)">V</TBtn>
        <TBtn onClick={setBlade}  active={activeTool === 'blade'}  title="Blade / Razor (C)">C</TBtn>
      </div>

      {/* ── Spacer ───────────────────────────────────── */}
      <div className="flex-1" />

      {/* ── Zoom ─────────────────────────────────────── */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs text-gray-600">Z</span>
        <input
          type="range"
          min={10}
          max={200}
          value={zoom}
          onChange={onZoomChange}
          className="w-20 accent-blue-500 cursor-pointer"
          title={`Zoom: ${zoom}px/s`}
        />
        <span className="text-xs text-gray-500 font-mono w-8 text-right tabular-nums">
          {zoom}
        </span>
      </div>

      {/* ── Right slot (nav buttons from page) ───────── */}
      {rightSlot && (
        <>
          <div className="w-px h-4 bg-gray-700 mx-1 shrink-0" />
          {rightSlot}
        </>
      )}
    </div>
  );
}
