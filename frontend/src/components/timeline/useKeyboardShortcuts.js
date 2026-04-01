import { useEffect } from 'react';
import { useTimeline } from './TimelineContext';
import { timelineApi } from '../../services/timelineApi';

const FPS = 24;

/**
 * useKeyboardShortcuts
 *
 * Registers global keydown listeners for NLE-style keyboard shortcuts.
 * Must be used within a TimelineProvider.
 *
 * Shortcuts:
 *   Space            — toggle play/pause
 *   J                — reverse playback (or increase reverse speed)
 *   K                — pause
 *   L                — forward playback (or increase forward speed)
 *   C                — toggle blade tool
 *   V                — select tool
 *   Delete/Backspace — remove selected clip
 *   ArrowLeft        — step back 1 frame
 *   ArrowRight       — step forward 1 frame
 *   Shift+ArrowLeft  — jump to previous clip boundary
 *   Shift+ArrowRight — jump to next clip boundary
 *   Ctrl/Cmd+Z       — undo
 *   Ctrl/Cmd+Shift+Z — redo
 *   Ctrl/Cmd+S       — save timeline
 */
export function useKeyboardShortcuts(projectId) {
  const {
    edlState,
    dispatch,
    playheadPosition,
    isPlaying,
    activeTool,
    selectedClipId,
    selectedTrack,
    setUiState,
    undo,
    redo,
  } = useTimeline();

  useEffect(() => {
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

    function computeDuration(tracks) {
      let max = 0;
      for (const clips of Object.values(tracks)) {
        for (const clip of clips) {
          if (typeof clip.end === 'number' && clip.end > max) max = clip.end;
        }
      }
      return max;
    }

    function onKeyDown(e) {
      // Don't fire when the user is typing in an input or textarea
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.activeElement?.isContentEditable) return;

      const isCtrl = e.ctrlKey || e.metaKey;

      // ── Ctrl/Cmd combos ──────────────────────────────────────────────────
      if (isCtrl) {
        if (e.key === 'z' || e.key === 'Z') {
          e.preventDefault();
          if (e.shiftKey) {
            redo();
          } else {
            undo();
          }
          return;
        }
        if (e.key === 's' || e.key === 'S') {
          e.preventDefault();
          if (projectId) {
            timelineApi.saveTimeline(projectId, edlState).catch((err) => {
              console.warn('[KeyboardShortcuts] save failed:', err.message);
            });
          }
          return;
        }
        // Let other Ctrl combos pass through
        return;
      }

      switch (e.key) {
        // ── Transport ──────────────────────────────────────────────────────
        case ' ': {
          e.preventDefault();
          setUiState({ isPlaying: !isPlaying });
          break;
        }

        case 'j':
        case 'J': {
          e.preventDefault();
          // Pause first; full JKL shuttle would require playback-rate state.
          // For now: jump backward to previous boundary (reverse skip).
          const boundaries = collectBoundaries(edlState.tracks);
          const prev = boundaries.filter((b) => b < playheadPosition - 0.001);
          setUiState({
            playheadPosition: prev.length > 0 ? prev[prev.length - 1] : 0,
            isPlaying: false,
          });
          break;
        }

        case 'k':
        case 'K': {
          e.preventDefault();
          setUiState({ isPlaying: false });
          break;
        }

        case 'l':
        case 'L': {
          e.preventDefault();
          // Skip forward to next boundary.
          const boundaries = collectBoundaries(edlState.tracks);
          const next = boundaries.filter((b) => b > playheadPosition + 0.001);
          if (next.length > 0) {
            setUiState({ playheadPosition: next[0], isPlaying: false });
          }
          break;
        }

        // ── Tools ──────────────────────────────────────────────────────────
        case 'c':
        case 'C': {
          e.preventDefault();
          setUiState({ activeTool: activeTool === 'blade' ? 'select' : 'blade' });
          break;
        }

        case 'v':
        case 'V': {
          e.preventDefault();
          setUiState({ activeTool: 'select' });
          break;
        }

        // ── Edit ───────────────────────────────────────────────────────────
        case 'Delete':
        case 'Backspace': {
          if (selectedClipId && selectedTrack) {
            e.preventDefault();
            dispatch({ type: 'REMOVE_CLIP', payload: { track: selectedTrack, clipId: selectedClipId } });
            setUiState({ selectedClipId: null, selectedTrack: null });
          }
          break;
        }

        // ── Frame step & boundary jump ─────────────────────────────────────
        case 'ArrowLeft': {
          e.preventDefault();
          if (e.shiftKey) {
            // Jump to previous clip boundary
            const boundaries = collectBoundaries(edlState.tracks);
            const prev = boundaries.filter((b) => b < playheadPosition - 0.001);
            setUiState({
              playheadPosition: prev.length > 0 ? prev[prev.length - 1] : 0,
              isPlaying: false,
            });
          } else {
            setUiState({
              playheadPosition: Math.max(0, playheadPosition - 1 / FPS),
              isPlaying: false,
            });
          }
          break;
        }

        case 'ArrowRight': {
          e.preventDefault();
          if (e.shiftKey) {
            // Jump to next clip boundary
            const boundaries = collectBoundaries(edlState.tracks);
            const next = boundaries.filter((b) => b > playheadPosition + 0.001);
            if (next.length > 0) {
              setUiState({ playheadPosition: next[0], isPlaying: false });
            }
          } else {
            const maxT = computeDuration(edlState.tracks) || Infinity;
            setUiState({
              playheadPosition: Math.min(maxT, playheadPosition + 1 / FPS),
              isPlaying: false,
            });
          }
          break;
        }

        default:
          break;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    edlState,
    dispatch,
    playheadPosition,
    isPlaying,
    activeTool,
    selectedClipId,
    selectedTrack,
    setUiState,
    undo,
    redo,
    projectId,
  ]);
}
