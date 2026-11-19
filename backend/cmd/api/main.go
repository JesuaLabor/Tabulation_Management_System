package main

import (
	"log/slog"
	"net/http"
	"os"
	"time"

	"pageant-tabulation/internal/database"
	"pageant-tabulation/internal/server"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	mongoURI := getEnv("MONGO_URI", "mongodb://localhost:27017")
	dbName := getEnv("DB_NAME", "pageant_tabulation")
	port := getEnv("PORT", "8080")
	adminKey := getEnv("ADMIN_KEY", defaultAdminKey)
	allowedOrigins := getEnv("ALLOWED_ORIGINS", "*")
	// Set TRUST_PROXY=true only when a reverse proxy (such as the bundled nginx) sits in front of
	// the API, so client addresses come from its X-Forwarded-For header.
	trustProxy := getEnv("TRUST_PROXY", "") == "true"
	backupDir := getEnv("BACKUP_DIR", "backups")

	if adminKey == defaultAdminKey || len(adminKey) < 16 {
		slog.Warn("ADMIN_KEY is the default or shorter than 16 characters; anyone who knows it controls the event. Set a long random ADMIN_KEY (start_local.sh generates one).")
	}

	db, err := database.NewMongoDB(mongoURI, dbName)
	if err != nil {
		slog.Error("Failed to connect to database", "error", err)
		os.Exit(1)
	}
	defer db.Close()

	// Indexes
	if err := database.CreateScoreUniqueIndex(db.GetCollection("scores")); err != nil {
		slog.Warn("Failed to create score unique index", "error", err)
	}
	if err := database.CreateAllIndexes(db.Database); err != nil {
		slog.Warn("Failed to create performance indexes", "error", err)
	}

	r := server.New(db.Client, db.Database, server.Config{
		AdminKey:       adminKey,
		AllowedOrigins: allowedOrigins,
		TrustProxy:     trustProxy,
		BackupDir:      backupDir,
	})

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

// defaultAdminKey only exists so a fresh checkout starts; the server warns while it is in use.
const defaultAdminKey = "admin-secret-key"

func getEnv(key, defaultValue string) string {
	value := os.Getenv(key)
	if value == "" {
		return defaultValue
	}
	return value
}
