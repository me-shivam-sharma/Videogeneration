package api

import (
	"strings"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/config"
	"github.com/shivamsharma/videogeneration/internal/repository"
)

func NewRouter(cfg *config.Config, pool *pgxpool.Pool) *chi.Mux {
	r := chi.NewRouter()

	r.Use(chimw.Logger)
	r.Use(chimw.Recoverer)
	r.Use(chimw.RequestID)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: strings.Split(cfg.AllowedOrigins, ","),
		AllowedMethods: []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders: []string{"Content-Type", "Authorization"},
		MaxAge:         86400,
	}))

	projectRepo := repository.NewProjectRepo(pool)
	projectH := NewProjectHandler(projectRepo)

	r.Route("/api", func(r chi.Router) {
		r.Post("/projects", projectH.Create)
		r.Get("/projects", projectH.List)
		r.Get("/projects/{id}", projectH.GetByID)
		r.Put("/projects/{id}", projectH.Update)
	})

	return r
}
