import { createContext, useContext, useReducer, useRef, useCallback, useEffect } from 'react';
import { timelineApi } from '../../services/timelineApi';

// EDL State shape matches the backend EDL JSON structure
const initialState = {
  tracks: {
    video: [],
    audio_veo: [],
    audio_music: [],
    audio_voiceover: [],
    audio_sfx: [],
  },
  subtitles: { enabled: false, burn_in: false, entries: [] },
  color: [],
  export_settings: {
    format: 'mp4',
    resolution: '1080p',
    aspect_ratio: '16:9',
    frame_rate: 24,
    quality: 18,
  },
};

const MAX_UNDO = 100;

// ─── Helpers ────────────────────────────────────────────────────────────────

function updateClipInTrack(clips, clipId, updater) {
  return clips.map((c) => (c.id === clipId ? { ...c, ...updater(c) } : c));
}

function updateClipAcrossTracks(tracks, clipId, updater) {
  const result = {};
  for (const [key, clips] of Object.entries(tracks)) {
    result[key] = updateClipInTrack(clips, clipId, updater);
  }
  return result;
}

// ─── Reducer ────────────────────────────────────────────────────────────────

function edlReducer(state, action) {
  switch (action.type) {
    case 'LOAD_STATE':
      return { ...initialState, ...action.payload };

    case 'ADD_CLIP': {
      const { track, clip } = action.payload;
      return {
        ...state,
        tracks: {
          ...state.tracks,
          [track]: [...(state.tracks[track] || []), clip],
        },
      };
    }

    case 'REMOVE_CLIP': {
      const { track, clipId } = action.payload;
      return {
        ...state,
        tracks: {
          ...state.tracks,
          [track]: (state.tracks[track] || []).filter((c) => c.id !== clipId),
        },
      };
    }

    case 'UPDATE_CLIP': {
      const { clipId, changes } = action.payload;
      return {
        ...state,
        tracks: updateClipAcrossTracks(state.tracks, clipId, () => changes),
      };
    }

    case 'MOVE_CLIP': {
      const { clipId, start, end } = action.payload;
      return {
        ...state,
        tracks: updateClipAcrossTracks(state.tracks, clipId, () => ({ start, end })),
      };
    }

    case 'TRIM_CLIP': {
      const { clipId, trimIn, trimOut } = action.payload;
      return {
        ...state,
        tracks: updateClipAcrossTracks(state.tracks, clipId, () => ({
          trim_in: trimIn,
          trim_out: trimOut,
        })),
      };
    }

    case 'SET_TRANSITION': {
      const { clipId, transition } = action.payload;
      return {
        ...state,
        tracks: updateClipAcrossTracks(state.tracks, clipId, () => ({ transition })),
      };
    }

    case 'UPDATE_VOLUME_KEYFRAME': {
      const { clipId, keyframeIndex, keyframe } = action.payload;
      return {
        ...state,
        tracks: updateClipAcrossTracks(state.tracks, clipId, (clip) => {
          const keyframes = [...(clip.volume_keyframes || [])];
          keyframes[keyframeIndex] = keyframe;
          return { volume_keyframes: keyframes };
        }),
      };
    }

    case 'ADD_VOLUME_KEYFRAME': {
      const { clipId, keyframe } = action.payload;
      return {
        ...state,
        tracks: updateClipAcrossTracks(state.tracks, clipId, (clip) => ({
          volume_keyframes: [...(clip.volume_keyframes || []), keyframe],
        })),
      };
    }

    case 'SET_COLOR':
      return { ...state, color: action.payload };

    case 'SET_EXPORT_SETTINGS':
      return {
        ...state,
        export_settings: { ...state.export_settings, ...action.payload },
      };

    case 'SET_SUBTITLE_ENTRY': {
      const { index, entry } = action.payload;
      const entries = [...state.subtitles.entries];
      if (index === -1) {
        entries.push(entry);
      } else {
        entries[index] = entry;
      }
      return {
        ...state,
        subtitles: { ...state.subtitles, entries },
      };
    }

    default:
      return state;
  }
}

// ─── Context ────────────────────────────────────────────────────────────────

const TimelineContext = createContext(null);

const MUTATIONS = new Set([
  'LOAD_STATE',
  'ADD_CLIP',
  'REMOVE_CLIP',
  'UPDATE_CLIP',
  'MOVE_CLIP',
  'TRIM_CLIP',
  'SET_TRANSITION',
  'UPDATE_VOLUME_KEYFRAME',
  'ADD_VOLUME_KEYFRAME',
  'SET_COLOR',
  'SET_EXPORT_SETTINGS',
  'SET_SUBTITLE_ENTRY',
]);

export function TimelineProvider({ projectId, children }) {
  // ── UI state (selection + playback + zoom) live outside edlReducer so undo
  //    doesn't accidentally revert cursor/zoom positions.
  const [uiState, setUiState] = useReducer(
    (s, patch) => ({ ...s, ...patch }),
    {
      selectedClipId: null,
      selectedTrack: null,
      activeTool: 'select', // 'select' | 'blade'
      playheadPosition: 0,  // seconds
      isPlaying: false,
      zoom: 50,             // pixels per second
    }
  );

  // ── Undo / redo stacks (held in a ref to avoid re-renders)
  const historyRef = useRef({ undoStack: [], redoStack: [] });

  // ── EDL reducer wrapped to capture undo history
  const [edlState, rawDispatch] = useReducer(edlReducer, initialState);
  const edlStateRef = useRef(edlState);
  edlStateRef.current = edlState;

  const dispatch = useCallback((action) => {
    if (action.type === 'UNDO') {
      const { undoStack, redoStack } = historyRef.current;
      if (undoStack.length === 0) return;
      const prev = undoStack.pop();
      redoStack.push(edlStateRef.current);
      rawDispatch({ type: 'LOAD_STATE', payload: prev });
      return;
    }
    if (action.type === 'REDO') {
      const { undoStack, redoStack } = historyRef.current;
      if (redoStack.length === 0) return;
      const next = redoStack.pop();
      undoStack.push(edlStateRef.current);
      rawDispatch({ type: 'LOAD_STATE', payload: next });
      return;
    }

    if (MUTATIONS.has(action.type)) {
      const { undoStack } = historyRef.current;
      undoStack.push(edlStateRef.current);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      // Any new mutation clears the redo stack
      historyRef.current.redoStack = [];
    }

    rawDispatch(action);
  }, []);

  // ── Auto-save: 5-second debounce on EDL state changes
  const saveTimerRef = useRef(null);
  useEffect(() => {
    if (!projectId) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      timelineApi.saveTimeline(projectId, edlState).catch((err) => {
        console.warn('[TimelineContext] auto-save failed:', err.message);
      });
    }, 5000);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [edlState, projectId]);

  const value = {
    // EDL state
    edlState,
    dispatch,
    // UI / playback state
    ...uiState,
    setUiState,
    // Convenience undo/redo helpers
    undo: useCallback(() => dispatch({ type: 'UNDO' }), [dispatch]),
    redo: useCallback(() => dispatch({ type: 'REDO' }), [dispatch]),
    canUndo: historyRef.current.undoStack.length > 0,
    canRedo: historyRef.current.redoStack.length > 0,
  };

  return <TimelineContext.Provider value={value}>{children}</TimelineContext.Provider>;
}

export function useTimeline() {
  const ctx = useContext(TimelineContext);
  if (!ctx) throw new Error('useTimeline must be used within TimelineProvider');
  return ctx;
}
