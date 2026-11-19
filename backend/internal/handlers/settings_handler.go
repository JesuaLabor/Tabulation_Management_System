package handlers

import (
	"encoding/json"
	"net/http"

	"pageant-tabulation/internal/cqrs/commands"
	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"
)

// SettingsHandler serves the tie-break rules and the projector state, plus the public results
// that the projector state allows.
type SettingsHandler struct {
	commands *commands.SettingsCommandHandler
	settings *queries.SettingsQueryHandler
	scores   *queries.ScoreQueryHandler
	hub      *SSEHub
}

func NewSettingsHandler(cmd *commands.SettingsCommandHandler, settings *queries.SettingsQueryHandler, scores *queries.ScoreQueryHandler, hub *SSEHub) *SettingsHandler {
	return &SettingsHandler{commands: cmd, settings: settings, scores: scores, hub: hub}
}

func writeJSON(w http.ResponseWriter, status int, value interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(value)
}

func (h *SettingsHandler) GetTieBreak(w http.ResponseWriter, r *http.Request) {
	rules, err := h.settings.TieBreakRules(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"rules": rules})
}

func (h *SettingsHandler) UpdateTieBreak(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Rules []models.TieBreakRule `json:"rules"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if err := h.commands.SaveTieBreakRules(r.Context(), body.Rules); err != nil {
		writeError(w, err)
		return
	}
	// Rankings may have changed, so every screen showing them should refresh.
	h.hub.Broadcast(EventScoresUpdated, map[string]interface{}{"reason": "tiebreak"})
	h.GetTieBreak(w, r)
}

// adminStanding is a placement as the organizer sees it while preparing a reveal.
type adminStanding struct {
	models.PublicEntry
	TieBreak string `json:"tie_break,omitempty"`
	Revealed bool   `json:"revealed"`
}

func (h *SettingsHandler) GetProjector(w http.ResponseWriter, r *http.Request) {
	state, err := h.settings.ProjectorState(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	standings, title, max, err := h.scores.Standings(r.Context(), state)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	public := queries.PublicResults(state, standings, title, max)
	rows := make([]adminStanding, 0, len(standings))
	for i, s := range standings {
		revealed := state.Mode == models.ProjectorLive || (state.Mode == models.ProjectorReveal && i >= len(standings)-public.Revealed)
		rows = append(rows, adminStanding{PublicEntry: queries.PublicEntryFor(s, true, max), TieBreak: s.TieBreak, Revealed: revealed})
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"state":     state,
		"title":     title,
		"standings": rows,
		"public":    public,
	})
}

func (h *SettingsHandler) UpdateProjector(w http.ResponseWriter, r *http.Request) {
	var state models.ProjectorState
	if err := json.NewDecoder(r.Body).Decode(&state); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if err := h.commands.SaveProjectorState(r.Context(), &state); err != nil {
		writeError(w, err)
		return
	}
	h.hub.Broadcast(EventProjectorUpdated, map[string]interface{}{"mode": state.Mode, "revealed": state.Revealed})
	h.GetProjector(w, r)
}

// PublicResults is the only results endpoint that needs no sign-in. It returns exactly what the
// projector state allows, so hidden or unrevealed placements never leave the server.
func (h *SettingsHandler) PublicResults(w http.ResponseWriter, r *http.Request) {
	state, err := h.settings.ProjectorState(r.Context())
	if err != nil {
		http.Error(w, "Results are not available right now", http.StatusInternalServerError)
		return
	}
	var public models.PublicResults
	if state.Mode == models.ProjectorHidden {
		public = queries.PublicResults(state, nil, "", 0)
	} else {
		standings, title, max, err := h.scores.Standings(r.Context(), state)
		if err != nil {
			http.Error(w, "Results are not available right now", http.StatusInternalServerError)
			return
		}
		public = queries.PublicResults(state, standings, title, max)
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, public)
}
