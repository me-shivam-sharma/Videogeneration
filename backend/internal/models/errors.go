package models

import "fmt"

type AppError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Status  int    `json:"status"`
}

func (e *AppError) Error() string {
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

func NewNotFoundError(resource string) *AppError {
	return &AppError{Code: "NOT_FOUND", Message: fmt.Sprintf("%s not found", resource), Status: 404}
}

func NewValidationError(code, message string) *AppError {
	return &AppError{Code: code, Message: message, Status: 422}
}

func NewBadRequestError(message string) *AppError {
	return &AppError{Code: "BAD_REQUEST", Message: message, Status: 400}
}

func NewUpstreamError(service, message string) *AppError {
	return &AppError{Code: fmt.Sprintf("%s_ERROR", service), Message: message, Status: 502}
}

func NewRateLimitError() *AppError {
	return &AppError{Code: "RATE_LIMITED", Message: "Generation queue is full, try again later", Status: 429}
}
