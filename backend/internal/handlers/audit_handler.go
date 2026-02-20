package handlers

import (
	"encoding/json"
	"net/http"

	"pageant-tabulation/internal/cqrs/queries"
)

type AuditHandler struct {
	queries *queries.AuditQueryHandler
}

func NewAuditHandler(qry *queries.AuditQueryHandler) *AuditHandler {
	return &AuditHandler{
		queries: qry,
	}
}

func (h *AuditHandler) GetAllAuditLogs(w http.ResponseWriter, r *http.Request) {
	logs, err := h.queries.GetAllAuditLogs(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(logs)
}

func (h *AuditHandler) GetAuditLogsByEntity(w http.ResponseWriter, r *http.Request) {
	entityType := r.URL.Query().Get("entity_type")
	entityID := r.URL.Query().Get("entity_id")

	logs, err := h.queries.GetAuditLogsByEntity(r.Context(), entityType, entityID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(logs)
}
