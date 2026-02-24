package main

import (
	"log"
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
	// Get configuration from environment variables
	mongoURI := getEnv("MONGO_URI", "mongodb://localhost:27017")
	dbName := getEnv("DB_NAME", "pageant_tabulation")
	port := getEnv("PORT", "8080")
	adminKey := getEnv("ADMIN_KEY", "admin-secret-key")

	// Connect to MongoDB
	db, err := database.NewMongoDB(mongoURI, dbName)
	if err != nil {
		log.Fatalf("Failed to connect to database: %v", err)
	}
	defer db.Close()

	// Initialize collections
	contestantCol := db.GetCollection("contestants")
	judgeCol := db.GetCollection("judges")
	criteriaCol := db.GetCollection("criteria")
	scoreCol := db.GetCollection("scores")
	roundCol := db.GetCollection("rounds")
	auditCol := db.GetCollection("audit_logs")
	cutCol := db.GetCollection("cuts")
	brandingCol := db.GetCollection("branding")

	// Create unique index on scores collection to prevent duplicate entries
	if err := database.CreateScoreUniqueIndex(scoreCol); err != nil {
		log.Printf("Warning: Failed to create unique index on scores: %v", err)
	}

	// Initialize services
	auditService := services.NewAuditService(auditCol)

	// Initialize command handlers
	contestantCmd := commands.NewContestantCommandHandler(contestantCol)
	judgeCmd := commands.NewJudgeCommandHandler(judgeCol)
	criteriaCmd := commands.NewCriteriaCommandHandler(criteriaCol, db.Database)
	scoreCmd := commands.NewScoreCommandHandler(scoreCol, criteriaCol, roundCol, auditService)
	roundCmd := commands.NewRoundCommandHandler(roundCol)
	cutCmd := commands.NewCutCommandHandler(cutCol)
	brandingCmd := commands.NewBrandingCommandHandler(brandingCol)

	// Initialize query handlers
	contestantQuery := queries.NewContestantQueryHandler(contestantCol)
	judgeQuery := queries.NewJudgeQueryHandler(judgeCol)
	criteriaQuery := queries.NewCriteriaQueryHandler(criteriaCol)
	scoreQuery := queries.NewScoreQueryHandler(scoreCol, db.Database)
	roundQuery := queries.NewRoundQueryHandler(roundCol)
	auditQuery := queries.NewAuditQueryHandler(auditCol)
	cutQuery := queries.NewCutQueryHandler(cutCol)
	brandingQuery := queries.NewBrandingQueryHandler(brandingCol)

	// Initialize HTTP handlers
	contestantHandler := handlers.NewContestantHandler(contestantCmd, contestantQuery)
	judgeHandler := handlers.NewJudgeHandler(judgeCmd, judgeQuery)
	criteriaHandler := handlers.NewCriteriaHandler(criteriaCmd, criteriaQuery)
	scoreHandler := handlers.NewScoreHandler(scoreCmd, scoreQuery)
	roundHandler := handlers.NewRoundHandler(roundCmd, roundQuery, judgeQuery)
	auditHandler := handlers.NewAuditHandler(auditQuery)
	reportPDFHandler := handlers.NewReportPDFHandler(scoreQuery, brandingQuery, roundQuery, cutQuery, judgeQuery, criteriaQuery)
	auditPDFHandler := handlers.NewAuditPDFHandler(auditQuery)
	cutHandler := handlers.NewCutHandler(cutCmd, cutQuery, scoreQuery)
	brandingHandler := handlers.NewBrandingHandler(brandingCmd, brandingQuery)
	scoreSheetPDFHandler := handlers.NewScoreSheetPDFHandler(scoreQuery, contestantQuery, judgeQuery, criteriaQuery, roundQuery, brandingQuery)

	// Setup router
	r := mux.NewRouter()

	// Apply CORS middleware
	r.Use(middleware.CORS)

	// Public routes
	api := r.PathPrefix("/api").Subrouter()

	// Judge authentication endpoint
	api.HandleFunc("/judges/verify", judgeHandler.VerifyAccessKey).Methods("GET", "OPTIONS")
	api.HandleFunc("/judges/logout", judgeHandler.Logout).Methods("POST", "OPTIONS")

	// Admin authentication endpoint
	api.HandleFunc("/admin/verify", func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if authHeader == "" {
			http.Error(w, "Authorization header required", http.StatusBadRequest)
			return
		}

		// Check Bearer token format
		if len(authHeader) < 7 || authHeader[:7] != "Bearer " {
			http.Error(w, "Invalid authorization format", http.StatusUnauthorized)
			return
		}

		token := authHeader[7:]
		if token != adminKey {
			http.Error(w, "Invalid admin key", http.StatusUnauthorized)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status": "authorized", "role": "admin"}`))
	}).Methods("GET", "OPTIONS")

	// Admin routes (protected)
	admin := api.PathPrefix("/admin").Subrouter()
	admin.Use(middleware.AdminAuthMiddleware(adminKey))

	// Contestant routes (admin)
	admin.HandleFunc("/contestants", contestantHandler.CreateContestant).Methods("POST", "OPTIONS")
	admin.HandleFunc("/contestants", contestantHandler.GetAllContestants).Methods("GET", "OPTIONS")
	admin.HandleFunc("/contestants/{id}", contestantHandler.GetContestant).Methods("GET", "OPTIONS")
	admin.HandleFunc("/contestants/{id}", contestantHandler.UpdateContestant).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/contestants/{id}", contestantHandler.DeleteContestant).Methods("DELETE", "OPTIONS")

	// Judge routes (admin)
	admin.HandleFunc("/judges", judgeHandler.CreateJudge).Methods("POST", "OPTIONS")
	admin.HandleFunc("/judges", judgeHandler.GetAllJudges).Methods("GET", "OPTIONS")
	admin.HandleFunc("/judges/{id}", judgeHandler.GetJudge).Methods("GET", "OPTIONS")
	admin.HandleFunc("/judges/{id}", judgeHandler.UpdateJudge).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/judges/{id}", judgeHandler.DeleteJudge).Methods("DELETE", "OPTIONS")
	admin.HandleFunc("/judges/{id}/regenerate-key", judgeHandler.RegenerateAccessKey).Methods("POST", "OPTIONS")

	// Criteria routes (admin)
	admin.HandleFunc("/criteria", criteriaHandler.CreateCriteria).Methods("POST", "OPTIONS")
	admin.HandleFunc("/criteria", criteriaHandler.GetAllCriteria).Methods("GET", "OPTIONS")
	admin.HandleFunc("/criteria/{id}", criteriaHandler.GetCriteria).Methods("GET", "OPTIONS")
	admin.HandleFunc("/criteria/{id}", criteriaHandler.UpdateCriteria).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/criteria/{id}", criteriaHandler.DeleteCriteria).Methods("DELETE", "OPTIONS")
	admin.HandleFunc("/rounds/{round_id}/validate-weights", criteriaHandler.ValidateWeights).Methods("GET", "OPTIONS")

	// Round routes (admin)
	admin.HandleFunc("/rounds", roundHandler.CreateRound).Methods("POST", "OPTIONS")
	admin.HandleFunc("/rounds", roundHandler.GetAllRounds).Methods("GET", "OPTIONS")
	admin.HandleFunc("/rounds/{id}", roundHandler.GetRound).Methods("GET", "OPTIONS")
	admin.HandleFunc("/rounds/{id}", roundHandler.UpdateRound).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/rounds/{id}", roundHandler.DeleteRound).Methods("DELETE", "OPTIONS")

	// Cut routes (admin)
	admin.HandleFunc("/cuts", cutHandler.CreateCut).Methods("POST", "OPTIONS")
	admin.HandleFunc("/cuts", cutHandler.GetAllCuts).Methods("GET", "OPTIONS")
	admin.HandleFunc("/cuts/{id}", cutHandler.GetCut).Methods("GET", "OPTIONS")
	admin.HandleFunc("/cuts/{id}", cutHandler.UpdateCut).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/cuts/{id}", cutHandler.DeleteCut).Methods("DELETE", "OPTIONS")

	// Reports routes (admin)
	admin.HandleFunc("/reports/total-scores", scoreHandler.GetTotalScores).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/judge-scores", scoreHandler.GetJudgeReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/criteria-scores", scoreHandler.GetCriteriaReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/round-scores", scoreHandler.GetRoundReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/cut-scores", scoreHandler.GetCutReport).Methods("GET", "OPTIONS")
	admin.HandleFunc("/scores/contestant/{contestant_id}", scoreHandler.GetScoresByContestant).Methods("GET", "OPTIONS")

	// Monitoring routes (admin)
	admin.HandleFunc("/scores/all", scoreHandler.GetAllScores).Methods("GET", "OPTIONS")

	// PDF Reports routes (admin)
	admin.HandleFunc("/reports/pdf/total-scores", reportPDFHandler.GenerateTotalScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/round-scores", reportPDFHandler.GenerateRoundScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/judge-scores", reportPDFHandler.GenerateJudgeScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/criteria-scores", reportPDFHandler.GenerateCriteriaScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/cut-scores", reportPDFHandler.GenerateCutScoresPDF).Methods("GET", "OPTIONS")
	admin.HandleFunc("/reports/pdf/cross-tab", reportPDFHandler.GenerateCrossTabulationPDF).Methods("GET", "OPTIONS")

	// Audit routes (admin)
	admin.HandleFunc("/audit-logs", auditHandler.GetAllAuditLogs).Methods("GET", "OPTIONS")
	admin.HandleFunc("/audit-logs/filter", auditHandler.GetAuditLogsByEntity).Methods("GET", "OPTIONS")
	admin.HandleFunc("/audit-logs/pdf", auditPDFHandler.GenerateAuditPDF).Methods("GET", "OPTIONS")

	// Branding routes (admin)
	admin.HandleFunc("/branding", brandingHandler.CreateBranding).Methods("POST", "OPTIONS")
	admin.HandleFunc("/branding", brandingHandler.GetAllBranding).Methods("GET", "OPTIONS")
	admin.HandleFunc("/branding/{id}", brandingHandler.GetBranding).Methods("GET", "OPTIONS")
	admin.HandleFunc("/branding/{id}", brandingHandler.UpdateBranding).Methods("PUT", "OPTIONS")
	admin.HandleFunc("/branding/{id}", brandingHandler.DeleteBranding).Methods("DELETE", "OPTIONS")
	admin.HandleFunc("/branding/{id}/activate", brandingHandler.SetActiveBranding).Methods("POST", "OPTIONS")

	// Public branding route (no auth required)
	api.HandleFunc("/branding/active", brandingHandler.GetActiveBranding).Methods("GET", "OPTIONS")

	// Score Sheet PDF routes (admin)
	admin.HandleFunc("/scoresheets/blank", scoreSheetPDFHandler.GenerateBlankScoreSheet).Methods("GET", "OPTIONS")
	admin.HandleFunc("/scoresheets/filled", scoreSheetPDFHandler.GenerateFilledScoreSheet).Methods("GET", "OPTIONS")

	// Judge routes (protected by access key)
	judge := api.PathPrefix("/judge").Subrouter()
	judge.Use(middleware.JudgeAuthMiddleware(judgeQuery))

	// Public read-only access for judges
	judge.HandleFunc("/contestants", contestantHandler.GetAllContestants).Methods("GET", "OPTIONS")
	judge.HandleFunc("/criteria", criteriaHandler.GetAllCriteria).Methods("GET", "OPTIONS")
	judge.HandleFunc("/rounds", roundHandler.GetAllRounds).Methods("GET", "OPTIONS")

	// Score submission (judge authenticated)
	judge.HandleFunc("/scores", scoreHandler.CreateScore).Methods("POST", "OPTIONS")
	judge.HandleFunc("/scores", scoreHandler.GetScoresByJudge).Methods("GET", "OPTIONS")
	judge.HandleFunc("/scores/{id}", scoreHandler.UpdateScore).Methods("PUT", "OPTIONS")

	// Health check
	r.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status": "ok"}`))
	}).Methods("GET")

	// Start server
	srv := &http.Server{
		Handler:      r,
		Addr:         ":" + port,
		WriteTimeout: 15 * time.Second,
		ReadTimeout:  15 * time.Second,
	}

	log.Printf("Server starting on port %s (NEW LOGIC V3)", port)
	log.Printf("Admin Key: %s", adminKey)
	log.Fatal(srv.ListenAndServe())
}

func getEnv(key, defaultValue string) string {
	value := os.Getenv(key)
	if value == "" {
		return defaultValue
	}
	return value
}
