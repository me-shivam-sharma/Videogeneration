package response_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

func TestJSON(t *testing.T) {
	w := httptest.NewRecorder()
	data := map[string]string{"hello": "world"}

	response.JSON(w, http.StatusOK, data)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
	if w.Header().Get("Content-Type") != "application/json" {
		t.Fatal("expected Content-Type application/json")
	}

	var body response.Envelope
	json.NewDecoder(w.Body).Decode(&body)
	d := body.Data.(map[string]interface{})
	if d["hello"] != "world" {
		t.Fatalf("expected hello=world, got %v", d["hello"])
	}
	if body.Meta.Timestamp == "" {
		t.Fatal("expected timestamp in meta")
	}
}

func TestError(t *testing.T) {
	w := httptest.NewRecorder()
	appErr := &models.AppError{Code: "TEST", Message: "test error", Status: 422}

	response.Error(w, appErr)

	if w.Code != 422 {
		t.Fatalf("expected 422, got %d", w.Code)
	}

	var body response.ErrorEnvelope
	json.NewDecoder(w.Body).Decode(&body)
	if body.Error.Code != "TEST" {
		t.Fatalf("expected code TEST, got %s", body.Error.Code)
	}
}
