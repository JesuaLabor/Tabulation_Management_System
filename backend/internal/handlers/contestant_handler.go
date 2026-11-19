package handlers

import (
	"encoding/json"
	"net/http"
	"strings"

	"pageant-tabulation/internal/cqrs/commands"
	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/domain/models"
	"pageant-tabulation/internal/middleware"

	"github.com/gorilla/mux"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type ContestantHandler struct {
	commands *commands.ContestantCommandHandler
	queries  *queries.ContestantQueryHandler
}

func NewContestantHandler(cmd *commands.ContestantCommandHandler, qry *queries.ContestantQueryHandler) *ContestantHandler {
	return &ContestantHandler{
		commands: cmd,
		queries:  qry,
	}
}

func (h *ContestantHandler) CreateContestant(w http.ResponseWriter, r *http.Request) {
	var contestant models.Contestant
	if err := json.NewDecoder(r.Body).Decode(&contestant); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := middleware.ValidateContestant(contestant.Name, contestant.PageantNumber); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.CreateContestant(r.Context(), &contestant); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(contestant)
}

func (h *ContestantHandler) GetContestant(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	contestant, err := h.queries.GetContestantByID(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(contestant)
}

func (h *ContestantHandler) GetAllContestants(w http.ResponseWriter, r *http.Request) {
	searchTerm := r.URL.Query().Get("search")
	var contestants []*models.Contestant
	var err error

	// Check if user is a judge
	judgeID, isJudge := middleware.GetJudgeIDFromContext(r.Context())

	// Filter by search term if provided
	if searchTerm != "" {
		if isJudge {
			contestants, err = h.queries.SearchActiveContestants(r.Context(), searchTerm)
		} else {
			contestants, err = h.queries.SearchContestants(r.Context(), searchTerm)
		}
	} else {
		if isJudge {
			contestants, err = h.queries.GetActiveContestants(r.Context())
		} else {
			contestants, err = h.queries.GetAllContestants(r.Context())
		}
	}

	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	if isJudge {
		if contestants, err = h.queries.ForJudge(r.Context(), judgeID, contestants); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}

	// Filter by category if specified
	category := r.URL.Query().Get("category")
	if category != "" && category != "All" {
		var filtered []*models.Contestant
		for _, c := range contestants {
			if strings.EqualFold(c.Category, category) {
				filtered = append(filtered, c)
			}
		}
		contestants = filtered
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(contestants)
}

func (h *ContestantHandler) UpdateContestant(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	var contestant models.Contestant
	if err := json.NewDecoder(r.Body).Decode(&contestant); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := middleware.ValidateContestant(contestant.Name, contestant.PageantNumber); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.UpdateContestant(r.Context(), id, &contestant); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Contestant updated successfully"})
}

func (h *ContestantHandler) DeleteContestant(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.DeleteContestant(r.Context(), id); err != nil {
		writeError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Contestant deleted successfully"})
}
