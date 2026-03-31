package api

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

func parseUUID(r *http.Request, param string) (uuid.UUID, *models.AppError) {
	raw := chi.URLParam(r, param)
	id, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, models.NewBadRequestError("invalid UUID: " + param)
	}
	return id, nil
}

func decodeJSON(r *http.Request, dst interface{}) *models.AppError {
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		return models.NewBadRequestError("invalid JSON body")
	}
	return nil
}

func handleError(w http.ResponseWriter, err error) {
	if appErr, ok := err.(*models.AppError); ok {
		response.Error(w, appErr)
		return
	}
	response.Error(w, &models.AppError{Code: "INTERNAL", Message: err.Error(), Status: 500})
}
