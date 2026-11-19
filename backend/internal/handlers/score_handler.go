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

type ScoreHandler struct {
	commands *commands.ScoreCommandHandler
	queries  *queries.ScoreQueryHandler
	hub      *SSEHub
}

func NewScoreHandler(cmd *commands.ScoreCommandHandler, qry *queries.ScoreQueryHandler, hub *SSEHub) *ScoreHandler {
	return &ScoreHandler{
		commands: cmd,
		queries:  qry,
		hub:      hub,
	}
}

func (h *ScoreHandler) CreateScore(w http.ResponseWriter, r *http.Request) {
	var score models.Score
	if err := json.NewDecoder(r.Body).Decode(&score); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	// If judge authentication is used, override the judge ID from context
	if judgeID, ok := middleware.GetJudgeIDFromContext(r.Context()); ok {
		score.JudgeID = judgeID
	}

	if err := h.commands.CreateScore(r.Context(), &score); err != nil {
		writeError(w, err)
		return
	}

	if h.hub != nil {
		h.hub.Broadcast(EventScoresUpdated, map[string]interface{}{
			"contestant_id": score.ContestantID.Hex(),
			"round_id":      score.RoundID.Hex(),
		})
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(score)
}

func (h *ScoreHandler) GetScore(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	score, err := h.queries.GetScoreByID(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(score)
}

func (h *ScoreHandler) GetScoresByJudge(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	judgeID, err := primitive.ObjectIDFromHex(vars["judge_id"])
	if err != nil {
		// Try to get from context (authenticated judge)
		if contextJudgeID, ok := middleware.GetJudgeIDFromContext(r.Context()); ok {
			judgeID = contextJudgeID
		} else {
			http.Error(w, "Invalid Judge ID", http.StatusBadRequest)
			return
		}
	}

	scores, err := h.queries.GetScoresByJudge(r.Context(), judgeID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(scores)
}

func (h *ScoreHandler) GetScoresByContestant(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	contestantID, err := primitive.ObjectIDFromHex(vars["contestant_id"])
	if err != nil {
		http.Error(w, "Invalid Contestant ID", http.StatusBadRequest)
		return
	}

	scores, err := h.queries.GetScoresByContestant(r.Context(), contestantID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(scores)
}

// GetAllScores returns all scores in the system (for monitoring)
func (h *ScoreHandler) GetAllScores(w http.ResponseWriter, r *http.Request) {
	scores, err := h.queries.GetAllScores(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(scores)
}

func (h *ScoreHandler) UpdateScore(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	var score models.Score
	if err := json.NewDecoder(r.Body).Decode(&score); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	judgeID, ok := middleware.GetJudgeIDFromContext(r.Context())
	if !ok {
		http.Error(w, "Only judges can change scores", http.StatusForbidden)
		return
	}

	if err := h.commands.UpdateScore(r.Context(), id, judgeID, &score); err != nil {
		if err.Error() == "score not found" {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		writeError(w, err)
		return
	}

	if h.hub != nil {
		h.hub.Broadcast(EventScoresUpdated, map[string]interface{}{
			"contestant_id": score.ContestantID.Hex(),
			"round_id":      score.RoundID.Hex(),
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Score updated successfully"})
}

func (h *ScoreHandler) DeleteScore(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.DeleteScore(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Score deleted successfully"})
}

func filterAndRerankByCategory(scores []*models.ScoreAggregate, category string) []*models.ScoreAggregate {
	if category == "" || category == "All" {
		return scores
	}
	var filtered []*models.ScoreAggregate
	for _, s := range scores {
		if strings.EqualFold(s.Category, category) {
			filtered = append(filtered, s)
		}
	}
	for i, s := range filtered {
		s.Rank = i + 1
	}
	return filtered
}

func (h *ScoreHandler) GetTotalScores(w http.ResponseWriter, r *http.Request) {
	results, err := h.queries.GetTotalScoresByContestant(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	results, err = h.queries.FilterByCategory(r.Context(), results, r.URL.Query().Get("category"), queries.GroupOverall)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Calculate theoretical maximum weighted score
	maxScore, err := h.queries.CalculateTheoreticalMaxWeightedScore(r.Context(), r.URL.Query().Get("category"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	response := models.ScoreReportResponse{
		Scores:                   results,
		MaxPossibleWeightedScore: maxScore,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

func (h *ScoreHandler) GetJudgeReport(w http.ResponseWriter, r *http.Request) {
	judgeIDStr := r.URL.Query().Get("judge_id")
	var judgeID *primitive.ObjectID

	if judgeIDStr != "" {
		id, err := primitive.ObjectIDFromHex(judgeIDStr)
		if err != nil {
			http.Error(w, "Invalid Judge ID", http.StatusBadRequest)
			return
		}
		judgeID = &id
	}

	results, err := h.queries.GetScoresByJudgeReport(r.Context(), judgeID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	results = filterAndRerankByCategory(results, r.URL.Query().Get("category"))

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(results)
}

func (h *ScoreHandler) GetCriteriaReport(w http.ResponseWriter, r *http.Request) {
	criteriaIDStr := r.URL.Query().Get("criteria_id")
	var criteriaID *primitive.ObjectID

	if criteriaIDStr != "" {
		id, err := primitive.ObjectIDFromHex(criteriaIDStr)
		if err != nil {
			http.Error(w, "Invalid Criteria ID", http.StatusBadRequest)
			return
		}
		criteriaID = &id
	}

	results, err := h.queries.GetScoresByCriteriaReport(r.Context(), criteriaID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	results = filterAndRerankByCategory(results, r.URL.Query().Get("category"))

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(results)
}

func (h *ScoreHandler) GetRoundReport(w http.ResponseWriter, r *http.Request) {
	roundIDStr := r.URL.Query().Get("round_id")
	var roundID *primitive.ObjectID

	if roundIDStr != "" {
		id, err := primitive.ObjectIDFromHex(roundIDStr)
		if err != nil {
			http.Error(w, "Invalid Round ID", http.StatusBadRequest)
			return
		}
		roundID = &id
	}

	results, err := h.queries.GetScoresByRoundReport(r.Context(), roundID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	results, err = h.queries.FilterByCategory(r.Context(), results, r.URL.Query().Get("category"), queries.GroupByRound)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Calculate theoretical maximum weighted score for the specific round (or all rounds if no filter)
	maxScore, err := h.queries.CalculateTheoreticalMaxWeightedScoreForRound(r.Context(), roundID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	response := models.ScoreReportResponse{
		Scores:                   results,
		MaxPossibleWeightedScore: maxScore,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

func (h *ScoreHandler) GetCutReport(w http.ResponseWriter, r *http.Request) {
	cutIDStr := r.URL.Query().Get("cut_id")
	var cutID *primitive.ObjectID

	if cutIDStr != "" {
		id, err := primitive.ObjectIDFromHex(cutIDStr)
		if err != nil {
			http.Error(w, "Invalid Cut ID", http.StatusBadRequest)
			return
		}
		cutID = &id
	}

	results, err := h.queries.GetScoresByCutReport(r.Context(), cutID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	results, err = h.queries.FilterByCategory(r.Context(), results, r.URL.Query().Get("category"), queries.GroupByCut)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Calculate theoretical maximum weighted score for the specific cut (or all cuts if no filter)
	maxScore, err := h.queries.CalculateTheoreticalMaxWeightedScoreForCut(r.Context(), cutID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	response := models.ScoreReportResponse{
		Scores:                   results,
		MaxPossibleWeightedScore: maxScore,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}
