package api

import (
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

// ProxyVideo fetches the Veo-generated video (which requires an API key) and
// streams it to the browser so the frontend <video> element can play it.
func (h *Handlers) ProxyVideo(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid generation ID"))
		return
	}

	gen, err := h.Generations.GetByID(r.Context(), id)
	if err != nil {
		response.Error(w, models.NewNotFoundError("generation"))
		return
	}

	if gen.VideoURL == nil || *gen.VideoURL == "" {
		response.Error(w, models.NewNotFoundError("video"))
		return
	}

	// The Veo API URL needs the API key appended for authentication
	videoURL := *gen.VideoURL
	if h.GeminiAPIKey != "" {
		videoURL += "&key=" + h.GeminiAPIKey
	}

	resp, err := http.Get(videoURL)
	if err != nil {
		response.Error(w, models.NewUpstreamError("VEO", "failed to fetch video: "+err.Error()))
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		response.Error(w, models.NewUpstreamError("VEO", "video fetch returned status "+resp.Status))
		return
	}

	// Stream the video to the client
	w.Header().Set("Content-Type", resp.Header.Get("Content-Type"))
	if ct := resp.Header.Get("Content-Length"); ct != "" {
		w.Header().Set("Content-Length", ct)
	}
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	io.Copy(w, resp.Body)
}
