package handlers

import (
	"encoding/json"
	"errors"
	"net/http"

	"pageant-tabulation/internal/cqrs/commands"
	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"

	"github.com/gorilla/mux"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type BrandingHandler struct {
	commands *commands.BrandingCommandHandler
	queries  *queries.BrandingQueryHandler
	hub      *SSEHub
}

func NewBrandingHandler(cmd *commands.BrandingCommandHandler, qry *queries.BrandingQueryHandler, hub *SSEHub) *BrandingHandler {
	return &BrandingHandler{
		commands: cmd,
		queries:  qry,
		hub:      hub,
	}
}

// changed tells every open screen to reload the active branding.
func (h *BrandingHandler) changed() {
	h.hub.Broadcast(EventBrandingUpdated, map[string]interface{}{})
}

func (h *BrandingHandler) CreateBranding(w http.ResponseWriter, r *http.Request) {
	var branding models.BrandingConfig
	if err := json.NewDecoder(r.Body).Decode(&branding); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.CreateBranding(r.Context(), &branding); err != nil {
		writeError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	h.changed()
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(branding)
}

func (h *BrandingHandler) GetBranding(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	branding, err := h.queries.GetBrandingByID(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(branding)
}

func (h *BrandingHandler) GetAllBranding(w http.ResponseWriter, r *http.Request) {
	brandings, err := h.queries.GetAllBranding(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(brandings)
}

func (h *BrandingHandler) GetActiveBranding(w http.ResponseWriter, r *http.Request) {
	branding, err := h.queries.GetActiveBranding(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Public screens don't print reports; leaving the report logo out keeps this response small for
	// every judge's phone. The admin endpoints still return it.
	if branding != nil {
		branding.ReportLogo = ""
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(branding)
}

func (h *BrandingHandler) UpdateBranding(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	var branding models.BrandingConfig
	if err := json.NewDecoder(r.Body).Decode(&branding); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	release := r.URL.Query().Get("release_rounds") == "1"
	if err := h.commands.UpdateBranding(r.Context(), id, &branding, release); err != nil {
		var inUse *commands.DivisionInUseError
		if errors.As(err, &inUse) {
			// Structured, so the admin console can name the rounds and offer to open them.
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"error": inUse.Error(), "code": "division_in_use",
				"division": inUse.Division, "contestants": inUse.Contestants, "rounds": inUse.Rounds,
			})
			return
		}
		writeError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	h.changed()
	json.NewEncoder(w).Encode(map[string]string{"message": "Branding updated successfully"})
}

func (h *BrandingHandler) DeleteBranding(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.DeleteBranding(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	h.changed()
	json.NewEncoder(w).Encode(map[string]string{"message": "Branding deleted successfully"})
}

func (h *BrandingHandler) SetActiveBranding(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.SetActiveBranding(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	h.changed()
	json.NewEncoder(w).Encode(map[string]string{"message": "Branding activated successfully"})
}
