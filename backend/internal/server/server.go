// Package server builds the HTTP API: every route, its middleware and the handlers behind it.
package server

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"time"

	"pageant-tabulation/internal/cqrs/commands"
	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/handlers"
	"pageant-tabulation/internal/middleware"
	"pageant-tabulation/internal/services"

	"github.com/gorilla/mux"
	"go.mongodb.org/mongo-driver/mongo"
)

type Config struct {
	AdminKey       string
	AllowedOrigins string // comma-separated, or "*"
	// TrustProxy reads client addresses from X-Forwarded-For; set it only behind a known proxy.
	TrustProxy bool
	BackupDir  string // where automatic safety copies are written
}

// New returns the API router backed by the given database.
func New(client *mongo.Client, db *mongo.Database, cfg Config) http.Handler {
	// Collections
	contestantCol := db.Collection("contestants")
	judgeCol := db.Collection("judges")
	criteriaCol := db.Collection("criteria")
	scoreCol := db.Collection("scores")
	roundCol := db.Collection("rounds")
	auditCol := db.Collection("audit_logs")
	cutCol := db.Collection("cuts")
	brandingCol := db.Collection("branding")
	eventCol := db.Collection("events")

	// Services
	auditService := services.NewAuditService(auditCol)
	emailService := services.NewEmailService()

	// SSE hub
	sseHub := handlers.NewSSEHub()

	// Command handlers
	integrity := commands.NewIntegrity(db)
	contestantCmd := commands.NewContestantCommandHandler(contestantCol, integrity)
	judgeCmd := commands.NewJudgeCommandHandler(judgeCol, emailService, integrity)
	criteriaCmd := commands.NewCriteriaCommandHandler(criteriaCol, db)
	scoreCmd := commands.NewScoreCommandHandler(scoreCol, criteriaCol, roundCol, db, auditService)
	roundCmd := commands.NewRoundCommandHandler(roundCol, integrity)
	cutCmd := commands.NewCutCommandHandler(cutCol, integrity)
	brandingCmd := commands.NewBrandingCommandHandler(brandingCol, db)
	eventCmd := commands.NewEventCommandHandler(eventCol)
	settingsCmd := commands.NewSettingsCommandHandler(db)
	awardCmd := commands.NewAwardCommandHandler(db)

	// Query handlers
	contestantQuery := queries.NewContestantQueryHandler(contestantCol)
	judgeQuery := queries.NewJudgeQueryHandler(judgeCol)
	criteriaQuery := queries.NewCriteriaQueryHandler(criteriaCol)
	scoreQuery := queries.NewScoreQueryHandler(scoreCol, db)
	roundQuery := queries.NewRoundQueryHandler(roundCol)
	auditQuery := queries.NewAuditQueryHandler(auditCol)
	cutQuery := queries.NewCutQueryHandler(cutCol)
	brandingQuery := queries.NewBrandingQueryHandler(brandingCol)
	eventQuery := queries.NewEventQueryHandler(eventCol)
	settingsQuery := queries.NewSettingsQueryHandler(db)

	// HTTP handlers
	contestantHandler := handlers.NewContestantHandler(contestantCmd, contestantQuery)
	judgeHandler := handlers.NewJudgeHandler(judgeCmd, judgeQuery)
	criteriaHandler := handlers.NewCriteriaHandler(criteriaCmd, criteriaQuery)
	scoreHandler := handlers.NewScoreHandler(scoreCmd, scoreQuery, sseHub)
	roundHandler := handlers.NewRoundHandler(roundCmd, roundQuery, judgeQuery, sseHub)
	auditHandler := handlers.NewAuditHandler(auditQuery)
	reportPDFHandler := handlers.NewReportPDFHandler(scoreQuery, brandingQuery, roundQuery, cutQuery, judgeQuery, criteriaQuery)
	auditPDFHandler := handlers.NewAuditPDFHandler(auditQuery)
	cutHandler := handlers.NewCutHandler(cutCmd, cutQuery, scoreQuery)
	brandingHandler := handlers.NewBrandingHandler(brandingCmd, brandingQuery, sseHub)
	scoreSheetPDFHandler := handlers.NewScoreSheetPDFHandler(scoreQuery, contestantQuery, judgeQuery, criteriaQuery, roundQuery, brandingQuery)
	csvHandler := handlers.NewCSVHandler(scoreQuery)
	eventHandler := handlers.NewEventHandler(eventCmd, eventQuery)
	settingsHandler := handlers.NewSettingsHandler(settingsCmd, settingsQuery, scoreQuery, sseHub)
	awardHandler := handlers.NewAwardHandler(awardCmd, scoreQuery)
	backupHandler := handlers.NewBackupHandler(services.NewBackupService(db, cfg.BackupDir), sseHub)

	// Failed sign-ins are limited per device. Judges get more room because their app makes
	// several requests at once with the same key.
	adminLoginLimiter := middleware.NewFailureLimiter(10, 10*time.Minute, cfg.TrustProxy)
	judgeKeyLimiter := middleware.NewFailureLimiter(30, 10*time.Minute, cfg.TrustProxy)

	// Router
	r := mux.NewRouter()
	r.Use(middleware.CORS(cfg.AllowedOrigins))

	api := r.PathPrefix("/api").Subrouter()

	// Judge auth
	api.Handle("/judges/verify", judgeKeyLimiter.Wrap(judgeHandler.VerifyAccessKey)).Methods("GET", "OPTIONS")
	api.Handle("/judges/logout", judgeKeyLimiter.Wrap(judgeHandler.Logout)).Methods("POST", "OPTIONS")

	// Admin login → issues a 15-min JWT
	api.Handle("/admin/login", adminLoginLimiter.Wrap(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			AdminKey string `json:"admin_key"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid request body", http.StatusBadRequest)
			return
		}
		if subtle.ConstantTimeCompare([]byte(req.AdminKey), []byte(cfg.AdminKey)) != 1 {
			http.Error(w, "Invalid admin key", http.StatusUnauthorized)
			return
		}
		token, err := middleware.IssueAdminToken(cfg.AdminKey)
		if err != nil {
			http.Error(w, "Failed to issue token", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{"token": token, "expires_in": 900})
	})).Methods("POST", "OPTIONS")

	// Token refresh (accepts a valid JWT, issues a fresh one)
	api.HandleFunc("/admin/refresh", func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		if len(auth) < 8 || auth[:7] != "Bearer " {
			http.Error(w, "Authorization required", http.StatusUnauthorized)
			return
		}
		if _, err := middleware.ValidateAdminToken(auth[7:], cfg.AdminKey); err != nil {
			http.Error(w, "Invalid or expired token", http.StatusUnauthorized)
			return
		}
		token, err := middleware.IssueAdminToken(cfg.AdminKey)
		if err != nil {
			http.Error(w, "Failed to issue token", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{"token": token, "expires_in": 900})
	}).Methods("POST", "OPTIONS")

	// Admin verify (signed tokens only)
	api.HandleFunc("/admin/verify", func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		if auth == "" {
			http.Error(w, "Authorization header required", http.StatusBadRequest)
			return
		}
		if len(auth) < 7 || auth[:7] != "Bearer " {
			http.Error(w, "Invalid authorization format", http.StatusUnauthorized)
			return
		}
		token := auth[7:]
		if _, err := middleware.ValidateAdminToken(token, cfg.AdminKey); err == nil {
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"status":"authorized","role":"admin"}`))
			return
		}
		http.Error(w, "Invalid or expired token", http.StatusUnauthorized)
	}).Methods("GET", "OPTIONS")

	// SSE stream (used by ProjectorView and ChiefAdjudicator)
	api.HandleFunc("/sse/stream", sseHub.ServeSSE).Methods("GET", "OPTIONS")

	// Public routes
	api.HandleFunc("/branding/active", brandingHandler.GetActiveBranding).Methods("GET", "OPTIONS")
	api.HandleFunc("/events/active", eventHandler.GetActiveEvent).Methods("GET", "OPTIONS")
	// Only what the projector state allows: nothing while hidden, revealed places during a reveal.
	api.HandleFunc("/public/results", settingsHandler.PublicResults).Methods("GET", "OPTIONS")

	// Admin routes (JWT protected); every change is written to the audit trail.
	admin := api.PathPrefix("/admin").Subrouter()
	admin.Use(middleware.AdminAuthMiddleware(cfg.AdminKey))
	admin.Use(middleware.AdminAudit(auditService, cfg.TrustProxy))

	// Contestants
	admin.HandleFunc("/contestants", contestantHandler.CreateContestant).Methods("POST", "OPTIONS")
	admin.HandleFunc("/contestants", contestantHandler.GetAllContestants).Methods("GET", "OPTIONS")
	admin.HandleFunc("/contestants/{id}", contestantHandler.GetContestant).Methods("GET", "OPTIONS")
	admin.HandleFunc("/contestants/{id}", contestantHandler.UpdateContestant).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/contestants/{id}", contestantHandler.DeleteContestant).Methods("DELETE", "OPTIONS")

	// Judges
	admin.HandleFunc("/judges", judgeHandler.CreateJudge).Methods("POST", "OPTIONS")
	admin.HandleFunc("/judges", judgeHandler.GetAllJudges).Methods("GET", "OPTIONS")
	admin.HandleFunc("/judges/{id}", judgeHandler.GetJudge).Methods("GET", "OPTIONS")
	admin.HandleFunc("/judges/{id}", judgeHandler.UpdateJudge).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/judges/{id}", judgeHandler.DeleteJudge).Methods("DELETE", "OPTIONS")
	admin.HandleFunc("/judges/{id}/regenerate-key", judgeHandler.RegenerateAccessKey).Methods("POST", "OPTIONS")

	// Criteria
	admin.HandleFunc("/criteria", criteriaHandler.CreateCriteria).Methods("POST", "OPTIONS")
	admin.HandleFunc("/criteria", criteriaHandler.GetAllCriteria).Methods("GET", "OPTIONS")
	admin.HandleFunc("/criteria/{id}", criteriaHandler.GetCriteria).Methods("GET", "OPTIONS")
	admin.HandleFunc("/criteria/{id}", criteriaHandler.UpdateCriteria).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/criteria/{id}", criteriaHandler.DeleteCriteria).Methods("DELETE", "OPTIONS")
	admin.HandleFunc("/rounds/{round_id}/validate-weights", criteriaHandler.ValidateWeights).Methods("GET", "OPTIONS")

	// Rounds (including lock/unlock)
	admin.HandleFunc("/rounds", roundHandler.CreateRound).Methods("POST", "OPTIONS")
	admin.HandleFunc("/rounds", roundHandler.GetAllRounds).Methods("GET", "OPTIONS")
	admin.HandleFunc("/rounds/{id}", roundHandler.GetRound).Methods("GET", "OPTIONS")
	admin.HandleFunc("/rounds/{id}", roundHandler.UpdateRound).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/rounds/{id}", roundHandler.DeleteRound).Methods("DELETE", "OPTIONS")
	admin.HandleFunc("/rounds/{id}/lock", roundHandler.LockRound).Methods("POST", "OPTIONS")
	admin.HandleFunc("/rounds/{id}/unlock", roundHandler.UnlockRound).Methods("POST", "OPTIONS")

	// Cuts
	admin.HandleFunc("/cuts", cutHandler.CreateCut).Methods("POST", "OPTIONS")
	admin.HandleFunc("/cuts", cutHandler.GetAllCuts).Methods("GET", "OPTIONS")
	admin.HandleFunc("/cuts/{id}", cutHandler.GetCut).Methods("GET", "OPTIONS")
	admin.HandleFunc("/cuts/{id}", cutHandler.UpdateCut).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/cuts/{id}", cutHandler.DeleteCut).Methods("DELETE", "OPTIONS")

	// Score reports
	admin.HandleFunc("/reports/total-scores", scoreHandler.GetTotalScores).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/judge-scores", scoreHandler.GetJudgeReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/criteria-scores", scoreHandler.GetCriteriaReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/round-scores", scoreHandler.GetRoundReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/cut-scores", scoreHandler.GetCutReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/scores/contestant/{contestant_id}", scoreHandler.GetScoresByContestant).Methods("GET", "OPTIONS")
	admin.HandleFunc("/scores/all", scoreHandler.GetAllScores).Methods("GET", "OPTIONS")

	// PDF reports
	admin.HandleFunc("/reports/pdf/total-scores", reportPDFHandler.GenerateTotalScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/round-scores", reportPDFHandler.GenerateRoundScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/judge-scores", reportPDFHandler.GenerateJudgeScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/criteria-scores", reportPDFHandler.GenerateCriteriaScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/cut-scores", reportPDFHandler.GenerateCutScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/cross-tab", reportPDFHandler.GenerateCrossTabulationPDF).Methods("GET", "OPTIONS")

	// CSV exports
	admin.HandleFunc("/reports/csv/total-scores", csvHandler.ExportTotalScoresCSV).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/csv/round-scores", csvHandler.ExportRoundScoresCSV).Methods("GET", "OPTIONS")

	// Audit
	admin.HandleFunc("/audit-logs", auditHandler.GetAllAuditLogs).Methods("GET", "OPTIONS")
	admin.HandleFunc("/audit-logs/filter", auditHandler.GetAuditLogsByEntity).Methods("GET", "OPTIONS")
	admin.HandleFunc("/audit-logs/pdf", auditPDFHandler.GenerateAuditPDF).Methods("GET", "OPTIONS")

	// Branding
	admin.HandleFunc("/branding", brandingHandler.CreateBranding).Methods("POST", "OPTIONS")
	admin.HandleFunc("/branding", brandingHandler.GetAllBranding).Methods("GET", "OPTIONS")
	admin.HandleFunc("/branding/{id}", brandingHandler.GetBranding).Methods("GET", "OPTIONS")
	admin.HandleFunc("/branding/{id}", brandingHandler.UpdateBranding).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/branding/{id}", brandingHandler.DeleteBranding).Methods("DELETE", "OPTIONS")
	admin.HandleFunc("/branding/{id}/activate", brandingHandler.SetActiveBranding).Methods("POST", "OPTIONS")

	// Score sheets
	admin.HandleFunc("/scoresheets/blank", scoreSheetPDFHandler.GenerateBlankScoreSheet).Methods("GET", "OPTIONS")
	admin.HandleFunc("/scoresheets/filled", scoreSheetPDFHandler.GenerateFilledScoreSheet).Methods("GET", "OPTIONS")

	// Tie-break rules
	admin.HandleFunc("/settings/tiebreak", settingsHandler.GetTieBreak).Methods("GET", "OPTIONS")
	admin.HandleFunc("/settings/tiebreak", settingsHandler.UpdateTieBreak).Methods("PUT", "OPTIONS")

	// Projector and public results control
	admin.HandleFunc("/projector", settingsHandler.GetProjector).Methods("GET", "OPTIONS")
	admin.HandleFunc("/projector", settingsHandler.UpdateProjector).Methods("PUT", "OPTIONS")

	// Special awards
	admin.HandleFunc("/awards", awardHandler.GetAwards).Methods("GET", "OPTIONS")
	admin.HandleFunc("/awards", awardHandler.CreateAward).Methods("POST", "OPTIONS")
	admin.HandleFunc("/awards/results", awardHandler.GetAwardResults).Methods("GET", "OPTIONS")
	admin.HandleFunc("/awards/{id}", awardHandler.UpdateAward).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/awards/{id}", awardHandler.DeleteAward).Methods("DELETE", "OPTIONS")

	// Backup, restore and starting a new event
	admin.HandleFunc("/backup", backupHandler.Download).Methods("GET", "OPTIONS")
	admin.HandleFunc("/restore", backupHandler.Restore).Methods("POST", "OPTIONS")
	admin.HandleFunc("/reset", backupHandler.Reset).Methods("POST", "OPTIONS")

	// Events
	admin.HandleFunc("/events", eventHandler.GetAllEvents).Methods("GET", "OPTIONS")
	admin.HandleFunc("/events", eventHandler.CreateEvent).Methods("POST", "OPTIONS")
	admin.HandleFunc("/events/{id}/activate", eventHandler.SetActiveEvent).Methods("POST", "OPTIONS")

	// Judge routes (access-key protected)
	judge := api.PathPrefix("/judge").Subrouter()
	judge.Use(judgeKeyLimiter.Middleware)
	judge.Use(middleware.JudgeAuthMiddleware(judgeQuery))

	judge.HandleFunc("/contestants", contestantHandler.GetAllContestants).Methods("GET", "OPTIONS")
	judge.HandleFunc("/criteria", criteriaHandler.GetAllCriteria).Methods("GET", "OPTIONS")
	judge.HandleFunc("/rounds", roundHandler.GetAllRounds).Methods("GET", "OPTIONS")
	judge.HandleFunc("/scores", scoreHandler.CreateScore).Methods("POST", "OPTIONS")
	judge.HandleFunc("/scores", scoreHandler.GetScoresByJudge).Methods("GET", "OPTIONS")
	judge.HandleFunc("/scores/{id}", scoreHandler.UpdateScore).Methods("PUT", "OPTIONS")

	// Health checks
	r.HandleFunc("/health/live", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	}).Methods("GET")

	r.HandleFunc("/health/ready", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := client.Ping(ctx, nil); err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusServiceUnavailable)
			json.NewEncoder(w).Encode(map[string]string{"status": "unavailable", "reason": "database unreachable"})
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "ready"})
	}).Methods("GET")

	r.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	}).Methods("GET")

	return r
}
