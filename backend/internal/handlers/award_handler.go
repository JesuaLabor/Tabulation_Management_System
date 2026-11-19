package handlers

import (
	"encoding/json"
	"net/http"

	"pageant-tabulation/internal/cqrs/commands"
	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"

	"github.com/gorilla/mux"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type AwardHandler struct {
	commands *commands.AwardCommandHandler
	scores   *queries.ScoreQueryHandler
}

func NewAwardHandler(cmd *commands.AwardCommandHandler, scores *queries.ScoreQueryHandler) *AwardHandler {
	return &AwardHandler{commands: cmd, scores: scores}
}

func (h *AwardHandler) GetAwards(w http.ResponseWriter, r *http.Request) {
	awards, err := h.scores.GetAllAwards(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, awards)
}

func (h *AwardHandler) GetAwardResults(w http.ResponseWriter, r *http.Request) {
	results, err := h.scores.AwardResults(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, results)
}

func (h *AwardHandler) CreateAward(w http.ResponseWriter, r *http.Request) {
	var award models.Award
	if err := json.NewDecoder(r.Body).Decode(&award); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if err := h.commands.CreateAward(r.Context(), &award); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, award)
}

func (h *AwardHandler) UpdateAward(w http.ResponseWriter, r *http.Request) {
	id, err := primitive.ObjectIDFromHex(mux.Vars(r)["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}
	var award models.Award
	if err := json.NewDecoder(r.Body).Decode(&award); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if err := h.commands.UpdateAward(r.Context(), id, &award); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, award)
}

func (h *AwardHandler) DeleteAward(w http.ResponseWriter, r *http.Request) {
	id, err := primitive.ObjectIDFromHex(mux.Vars(r)["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}
	if err := h.commands.DeleteAward(r.Context(), id); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"message": "Award deleted"})
}
