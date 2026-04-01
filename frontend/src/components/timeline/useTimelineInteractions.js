import { useEffect, useRef, useCallback } from 'react';

// ─── Layout Constants (must match TimelineCanvas.jsx) ────────────────────────
const GUTTER_WIDTH = 100;
const RULER_HEIGHT = 30;
const TRACK_HEIGHTS = {
  video: 80,
  audio_veo: 60,
  audio_music: 60,
  audio_voiceover: 60,
  audio_sfx: 60,
  subtitle: 40,
};
const TRIM_ZONE_PX = 8;  // pixels from edge that count as trim zone
const SNAP_THRESHOLD_PX = 5; // pixel distance within which snapping activates

const TRACK_ORDER = [
  { key: 'video' },
  { key: 'audio_veo' },
  { key: 'audio_music' },
  { key: 'audio_voiceover' },
  { key: 'audio_sfx' },
  { key: 'subtitle' },
];

const TRACK_KEY_TO_EDL = {
  video: 'video',
  audio_veo: 'audio_veo',
  audio_music: 'audio_music',
  audio_voiceover: 'audio_voiceover',
  audio_sfx: 'audio_sfx',
  subtitle: null,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function computeTrackTop(trackIndex) {
  let y = RULER_HEIGHT;
  for (let i = 0; i < trackIndex; i++) {
    y += TRACK_HEIGHTS[TRACK_ORDER[i].key] ?? 60;
  }
  return y;
}

/**
 * Collect all clip edges (start and end times) from all tracks, excluding the
 * clip currently being interacted with (to avoid self-snapping).
 */
function collectSnapPoints(edlState, excludeClipId, playheadPosition) {
  const points = [playheadPosition, 0];
  TRACK_ORDER.forEach((track) => {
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
      if (clip.id === excludeClipId) return;
      if (clip.start != null) points.push(clip.start);
      if (clip.end != null) points.push(clip.end);
    });
  });
  return points;
}

/**
 * Snap a time value to the nearest snap point if within threshold.
 * threshold = SNAP_THRESHOLD_PX / zoom  (converts px tolerance to seconds)
 */
function snap(time, snapPoints, zoom) {
  const thresholdSec = SNAP_THRESHOLD_PX / zoom;
  let best = time;
  let bestDist = thresholdSec;
  for (const pt of snapPoints) {
    const d = Math.abs(time - pt);
    if (d < bestDist) {
      bestDist = d;
      best = pt;
    }
  }
  return best;
}

// ─── Hit Testing ─────────────────────────────────────────────────────────────

/**
 * Determine which clip (and which zone) is under the mouse cursor.
 *
 * Returns: { trackKey, trackIndex, clip, clipIndex, zone: 'body'|'trimLeft'|'trimRight'|'volumeKeyframe' }
 * or null if no clip is hit.
 */
function hitTest(mouseX, mouseY, edlState, zoom, scrollOffset) {
  // Ignore clicks in the left gutter
  if (mouseX < GUTTER_WIDTH) return null;

  for (let trackIdx = 0; trackIdx < TRACK_ORDER.length; trackIdx++) {
    const track = TRACK_ORDER[trackIdx];
    const trackTop = computeTrackTop(trackIdx);
    const trackH = TRACK_HEIGHTS[track.key] ?? 60;

    if (mouseY < trackTop || mouseY > trackTop + trackH) continue;

    // We are in this track's row — check clips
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

    for (let clipIdx = 0; clipIdx < clips.length; clipIdx++) {
      const clip = clips[clipIdx];
      const clipStart = clip.start ?? 0;
      const clipEnd = clip.end ?? clipStart + 1;
      const clipX = GUTTER_WIDTH + clipStart * zoom - scrollOffset;
      const clipW = Math.max((clipEnd - clipStart) * zoom, 2);

      if (mouseX < clipX || mouseX > clipX + clipW) continue;

      // Determine zone
      const distFromLeft = mouseX - clipX;
      const distFromRight = (clipX + clipW) - mouseX;

      let zone = 'body';
      if (distFromLeft <= TRIM_ZONE_PX) {
        zone = 'trimLeft';
      } else if (distFromRight <= TRIM_ZONE_PX) {
        zone = 'trimRight';
      } else if (clip.volume_keyframes && clip.volume_keyframes.length > 0) {
        // Check if near a volume keyframe handle
        const clipDuration = clipEnd - clipStart;
        for (const kf of clip.volume_keyframes) {
          const kfTime = kf.time ?? 0;
          const kfX = clipX + (kfTime / clipDuration) * clipW;
          if (Math.abs(mouseX - kfX) <= 6) {
            zone = 'volumeKeyframe';
            break;
          }
        }
      }

      return {
        trackKey: track.key,
        trackIndex: trackIdx,
        clip,
        clipIndex: clipIdx,
        zone,
      };
    }

    // Mouse is in this track row but didn't hit any clip
    return null;
  }

  return null;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * useTimelineInteractions
 *
 * Attaches mouse-based interactions (drag, trim, split, playhead seek,
 * selection, snapping) to a timeline canvas element.
 *
 * @param {object} params
 * @param {React.RefObject}  params.canvasRef
 * @param {object}           params.edlState       — EDL state from TimelineContext
 * @param {function}         params.dispatch        — dispatch from TimelineContext
 * @param {number}           params.zoom            — px per second
 * @param {number}           params.scrollOffset    — horizontal scroll in px
 * @param {number}           params.playheadPosition — in seconds
 * @param {string}           params.activeTool      — 'select' | 'blade'
 * @param {function}         params.setScrollOffset — setter for scrollOffset state
 * @param {function}         params.setUiState      — setUiState from TimelineContext
 */
export function useTimelineInteractions({
  canvasRef,
  edlState,
  dispatch,
  zoom,
  scrollOffset,
  playheadPosition,
  activeTool,
  setScrollOffset,
  setUiState,
}) {
  // ── Drag / trim state (mutable ref — no re-render needed) ──────────────────
  const interactionRef = useRef({
    mode: null,           // null | 'playheadDrag' | 'clipDrag' | 'trimLeft' | 'trimRight'
    startX: 0,            // mousedown X in canvas coords
    startY: 0,
    originalClip: null,   // snapshot of clip at drag start
    hitResult: null,      // the hitTest result at drag start
    didDrag: false,       // distinguish click from drag
  });

  // Keep latest values accessible inside event handlers without stale closures
  const stateRef = useRef({});
  stateRef.current = { edlState, zoom, scrollOffset, playheadPosition, activeTool };

  // ── Cursor helper ──────────────────────────────────────────────────────────
  const setCursor = useCallback((cursor) => {
    const canvas = canvasRef.current;
    if (canvas) canvas.style.cursor = cursor;
  }, [canvasRef]);

  // ── Resolve cursor for a given mouse position (no interaction active) ──────
  const resolveCursor = useCallback((mouseX, mouseY) => {
    const { edlState: eds, zoom: z, scrollOffset: so, activeTool: tool } = stateRef.current;

    if (tool === 'blade') return 'crosshair';

    if (mouseY < RULER_HEIGHT && mouseX >= GUTTER_WIDTH) return 'col-resize';

    const hit = hitTest(mouseX, mouseY, eds, z, so);
    if (!hit) return 'default';
    if (hit.zone === 'trimLeft' || hit.zone === 'trimRight') return 'ew-resize';
    return 'grab';
  }, []);

  // ── Convert canvas X to timeline time ─────────────────────────────────────
  function xToTime(canvasX) {
    const { zoom: z, scrollOffset: so } = stateRef.current;
    return Math.max(0, (canvasX - GUTTER_WIDTH + so) / z);
  }

  // ── Find the track+index for a clip by id ─────────────────────────────────
  function findClipLocation(clipId) {
    const { edlState: eds } = stateRef.current;
    for (const track of TRACK_ORDER) {
      if (track.key === 'subtitle') continue;
      const edlKey = TRACK_KEY_TO_EDL[track.key];
      const clips = eds.tracks?.[edlKey] || [];
      const idx = clips.findIndex((c) => c.id === clipId);
      if (idx !== -1) return { trackKey: track.key, edlKey, clip: clips[idx], clipIndex: idx };
    }
    return null;
  }

  // ── Event Handlers ─────────────────────────────────────────────────────────

  const handleMouseDown = useCallback((e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const state = stateRef.current;
    const ia = interactionRef.current;

    ia.startX = mouseX;
    ia.startY = mouseY;
    ia.didDrag = false;

    // ── Ruler click → playhead seek/drag ────────────────────────────────────
    if (mouseY < RULER_HEIGHT && mouseX >= GUTTER_WIDTH) {
      const seconds = xToTime(mouseX);
      setUiState({ playheadPosition: seconds });
      ia.mode = 'playheadDrag';
      setCursor('col-resize');
      e.preventDefault();
      return;
    }

    const hit = hitTest(mouseX, mouseY, state.edlState, state.zoom, state.scrollOffset);

    // ── Blade tool → split clip ──────────────────────────────────────────────
    if (state.activeTool === 'blade' && hit) {
      const clickTime = xToTime(mouseX);
      const clip = hit.clip;

      // Only split if click is strictly inside the clip (not at edges)
      if (clickTime > (clip.start ?? 0) && clickTime < (clip.end ?? 0)) {
        // Create two new clips from the split
        const leftClip = {
          ...clip,
          id: `${clip.id}_L_${Date.now()}`,
          end: clickTime,
        };
        const rightClip = {
          ...clip,
          id: `${clip.id}_R_${Date.now()}`,
          start: clickTime,
        };

        // Remove original and add two new clips
        if (hit.trackKey !== 'subtitle') {
          dispatch({ type: 'REMOVE_CLIP', payload: { track: hit.trackKey, clipId: clip.id } });
          dispatch({ type: 'ADD_CLIP', payload: { track: hit.trackKey, clip: leftClip } });
          dispatch({ type: 'ADD_CLIP', payload: { track: hit.trackKey, clip: rightClip } });
        }
      }
      return;
    }

    if (!hit) {
      ia.mode = null;
      return;
    }

    // Store a deep copy of the clip at drag start
    ia.originalClip = { ...hit.clip };
    ia.hitResult = hit;

    if (hit.zone === 'trimLeft') {
      ia.mode = 'trimLeft';
      setCursor('ew-resize');
    } else if (hit.zone === 'trimRight') {
      ia.mode = 'trimRight';
      setCursor('ew-resize');
    } else if (hit.zone === 'body') {
      ia.mode = 'clipDrag';
      setCursor('grabbing');
    }

    e.preventDefault();
  }, [canvasRef, dispatch, setCursor, setUiState]);

  const handleMouseMove = useCallback((e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const state = stateRef.current;
    const ia = interactionRef.current;

    // ── No active interaction → update cursor ────────────────────────────────
    if (!ia.mode) {
      setCursor(resolveCursor(mouseX, mouseY));
      return;
    }

    const dx = mouseX - ia.startX;
    if (Math.abs(dx) > 2) ia.didDrag = true;

    const dtSec = dx / state.zoom; // time delta in seconds

    // ── Playhead drag ────────────────────────────────────────────────────────
    if (ia.mode === 'playheadDrag') {
      if (mouseY < RULER_HEIGHT || ia.didDrag) {
        const seconds = xToTime(mouseX);
        setUiState({ playheadPosition: Math.max(0, seconds) });
      }
      return;
    }

    const clip = ia.originalClip;
    if (!clip) return;

    const snapPoints = collectSnapPoints(state.edlState, clip.id, state.playheadPosition);
    const duration = (clip.end ?? 0) - (clip.start ?? 0);

    // ── Clip drag ────────────────────────────────────────────────────────────
    if (ia.mode === 'clipDrag') {
      let newStart = Math.max(0, (clip.start ?? 0) + dtSec);
      newStart = snap(newStart, snapPoints, state.zoom);
      const newEnd = newStart + duration;
      dispatch({ type: 'MOVE_CLIP', payload: { clipId: clip.id, start: newStart, end: newEnd } });
      setCursor('grabbing');
      return;
    }

    // ── Trim left ────────────────────────────────────────────────────────────
    if (ia.mode === 'trimLeft') {
      let newStart = Math.max(0, (clip.start ?? 0) + dtSec);
      newStart = snap(newStart, snapPoints, state.zoom);
      // Don't allow start to exceed end
      newStart = Math.min(newStart, (clip.end ?? 0) - 0.1);
      dispatch({
        type: 'MOVE_CLIP',
        payload: { clipId: clip.id, start: newStart, end: clip.end ?? 0 },
      });
      setCursor('ew-resize');
      return;
    }

    // ── Trim right ───────────────────────────────────────────────────────────
    if (ia.mode === 'trimRight') {
      let newEnd = Math.max(0, (clip.end ?? 0) + dtSec);
      newEnd = snap(newEnd, snapPoints, state.zoom);
      // Don't allow end to be before start
      newEnd = Math.max(newEnd, (clip.start ?? 0) + 0.1);
      dispatch({
        type: 'MOVE_CLIP',
        payload: { clipId: clip.id, start: clip.start ?? 0, end: newEnd },
      });
      setCursor('ew-resize');
      return;
    }
  }, [canvasRef, dispatch, resolveCursor, setCursor, setUiState]);

  const handleMouseUp = useCallback((e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const ia = interactionRef.current;

    // ── Click (no meaningful drag) → selection ───────────────────────────────
    if (!ia.didDrag && ia.mode !== 'playheadDrag') {
      const state = stateRef.current;
      const hit = hitTest(mouseX, mouseY, state.edlState, state.zoom, state.scrollOffset);
      if (hit && state.activeTool === 'select') {
        dispatch({ type: 'SET_SELECTED', payload: { clipId: hit.clip.id, track: hit.trackKey } });
        setUiState({ selectedClipId: hit.clip.id, selectedTrack: hit.trackKey });
      } else if (!hit && mouseY >= RULER_HEIGHT) {
        dispatch({ type: 'SET_SELECTED', payload: { clipId: null, track: null } });
        setUiState({ selectedClipId: null, selectedTrack: null });
      }
    }

    // Clear interaction state
    ia.mode = null;
    ia.originalClip = null;
    ia.hitResult = null;
    ia.didDrag = false;

    // Restore cursor
    setCursor(resolveCursor(mouseX, mouseY));
  }, [canvasRef, dispatch, resolveCursor, setCursor, setUiState]);

  const handleMouseLeave = useCallback(() => {
    const ia = interactionRef.current;
    // If dragging, don't interrupt — the user may re-enter
    // Only reset cursor when not actively dragging
    if (!ia.mode) {
      setCursor('default');
    }
  }, [setCursor]);

  // ── Register / deregister event listeners ─────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    canvas.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      canvas.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [handleMouseDown, handleMouseMove, handleMouseUp, handleMouseLeave, canvasRef]);

  return { handleMouseDown, handleMouseMove, handleMouseUp, handleMouseLeave };
}
