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

type CriteriaHandler struct {
	commands *commands.CriteriaCommandHandler
	queries  *queries.CriteriaQueryHandler
}

func NewCriteriaHandler(cmd *commands.CriteriaCommandHandler, qry *queries.CriteriaQueryHandler) *CriteriaHandler {
	return &CriteriaHandler{
		commands: cmd,
		queries:  qry,
	}
}

func (h *CriteriaHandler) CreateCriteria(w http.ResponseWriter, r *http.Request) {
	var criteria models.Criteria
	if err := json.NewDecoder(r.Body).Decode(&criteria); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := middleware.ValidateCriteria(criteria.Name, criteria.MaxScore, criteria.Weight); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.CreateCriteria(r.Context(), &criteria); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(criteria)
}

func (h *CriteriaHandler) GetCriteria(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	criteria, err := h.queries.GetCriteriaByID(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(criteria)
}

func (h *CriteriaHandler) GetAllCriteria(w http.ResponseWriter, r *http.Request) {
	criteria, err := h.queries.GetAllCriteria(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(criteria)
}

func (h *CriteriaHandler) UpdateCriteria(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	var criteria models.Criteria
	if err := json.NewDecoder(r.Body).Decode(&criteria); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := middleware.ValidateCriteria(criteria.Name, criteria.MaxScore, criteria.Weight); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.UpdateCriteria(r.Context(), id, &criteria); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Criteria updated successfully"})
}

func (h *CriteriaHandler) DeleteCriteria(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.DeleteCriteria(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Criteria deleted successfully"})
}

func (h *CriteriaHandler) ValidateWeights(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	roundID, err := primitive.ObjectIDFromHex(vars["round_id"])
	if err != nil {
		http.Error(w, "Invalid round ID", http.StatusBadRequest)
		return
	}

	totalWeight, err := h.commands.ValidateWeightsEqual100(r.Context(), roundID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	isValid := totalWeight >= 99.99 && totalWeight <= 100.01

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"total_weight": totalWeight,
		"is_valid":     isValid,
		"message":      getWeightMessage(totalWeight),
	})
}

func getWeightMessage(totalWeight float64) string {
	if totalWeight >= 99.99 && totalWeight <= 100.01 {
		return "Criteria weights sum to 100%. Ready to proceed!"
	} else if totalWeight < 100 {
		return "Criteria weights sum to less than 100%. Please add more criteria or increase weights."
	} else {
		return "Criteria weights exceed 100%. Please reduce some weights."
	}
}

