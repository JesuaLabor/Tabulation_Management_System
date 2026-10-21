package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"time"

	"pageant-tabulation/internal/cqrs/commands"
	"pageant-tabulation/internal/cqrs/queries"
	"pageant-tabulation/internal/database"
	"pageant-tabulation/internal/handlers"
	"pageant-tabulation/internal/middleware"
	"pageant-tabulation/internal/services"

	"github.com/gorilla/mux"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	mongoURI := getEnv("MONGO_URI", "mongodb://localhost:27017")
	dbName := getEnv("DB_NAME", "pageant_tabulation")
	port := getEnv("PORT", "8080")
	adminKey := getEnv("ADMIN_KEY", "admin-secret-key")
	allowedOrigins := getEnv("ALLOWED_ORIGINS", "*")

	db, err := database.NewMongoDB(mongoURI, dbName)
	if err != nil {
		slog.Error("Failed to connect to database", "error", err)
		os.Exit(1)
	}
	defer db.Close()

	// Collections
	contestantCol := db.GetCollection("contestants")
	judgeCol := db.GetCollection("judges")
	criteriaCol := db.GetCollection("criteria")
	scoreCol := db.GetCollection("scores")
	roundCol := db.GetCollection("rounds")
	auditCol := db.GetCollection("audit_logs")
	cutCol := db.GetCollection("cuts")
	brandingCol := db.GetCollection("branding")
	eventCol := db.GetCollection("events")

	// Indexes
	if err := database.CreateScoreUniqueIndex(scoreCol); err != nil {
		slog.Warn("Failed to create score unique index", "error", err)
	}
	if err := database.CreateAllIndexes(db.Database); err != nil {
		slog.Warn("Failed to create performance indexes", "error", err)
	}

	// Services
	auditService := services.NewAuditService(auditCol)
	emailService := services.NewEmailService()

	// SSE hub
	sseHub := handlers.NewSSEHub()

	// Command handlers
	contestantCmd := commands.NewContestantCommandHandler(contestantCol)
	judgeCmd := commands.NewJudgeCommandHandler(judgeCol, emailService)
	criteriaCmd := commands.NewCriteriaCommandHandler(criteriaCol, db.Database)
	scoreCmd := commands.NewScoreCommandHandler(scoreCol, criteriaCol, roundCol, auditService)
	roundCmd := commands.NewRoundCommandHandler(roundCol)
	cutCmd := commands.NewCutCommandHandler(cutCol)
	brandingCmd := commands.NewBrandingCommandHandler(brandingCol)
	eventCmd := commands.NewEventCommandHandler(eventCol)

	// Query handlers
	contestantQuery := queries.NewContestantQueryHandler(contestantCol)
	judgeQuery := queries.NewJudgeQueryHandler(judgeCol)
	criteriaQuery := queries.NewCriteriaQueryHandler(criteriaCol)
	scoreQuery := queries.NewScoreQueryHandler(scoreCol, db.Database)
	roundQuery := queries.NewRoundQueryHandler(roundCol)
	auditQuery := queries.NewAuditQueryHandler(auditCol)
	cutQuery := queries.NewCutQueryHandler(cutCol)
	brandingQuery := queries.NewBrandingQueryHandler(brandingCol)
	eventQuery := queries.NewEventQueryHandler(eventCol)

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
	brandingHandler := handlers.NewBrandingHandler(brandingCmd, brandingQuery)
	scoreSheetPDFHandler := handlers.NewScoreSheetPDFHandler(scoreQuery, contestantQuery, judgeQuery, criteriaQuery, roundQuery, brandingQuery)
	csvHandler := handlers.NewCSVHandler(scoreQuery)
	eventHandler := handlers.NewEventHandler(eventCmd, eventQuery)

	// Router
	r := mux.NewRouter()
	r.Use(middleware.CORS(allowedOrigins))

	api := r.PathPrefix("/api").Subrouter()

	// Judge auth
	api.HandleFunc("/judges/verify", judgeHandler.VerifyAccessKey).Methods("GET", "OPTIONS")
	api.HandleFunc("/judges/logout", judgeHandler.Logout).Methods("POST", "OPTIONS")

	// Admin login → issues a 15-min JWT
	api.HandleFunc("/admin/login", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			AdminKey string `json:"admin_key"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid request body", http.StatusBadRequest)
			return
		}
		if req.AdminKey != adminKey {
			http.Error(w, "Invalid admin key", http.StatusUnauthorized)
			return
		}
		token, err := middleware.IssueAdminToken(adminKey)
		if err != nil {
			http.Error(w, "Failed to issue token", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{"token": token, "expires_in": 900})
	}).Methods("POST", "OPTIONS")

	// Token refresh (accepts a valid JWT, issues a fresh one)
	api.HandleFunc("/admin/refresh", func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		if len(auth) < 8 || auth[:7] != "Bearer " {
			http.Error(w, "Authorization required", http.StatusUnauthorized)
			return
		}
		if _, err := middleware.ValidateAdminToken(auth[7:], adminKey); err != nil {
			http.Error(w, "Invalid or expired token", http.StatusUnauthorized)
			return
		}
		token, err := middleware.IssueAdminToken(adminKey)
		if err != nil {
			http.Error(w, "Failed to issue token", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{"token": token, "expires_in": 900})
	}).Methods("POST", "OPTIONS")

	// Admin verify (accepts JWT or legacy plain key for backward compat)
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
		if _, err := middleware.ValidateAdminToken(token, adminKey); err == nil {
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"status":"authorized","role":"admin"}`))
			return
		}
		if token == adminKey {
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"status":"authorized","role":"admin"}`))
			return
		}
		http.Error(w, "Invalid admin key", http.StatusUnauthorized)
	}).Methods("GET", "OPTIONS")

	// SSE stream (used by ProjectorView and ChiefAdjudicator)
	api.HandleFunc("/sse/stream", sseHub.ServeSSE).Methods("GET", "OPTIONS")

	// Public routes
	api.HandleFunc("/branding/active", brandingHandler.GetActiveBranding).Methods("GET", "OPTIONS")
	api.HandleFunc("/events/active", eventHandler.GetActiveEvent).Methods("GET", "OPTIONS")

	// Admin routes (JWT protected)
	admin := api.PathPrefix("/admin").Subrouter()
	admin.Use(middleware.AdminAuthMiddleware(adminKey))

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

	// Events
	admin.HandleFunc("/events", eventHandler.GetAllEvents).Methods("GET", "OPTIONS")
	admin.HandleFunc("/events", eventHandler.CreateEvent).Methods("POST", "OPTIONS")
	admin.HandleFunc("/events/{id}/activate", eventHandler.SetActiveEvent).Methods("POST", "OPTIONS")

	// Judge routes (access-key protected)
	judge := api.PathPrefix("/judge").Subrouter()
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
		if err := db.Client.Ping(ctx, nil); err != nil {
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

	srv := &http.Server{
		Handler:      r,
		Addr:         ":" + port,
		WriteTimeout: 15 * time.Second,
		ReadTimeout:  15 * time.Second,
	}

	slog.Info("Server starting", "port", port)
	if err := srv.ListenAndServe(); err != nil {
		slog.Error("Server stopped", "error", err)
		os.Exit(1)
	}
}

func getEnv(key, defaultValue string) string {
	value := os.Getenv(key)
	if value == "" {
		return defaultValue
	}
	return value
}
