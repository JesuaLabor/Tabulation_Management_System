package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"pageant-tabulation/internal/services"
)

// Backups can be large (contestant photos are stored inline), so these handlers give themselves
// more time than the server's default timeouts.
const backupTimeout = 5 * time.Minute

type BackupHandler struct {
	backups *services.BackupService
	hub     *SSEHub
}

func NewBackupHandler(backups *services.BackupService, hub *SSEHub) *BackupHandler {
	return &BackupHandler{backups: backups, hub: hub}
}

func (h *BackupHandler) Download(w http.ResponseWriter, r *http.Request) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(backupTimeout))
	file, err := h.backups.Export(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	name := fmt.Sprintf("tabulation-backup-%s.json", time.Now().Format("20060102-150405"))
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", name))
	json.NewEncoder(w).Encode(file)
}

func (h *BackupHandler) Restore(w http.ResponseWriter, r *http.Request) {
	rc := http.NewResponseController(w)
	_ = rc.SetReadDeadline(time.Now().Add(backupTimeout))
	_ = rc.SetWriteDeadline(time.Now().Add(backupTimeout))

	var file services.BackupFile
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<30)).Decode(&file); err != nil {
		http.Error(w, "This file can't be read as a backup.", http.StatusBadRequest)
		return
	}
	counts, safety, err := h.backups.Restore(r.Context(), &file)
	if err != nil {
		status := http.StatusBadRequest
		if safety != "" {
			// The data was already being replaced; point to the safety copy.
			status = http.StatusInternalServerError
			err = fmt.Errorf("%v. Your previous data was saved to %s", err, safety)
		}
		http.Error(w, err.Error(), status)
		return
	}
	h.hub.Broadcast(EventDataReplaced, map[string]interface{}{"reason": "restore"})
	writeJSON(w, http.StatusOK, map[string]interface{}{"restored": counts, "safety_copy": safety, "backup_created_at": file.CreatedAt})
}

func (h *BackupHandler) Reset(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Scope string `json:"scope"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if body.Scope != "scores" && body.Scope != "event" {
		http.Error(w, "Choose what to clear: scores or event.", http.StatusBadRequest)
		return
	}
	counts, safety, err := h.backups.Reset(r.Context(), body.Scope)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	h.hub.Broadcast(EventDataReplaced, map[string]interface{}{"reason": "reset", "scope": body.Scope})
	writeJSON(w, http.StatusOK, map[string]interface{}{"scope": body.Scope, "cleared": counts, "safety_copy": safety})
}
