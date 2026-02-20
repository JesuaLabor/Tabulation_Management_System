package handlers

import (
	"encoding/json"
	"net/http"

	"pageant-tabulation/internal/cqrs/commands"
	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"
	"pageant-tabulation/internal/middleware"

	"github.com/gorilla/mux"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type RoundHandler struct {
	commands   *commands.RoundCommandHandler
	queries    *queries.RoundQueryHandler
	judgeQuery *queries.JudgeQueryHandler
}

func NewRoundHandler(cmd *commands.RoundCommandHandler, qry *queries.RoundQueryHandler, judgeQry *queries.JudgeQueryHandler) *RoundHandler {
	return &RoundHandler{
		commands:   cmd,
		queries:    qry,
		judgeQuery: judgeQry,
	}
}

func (h *RoundHandler) CreateRound(w http.ResponseWriter, r *http.Request) {
	var round models.Round
	if err := json.NewDecoder(r.Body).Decode(&round); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.CreateRound(r.Context(), &round); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(round)
}

func (h *RoundHandler) GetRound(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	round, err := h.queries.GetRoundByID(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(round)
}

func (h *RoundHandler) GetAllRounds(w http.ResponseWriter, r *http.Request) {
	var rounds []*models.Round
	var err error

	// Check if user is a judge
	judgeID, isJudge := middleware.GetJudgeIDFromContext(r.Context())

	if isJudge {
		// Get judge collection from judgeQuery
		judgeCollection := h.judgeQuery.GetCollection()
		// Get only active rounds (Live/Completed) that this judge is assigned to
		rounds, err = h.queries.GetActiveRoundsForJudge(r.Context(), judgeCollection, judgeID)
	} else {
		// Admin sees all rounds
		rounds, err = h.queries.GetAllRounds(r.Context())
	}

	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(rounds)
}

func (h *RoundHandler) UpdateRound(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	var round models.Round
	if err := json.NewDecoder(r.Body).Decode(&round); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.UpdateRound(r.Context(), id, &round); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Round updated successfully"})
}

func (h *RoundHandler) DeleteRound(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.DeleteRound(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Round deleted successfully"})
}
