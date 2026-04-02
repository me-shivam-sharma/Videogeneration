package api

import (
	"encoding/json"
	"log"
	"net/http"

	"github.com/shivamsharma/videogeneration/internal/services"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

func maskKey(key string) string {
	if len(key) <= 6 {
		return ""
	}
	return "..." + key[len(key)-6:]
}

type settingsResponse struct {
	LLMProvider          string `json:"llm_provider"`
	GeminiAPIKeyHint     string `json:"gemini_api_key_hint"`
	OpenRouterAPIKeyHint string `json:"openrouter_api_key_hint"`
	OpenRouterModel      string `json:"openrouter_model"`
	VeoAPIKeyHint        string `json:"veo_api_key_hint"`
}

func (h *Handlers) GetSettings(w http.ResponseWriter, r *http.Request) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	resp := settingsResponse{
		LLMProvider:          h.LLMProvider,
		GeminiAPIKeyHint:     maskKey(h.GeminiAPIKey),
		OpenRouterAPIKeyHint: maskKey(h.OpenRouterAPIKey),
		OpenRouterModel:      h.OpenRouterModel,
		VeoAPIKeyHint:        maskKey(h.VeoAPIKey),
	}
	response.JSON(w, http.StatusOK, resp)
}

type updateSettingsReq struct {
	LLMProvider      string `json:"llm_provider"`
	GeminiAPIKey     string `json:"gemini_api_key"`
	OpenRouterAPIKey string `json:"openrouter_api_key"`
	OpenRouterModel  string `json:"openrouter_model"`
	VeoAPIKey        string `json:"veo_api_key"`
}

func (h *Handlers) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	var req updateSettingsReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	h.mu.Lock()
	defer h.mu.Unlock()

	// Update LLM provider
	if req.LLMProvider != "" {
		h.LLMProvider = req.LLMProvider
	}
	if req.GeminiAPIKey != "" {
		h.GeminiAPIKey = req.GeminiAPIKey
	}
	if req.OpenRouterAPIKey != "" {
		h.OpenRouterAPIKey = req.OpenRouterAPIKey
	}
	if req.OpenRouterModel != "" {
		h.OpenRouterModel = req.OpenRouterModel
	}
	if req.VeoAPIKey != "" {
		h.VeoAPIKey = req.VeoAPIKey
	}

	// Hot-swap AI provider
	switch h.LLMProvider {
	case "openrouter":
		if h.OpenRouterAPIKey != "" {
			model := h.OpenRouterModel
			if model == "" {
				model = "anthropic/claude-3.5-sonnet"
			}
			svc, err := services.NewOpenRouterService(h.OpenRouterAPIKey, model)
			if err != nil {
				log.Printf("Settings: failed to create OpenRouter service: %v", err)
				http.Error(w, "failed to initialize OpenRouter: "+err.Error(), http.StatusBadRequest)
				return
			}
			h.AI = svc
			log.Printf("Settings: switched LLM to OpenRouter (model=%s, key=...%s)", model, maskKey(h.OpenRouterAPIKey))
		}
	default:
		h.LLMProvider = "gemini"
		if h.GeminiAPIKey != "" {
			svc, err := services.NewGeminiService(h.GeminiAPIKey)
			if err != nil {
				log.Printf("Settings: failed to create Gemini service: %v", err)
				http.Error(w, "failed to initialize Gemini: "+err.Error(), http.StatusBadRequest)
				return
			}
			h.AI = svc
			log.Printf("Settings: switched LLM to Gemini (key=...%s)", maskKey(h.GeminiAPIKey))
		}
	}

	// Hot-swap Veo service (uses its own key, independent of LLM key)
	veoKey := h.VeoAPIKey
	if veoKey == "" {
		veoKey = h.GeminiAPIKey // fallback: use Gemini key for Veo if no separate key
	}
	if veoKey != "" {
		veo, err := services.NewVeoService(veoKey, h.Generations)
		if err != nil {
			log.Printf("Settings: failed to create Veo service: %v", err)
			http.Error(w, "failed to initialize Veo: "+err.Error(), http.StatusBadRequest)
			return
		}
		h.Veo = veo
		log.Printf("Settings: refreshed Veo service (key=...%s)", maskKey(veoKey))
	}

	resp := settingsResponse{
		LLMProvider:          h.LLMProvider,
		GeminiAPIKeyHint:     maskKey(h.GeminiAPIKey),
		OpenRouterAPIKeyHint: maskKey(h.OpenRouterAPIKey),
		OpenRouterModel:      h.OpenRouterModel,
		VeoAPIKeyHint:        maskKey(h.VeoAPIKey),
	}
	response.JSON(w, http.StatusOK, resp)
}
