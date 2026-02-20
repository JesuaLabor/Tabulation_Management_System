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

type CutHandler struct {
	commands *commands.CutCommandHandler
	queries  *queries.CutQueryHandler
	scoreQry *queries.ScoreQueryHandler
}

func NewCutHandler(
	cmd *commands.CutCommandHandler,
	qry *queries.CutQueryHandler,
	scoreQry *queries.ScoreQueryHandler,
) *CutHandler {
	return &CutHandler{
		commands: cmd,
		queries:  qry,
		scoreQry: scoreQry,
	}
}

func (h *CutHandler) CreateCut(w http.ResponseWriter, r *http.Request) {
	var cut models.Cut
	if err := json.NewDecoder(r.Body).Decode(&cut); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.CreateCut(r.Context(), &cut); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(cut)
}

func (h *CutHandler) GetCut(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	cut, err := h.queries.GetCutByID(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(cut)
}

func (h *CutHandler) GetAllCuts(w http.ResponseWriter, r *http.Request) {
	cuts, err := h.queries.GetAllCuts(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(cuts)
}

func (h *CutHandler) UpdateCut(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	var cut models.Cut
	if err := json.NewDecoder(r.Body).Decode(&cut); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.UpdateCut(r.Context(), id, &cut); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Cut updated successfully"})
}

func (h *CutHandler) DeleteCut(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.DeleteCut(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Cut deleted successfully"})
}
