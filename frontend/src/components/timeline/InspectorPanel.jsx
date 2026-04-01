import { useCallback, useMemo } from 'react';
import { useTimeline } from './TimelineContext';

// ─── Small layout helpers ─────────────────────────────────────────────────────

function SectionHeader({ label }) {
  return (
    <h3 className="text-gray-400 text-xs uppercase tracking-wide font-semibold mb-2 mt-4 first:mt-0">
      {label}
    </h3>
  );
}

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-2">
      <label className="text-xs text-gray-400 shrink-0 w-28">{label}</label>
      <div className="flex-1">{children}</div>
    </div>
  );
}

const inputCls =
  'w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs text-gray-200 focus:outline-none focus:border-blue-500';

const selectCls =
  'w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs text-gray-200 focus:outline-none focus:border-blue-500 cursor-pointer';

function NumberInput({ value, onChange, step = 0.01, min, max }) {
  return (
    <input
      type="number"
      className={inputCls}
      value={value ?? 0}
      step={step}
      min={min}
      max={max}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

function RangeInput({ value, onChange, min, max, step = 0.01 }) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="range"
        className="flex-1 accent-blue-500"
        value={value ?? 0}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="text-xs text-gray-400 font-mono w-10 text-right shrink-0">
        {(value ?? 0).toFixed(2)}
      </span>
    </div>
  );
}

// ─── Sub-panels ───────────────────────────────────────────────────────────────

// ── Export Settings (shown when nothing is selected) ──────────────────────────

const FORMAT_OPTIONS   = ['mp4', 'mov', 'webm', 'gif'];
const RES_OPTIONS      = ['720p', '1080p', '1440p', '4K'];
const ASPECT_OPTIONS   = ['16:9', '9:16', '1:1', '4:3', '21:9'];
const FRAMERATE_OPTIONS = [24, 25, 30, 48, 60];
const QUALITY_PRESETS  = [
  { label: 'High (CRF 18)', value: 18 },
  { label: 'Medium (CRF 23)', value: 23 },
  { label: 'Low (CRF 28)', value: 28 },
];

function ExportSettings({ exportSettings, dispatch }) {
  const set = useCallback(
    (key) => (e) => {
      const raw = e.target.value;
      dispatch({
        type: 'SET_EXPORT_SETTINGS',
        payload: { [key]: isNaN(Number(raw)) || raw === '' ? raw : Number(raw) },
      });
    },
    [dispatch]
  );

  return (
    <div>
      <SectionHeader label="Export Settings" />

      <Row label="Format">
        <select className={selectCls} value={exportSettings.format} onChange={set('format')}>
          {FORMAT_OPTIONS.map((f) => (
            <option key={f} value={f}>{f.toUpperCase()}</option>
          ))}
        </select>
      </Row>

      <Row label="Resolution">
        <select className={selectCls} value={exportSettings.resolution} onChange={set('resolution')}>
          {RES_OPTIONS.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </Row>

      <Row label="Aspect Ratio">
        <select className={selectCls} value={exportSettings.aspect_ratio} onChange={set('aspect_ratio')}>
          {ASPECT_OPTIONS.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </Row>

      <Row label="Frame Rate">
        <select className={selectCls} value={exportSettings.frame_rate} onChange={set('frame_rate')}>
          {FRAMERATE_OPTIONS.map((fps) => (
            <option key={fps} value={fps}>{fps} fps</option>
          ))}
        </select>
      </Row>

      <Row label="Quality">
        <select className={selectCls} value={exportSettings.quality} onChange={set('quality')}>
          {QUALITY_PRESETS.map((q) => (
            <option key={q.value} value={q.value}>{q.label}</option>
          ))}
        </select>
      </Row>
    </div>
  );
}

// ── Video Clip Inspector ───────────────────────────────────────────────────────

const TRANSITION_TYPES = [
  'cut', 'fade', 'dissolve',
  'wipe_left', 'wipe_right',
  'slide_left', 'slide_right',
  'circle_open', 'circle_close',
];

function VideoClipInspector({ clip, colorEntry, uploadedLuts, dispatch }) {
  const transition = clip.transition || { type: 'cut', duration: 0 };

  // Clip trim
  const setTrim = useCallback(
    (field) => (val) => {
      dispatch({ type: 'TRIM_CLIP', payload: { clipId: clip.id, trimIn: field === 'trim_in' ? val : (clip.trim_in ?? 0), trimOut: field === 'trim_out' ? val : (clip.trim_out ?? 0) } });
    },
    [clip, dispatch]
  );

  // Transition
  const setTransitionType = useCallback(
    (e) => dispatch({ type: 'SET_TRANSITION', payload: { clipId: clip.id, transition: { ...transition, type: e.target.value } } }),
    [clip.id, transition, dispatch]
  );
  const setTransitionDuration = useCallback(
    (val) => dispatch({ type: 'SET_TRANSITION', payload: { clipId: clip.id, transition: { ...transition, duration: val } } }),
    [clip.id, transition, dispatch]
  );

  // Color grading — colorEntry is the relevant entry in edlState.color[]
  const color = colorEntry || { brightness: 0, contrast: 1, saturation: 1, temperature: 0, lut: '' };
  const setColor = useCallback(
    (field) => (val) => {
      // Merge with all existing color entries, upsert by clip id
      dispatch({
        type: 'SET_COLOR',
        payload: updateColorEntry(colorEntry, clip.id, field, val),
      });
    },
    [colorEntry, clip.id, dispatch]
  );
  const setLut = useCallback(
    (e) => setColor('lut')(e.target.value),
    [setColor]
  );

  return (
    <div>
      <SectionHeader label="Clip Properties" />
      <Row label="Trim In (s)">
        <NumberInput value={clip.trim_in ?? 0} onChange={setTrim('trim_in')} min={0} />
      </Row>
      <Row label="Trim Out (s)">
        <NumberInput value={clip.trim_out ?? 0} onChange={setTrim('trim_out')} min={0} />
      </Row>

      <SectionHeader label="Transition" />
      <Row label="Type">
        <select className={selectCls} value={transition.type} onChange={setTransitionType}>
          {TRANSITION_TYPES.map((t) => (
            <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </Row>
      <Row label="Duration (s)">
        <NumberInput value={transition.duration ?? 0} onChange={setTransitionDuration} min={0} max={10} step={0.1} />
      </Row>

      <SectionHeader label="Color Grading" />
      <Row label="Brightness">
        <RangeInput value={color.brightness} onChange={setColor('brightness')} min={-1} max={1} />
      </Row>
      <Row label="Contrast">
        <RangeInput value={color.contrast} onChange={setColor('contrast')} min={0} max={2} />
      </Row>
      <Row label="Saturation">
        <RangeInput value={color.saturation} onChange={setColor('saturation')} min={0} max={3} />
      </Row>
      <Row label="Temperature">
        <RangeInput value={color.temperature} onChange={setColor('temperature')} min={-1} max={1} />
      </Row>
      <Row label="LUT">
        <select className={selectCls} value={color.lut || ''} onChange={setLut}>
          <option value="">None</option>
          {(uploadedLuts || []).map((lut) => (
            <option key={lut} value={lut}>{lut}</option>
          ))}
        </select>
      </Row>
    </div>
  );
}

/** Upsert a color entry by clipId in the color array. */
function updateColorEntry(existingEntry, clipId, field, val) {
  // The SET_COLOR action replaces the entire color array in the reducer.
  // We only have the existing entry for this clip here, so we build a
  // minimal array update — callers pass the full array via colorArrayRef.
  return existingEntry
    ? { ...existingEntry, [field]: val }
    : { clip_id: clipId, brightness: 0, contrast: 1, saturation: 1, temperature: 0, lut: '', [field]: val };
}

// ── Audio Clip Inspector ───────────────────────────────────────────────────────

function AudioClipInspector({ clip, dispatch }) {
  const update = useCallback(
    (field) => (val) =>
      dispatch({ type: 'UPDATE_CLIP', payload: { clipId: clip.id, changes: { [field]: val } } }),
    [clip.id, dispatch]
  );

  return (
    <div>
      <SectionHeader label="Audio Properties" />
      <Row label="Volume">
        <RangeInput value={clip.volume ?? 1} onChange={update('volume')} min={0} max={2} />
      </Row>
      <Row label="Fade In (s)">
        <NumberInput value={clip.fade_in ?? 0} onChange={update('fade_in')} min={0} step={0.1} />
      </Row>
      <Row label="Fade Out (s)">
        <NumberInput value={clip.fade_out ?? 0} onChange={update('fade_out')} min={0} step={0.1} />
      </Row>
      <Row label="Start Time (s)">
        <NumberInput value={clip.start ?? 0} onChange={update('start')} min={0} step={0.1} />
      </Row>
    </div>
  );
}

// ── Subtitle Entry Inspector ───────────────────────────────────────────────────

function SubtitleInspector({ entry, index, dispatch }) {
  const update = useCallback(
    (field) => (val) =>
      dispatch({
        type: 'SET_SUBTITLE_ENTRY',
        payload: { index, entry: { ...entry, [field]: val } },
      }),
    [entry, index, dispatch]
  );
  const updateText = useCallback(
    (e) => update('text')(e.target.value),
    [update]
  );

  return (
    <div>
      <SectionHeader label="Subtitle" />
      <Row label="Text">
        <textarea
          className={`${inputCls} resize-none h-16`}
          value={entry.text ?? ''}
          onChange={updateText}
        />
      </Row>
      <Row label="Start (s)">
        <NumberInput value={entry.start ?? 0} onChange={update('start')} min={0} step={0.01} />
      </Row>
      <Row label="End (s)">
        <NumberInput value={entry.end ?? 0} onChange={update('end')} min={0} step={0.01} />
      </Row>
    </div>
  );
}

// ─── InspectorPanel ──────────────────────────────────────────────────────────

const AUDIO_TRACKS = new Set(['audio_veo', 'audio_music', 'audio_voiceover', 'audio_sfx']);

export default function InspectorPanel() {
  const {
    edlState,
    dispatch,
    selectedClipId,
    selectedTrack,
  } = useTimeline();

  const { tracks, subtitles, export_settings, color } = edlState;

  // Resolve the selected item
  const { clip, clipType, subtitleIndex, subtitleEntry } = useMemo(() => {
    if (!selectedClipId) return {};

    // Check subtitle selection (selectedClipId may be "subtitle-<index>")
    if (selectedClipId.startsWith('subtitle-')) {
      const idx = parseInt(selectedClipId.replace('subtitle-', ''), 10);
      const entry = subtitles.entries[idx];
      return { clipType: 'subtitle', subtitleIndex: idx, subtitleEntry: entry };
    }

    // Video
    if (selectedTrack === 'video' || (!selectedTrack && tracks.video)) {
      const found = tracks.video?.find((c) => c.id === selectedClipId);
      if (found) return { clip: found, clipType: 'video' };
    }

    // Audio (check all audio tracks)
    for (const key of AUDIO_TRACKS) {
      const found = tracks[key]?.find((c) => c.id === selectedClipId);
      if (found) return { clip: found, clipType: 'audio' };
    }

    // Fallback: search every track
    for (const [, clips] of Object.entries(tracks)) {
      const found = clips.find((c) => c.id === selectedClipId);
      if (found) {
        const type = selectedTrack && AUDIO_TRACKS.has(selectedTrack) ? 'audio' : 'video';
        return { clip: found, clipType: type };
      }
    }

    return {};
  }, [selectedClipId, selectedTrack, tracks, subtitles]);

  // Color entry for video clip
  const colorEntry = useMemo(() => {
    if (clipType !== 'video' || !clip) return null;
    return color.find((c) => c.clip_id === clip.id) || null;
  }, [clip, clipType, color]);

  // Dispatcher for color that updates the full array
  const dispatchColor = useCallback(
    (entry) => {
      const newColor = colorEntry
        ? color.map((c) => (c.clip_id === clip.id ? entry : c))
        : [...color, entry];
      dispatch({ type: 'SET_COLOR', payload: newColor });
    },
    [color, colorEntry, clip, dispatch]
  );

  // Wrap dispatch so VideoClipInspector's SET_COLOR call merges properly
  const wrappedDispatch = useCallback(
    (action) => {
      if (action.type === 'SET_COLOR') {
        // action.payload is the single updated entry object from VideoClipInspector
        dispatchColor(action.payload);
        return;
      }
      dispatch(action);
    },
    [dispatch, dispatchColor]
  );

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col bg-gray-900 h-full overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-700 shrink-0">
        <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
          Inspector
        </span>
        {clip && (
          <span className="ml-2 text-xs text-gray-500 truncate">
            — {clip.id}
          </span>
        )}
      </div>

      {/* Body — scrollable */}
      <div className="flex-1 overflow-y-auto p-3 min-h-0">
        {clipType === 'video' && clip && (
          <VideoClipInspector
            clip={clip}
            colorEntry={colorEntry}
            uploadedLuts={[]}
            dispatch={wrappedDispatch}
          />
        )}

        {clipType === 'audio' && clip && (
          <AudioClipInspector clip={clip} dispatch={wrappedDispatch} />
        )}

        {clipType === 'subtitle' && subtitleEntry && (
          <SubtitleInspector
            entry={subtitleEntry}
            index={subtitleIndex}
            dispatch={wrappedDispatch}
          />
        )}

        {!selectedClipId && (
          <ExportSettings exportSettings={export_settings} dispatch={dispatch} />
        )}
      </div>
    </div>
  );
}
