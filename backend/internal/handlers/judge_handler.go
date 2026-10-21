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

type JudgeHandler struct {
	commands *commands.JudgeCommandHandler
	queries  *queries.JudgeQueryHandler
}

func NewJudgeHandler(cmd *commands.JudgeCommandHandler, qry *queries.JudgeQueryHandler) *JudgeHandler {
	return &JudgeHandler{
		commands: cmd,
		queries:  qry,
	}
}

func (h *JudgeHandler) CreateJudge(w http.ResponseWriter, r *http.Request) {
	var judge models.Judge
	if err := json.NewDecoder(r.Body).Decode(&judge); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := middleware.ValidateJudge(judge.Name); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err := h.commands.CreateJudge(r.Context(), &judge); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(judge)
}

func (h *JudgeHandler) GetJudge(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	judge, err := h.queries.GetJudgeByID(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(judge)
}

func (h *JudgeHandler) GetAllJudges(w http.ResponseWriter, r *http.Request) {
	judges, err := h.queries.GetAllJudges(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(judges)
}

func (h *JudgeHandler) UpdateJudge(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	var judge models.Judge
	if err := json.NewDecoder(r.Body).Decode(&judge); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if judge.Name != "" {
		if err := middleware.ValidateJudge(judge.Name); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
	}

	if err := h.commands.UpdateJudge(r.Context(), id, &judge); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Judge updated successfully"})
}

func (h *JudgeHandler) DeleteJudge(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	if err := h.commands.DeleteJudge(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Judge deleted successfully"})
}

func (h *JudgeHandler) RegenerateAccessKey(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	id, err := primitive.ObjectIDFromHex(vars["id"])
	if err != nil {
		http.Error(w, "Invalid ID", http.StatusBadRequest)
		return
	}

	accessKey, err := h.commands.RegenerateAccessKey(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"access_key": accessKey})
}

func (h *JudgeHandler) VerifyAccessKey(w http.ResponseWriter, r *http.Request) {
	accessKey := r.URL.Query().Get("access_key")
	if accessKey == "" {
		http.Error(w, "Access key required", http.StatusBadRequest)
		return
	}

	judge, err := h.queries.GetJudgeByAccessKey(r.Context(), accessKey)
	if err != nil {
		http.Error(w, "Invalid access key", http.StatusUnauthorized)
		return
	}

	// Check judge status - allow "Accepted" and "Active" judges
	// "Accepted" = Approved and can log in (fully functional)
	// "Active" = Currently logged in/using the system
	switch judge.Status {
	case "Accepted", "Active":
		// Allow access
		// If status is "Accepted", change it to "Active" to indicate they're now using the system
		if judge.Status == "Accepted" {
			judge.Status = "Active"
			if err := h.commands.UpdateJudge(r.Context(), judge.ID, judge); err != nil {
				// Log error but don't block login
				// The status update is a nice-to-have, not critical
			}
		}
	case "Pending":
		http.Error(w, "Access denied: Your account is pending approval", http.StatusForbidden)
		return
	case "Declined":
		http.Error(w, "Access denied: Your account has been declined", http.StatusForbidden)
		return
	default:
		http.Error(w, "Access denied: Invalid account status", http.StatusForbidden)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(judge)
}

// Logout changes judge status from "Active" to "Accepted" when they log out
func (h *JudgeHandler) Logout(w http.ResponseWriter, r *http.Request) {
	accessKey := r.URL.Query().Get("access_key")
	if accessKey == "" {
		http.Error(w, "Access key required", http.StatusBadRequest)
		return
	}

	judge, err := h.queries.GetJudgeByAccessKey(r.Context(), accessKey)
	if err != nil {
		http.Error(w, "Invalid access key", http.StatusUnauthorized)
		return
	}

	// Change status from "Active" to "Accepted" if currently active
	if judge.Status == "Active" {
		judge.Status = "Accepted"
		if err := h.commands.UpdateJudge(r.Context(), judge.ID, judge); err != nil {
			http.Error(w, "Failed to update status", http.StatusInternalServerError)
			return
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"message": "Logged out successfully"})
}
