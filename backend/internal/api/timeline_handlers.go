package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

// buildDefaultEDL constructs a default EDL JSON from scenes and audio tracks.
func buildDefaultEDL(scenes []models.Scene, tracks []models.AudioTrack) (json.RawMessage, error) {
	type transition struct {
		Type     string `json:"type"`
		Duration int    `json:"duration"`
	}
	type videoClip struct {
		SceneID    string     `json:"scene_id"`
		Start      int        `json:"start"`
		End        int        `json:"end"`
		TrimIn     int        `json:"trim_in"`
		TrimOut    int        `json:"trim_out"`
		Transition transition `json:"transition"`
	}
	type volumeKeyframe struct {
		Time  int     `json:"time"`
		Value float64 `json:"value"`
	}
	type audioVeoClip struct {
		SceneID         string           `json:"scene_id"`
		Start           int              `json:"start"`
		End             int              `json:"end"`
		VolumeKeyframes []volumeKeyframe `json:"volume_keyframes"`
	}
	type subtitles struct {
		Enabled bool        `json:"enabled"`
		BurnIn  bool        `json:"burn_in"`
		Entries interface{} `json:"entries"`
	}
	type exportSettings struct {
		Format      string `json:"format"`
		Resolution  string `json:"resolution"`
		AspectRatio string `json:"aspect_ratio"`
		FrameRate   int    `json:"frame_rate"`
		Quality     int    `json:"quality"`
	}
	type edlTracks struct {
		Video          []videoClip    `json:"video"`
		AudioVeo       []audioVeoClip `json:"audio_veo"`
		AudioMusic     []interface{}  `json:"audio_music"`
		AudioVoiceover []interface{}  `json:"audio_voiceover"`
		AudioSFX       []interface{}  `json:"audio_sfx"`
	}
	type edl struct {
		Tracks         edlTracks      `json:"tracks"`
		Subtitles      subtitles      `json:"subtitles"`
		Color          []interface{}  `json:"color"`
		ExportSettings exportSettings `json:"export_settings"`
	}

	videoClips := make([]videoClip, 0, len(scenes))
	audioVeoClips := make([]audioVeoClip, 0, len(scenes))
	cursor := 0
	for _, s := range scenes {
		dur := s.DurationEstimate
		end := cursor + dur
		videoClips = append(videoClips, videoClip{
			SceneID: s.ID.String(),
			Start:   cursor,
			End:     end,
			TrimIn:  0,
			TrimOut: 0,
			Transition: transition{
				Type:     "cut",
				Duration: 0,
			},
		})
		audioVeoClips = append(audioVeoClips, audioVeoClip{
			SceneID: s.ID.String(),
			Start:   cursor,
			End:     end,
			VolumeKeyframes: []volumeKeyframe{
				{Time: 0, Value: 1.0},
			},
		})
		cursor = end
	}

	edlData := edl{
		Tracks: edlTracks{
			Video:          videoClips,
			AudioVeo:       audioVeoClips,
			AudioMusic:     []interface{}{},
			AudioVoiceover: []interface{}{},
			AudioSFX:       []interface{}{},
		},
		Subtitles: subtitles{
			Enabled: false,
			BurnIn:  false,
			Entries: []interface{}{},
		},
		Color: []interface{}{},
		ExportSettings: exportSettings{
			Format:      "mp4",
			Resolution:  "1080p",
			AspectRatio: "16:9",
			FrameRate:   24,
			Quality:     18,
		},
	}

	return json.Marshal(edlData)
}

// GetTimeline returns the latest timeline state, generating a default EDL if none exists.
func (h *Handlers) GetTimeline(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project id"))
		return
	}

	state, err := h.Timelines.GetLatest(r.Context(), projectID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	if errors.Is(err, pgx.ErrNoRows) {
		// Generate default EDL from project data.
		scenes, err := h.Scenes.ListByProject(r.Context(), projectID)
		if err != nil {
			response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
			return
		}
		audioTracks, err := h.Audio.ListByProject(r.Context(), projectID)
		if err != nil {
			response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
			return
		}

		edlJSON, err := buildDefaultEDL(scenes, audioTracks)
		if err != nil {
			response.Error(w, &models.AppError{Code: "EDL_BUILD_ERROR", Message: err.Error(), Status: 500})
			return
		}

		newState := &models.TimelineState{
			ProjectID: projectID,
			State:     edlJSON,
		}
		if err := h.Timelines.Create(r.Context(), newState); err != nil {
			response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
			return
		}
		state = newState
	}

	response.JSON(w, http.StatusOK, state)
}

// SaveTimeline creates a new timeline state version from the request body.
func (h *Handlers) SaveTimeline(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project id"))
		return
	}

	var stateJSON json.RawMessage
	if err := json.NewDecoder(r.Body).Decode(&stateJSON); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}

	newState := &models.TimelineState{
		ProjectID: projectID,
		State:     stateJSON,
	}
	if err := h.Timelines.Create(r.Context(), newState); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	response.JSON(w, http.StatusOK, newState)
}

// ListTimelineVersions returns all timeline versions without the state payload.
func (h *Handlers) ListTimelineVersions(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project id"))
		return
	}

	versions, err := h.Timelines.ListVersions(r.Context(), projectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if versions == nil {
		versions = []models.TimelineState{}
	}

	response.JSON(w, http.StatusOK, versions)
}

// GetTimelineVersion returns a specific version of the timeline state.
func (h *Handlers) GetTimelineVersion(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project id"))
		return
	}

	versionStr := chi.URLParam(r, "version")
	version, err := strconv.Atoi(versionStr)
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid version number"))
		return
	}

	state, err := h.Timelines.GetByVersion(r.Context(), projectID, version)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, &models.AppError{Code: "NOT_FOUND", Message: "timeline version not found", Status: 404})
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	response.JSON(w, http.StatusOK, state)
}

// ExportEDL returns the latest timeline state as a downloadable JSON file.
func (h *Handlers) ExportEDL(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project id"))
		return
	}

	state, err := h.Timelines.GetLatest(r.Context(), projectID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, &models.AppError{Code: "NOT_FOUND", Message: "no timeline state found", Status: 404})
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="project-%s-edl.json"`, projectID))
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write(state.State) //nolint:errcheck
}

// ImportEDL saves a raw EDL JSON body as a new timeline version.
func (h *Handlers) ImportEDL(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project id"))
		return
	}

	var stateJSON json.RawMessage
	if err := json.NewDecoder(r.Body).Decode(&stateJSON); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}

	newState := &models.TimelineState{
		ProjectID: projectID,
		State:     stateJSON,
	}
	if err := h.Timelines.Create(r.Context(), newState); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	response.JSON(w, http.StatusOK, newState)
}
