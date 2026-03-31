package response

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/shivamsharma/videogeneration/internal/models"
)

type Meta struct {
	Timestamp string `json:"timestamp"`
}

type Envelope struct {
	Data interface{} `json:"data"`
	Meta Meta        `json:"meta"`
}

type ErrorEnvelope struct {
	Error models.AppError `json:"error"`
}

func JSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(Envelope{
		Data: data,
		Meta: Meta{Timestamp: time.Now().UTC().Format(time.RFC3339)},
	})
}

func Error(w http.ResponseWriter, err *models.AppError) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(err.Status)
	json.NewEncoder(w).Encode(ErrorEnvelope{Error: *err})
}

func Created(w http.ResponseWriter, data interface{}) {
	JSON(w, http.StatusCreated, data)
}
