package services

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
)

const (
	BackupFormat  = "tabulation-backup"
	BackupVersion = 1
)

// BackupCollections is everything that makes up an event, in the order it is restored.
var BackupCollections = []string{
	"branding", "events", "settings", "cuts", "rounds", "criteria",
	"contestants", "judges", "scores", "awards", "audit_logs",
}

// Collections cleared by "start a new event". Branding layouts, events and the audit trail stay.
var eventCollections = []string{"contestants", "judges", "rounds", "criteria", "cuts", "scores", "awards", "settings"}

// BackupFile is a whole event in one JSON file. Documents are MongoDB canonical extended JSON,
// so ids, dates and number types come back exactly as they were.
type BackupFile struct {
	Format      string                       `json:"format"`
	Version     int                          `json:"version"`
	CreatedAt   time.Time                    `json:"created_at"`
	Collections map[string][]json.RawMessage `json:"collections"`
}

type BackupService struct {
	db  *mongo.Database
	dir string
}

// NewBackupService keeps automatic safety copies in dir.
func NewBackupService(db *mongo.Database, dir string) *BackupService {
	return &BackupService{db: db, dir: dir}
}

func (s *BackupService) Export(ctx context.Context) (*BackupFile, error) {
	file := &BackupFile{
		Format:      BackupFormat,
		Version:     BackupVersion,
		CreatedAt:   time.Now().UTC(),
		Collections: map[string][]json.RawMessage{},
	}
	for _, name := range BackupCollections {
		cursor, err := s.db.Collection(name).Find(ctx, bson.M{})
		if err != nil {
			return nil, fmt.Errorf("failed to read %s: %w", name, err)
		}
		docs := []json.RawMessage{}
		for cursor.Next(ctx) {
			ext, err := bson.MarshalExtJSON(cursor.Current, true, false)
			if err != nil {
				cursor.Close(ctx)
				return nil, fmt.Errorf("failed to export %s: %w", name, err)
			}
			docs = append(docs, append(json.RawMessage(nil), ext...))
		}
		err = cursor.Err()
		cursor.Close(ctx)
		if err != nil {
			return nil, fmt.Errorf("failed to read %s: %w", name, err)
		}
		file.Collections[name] = docs
	}
	return file, nil
}

// SafetyCopy writes the current data to the backup folder before anything is replaced or
// cleared, and returns the file's path.
func (s *BackupService) SafetyCopy(ctx context.Context, reason string) (string, error) {
	file, err := s.Export(ctx)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(s.dir, 0o700); err != nil {
		return "", fmt.Errorf("failed to create backup folder: %w", err)
	}
	path := filepath.Join(s.dir, fmt.Sprintf("before-%s-%s.json", reason, time.Now().Format("20060102-150405")))
	data, err := json.Marshal(file)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(path, data, 0o600); err != nil {
		return "", fmt.Errorf("failed to write safety copy: %w", err)
	}
	return path, nil
}

// Restore replaces every collection in the file with the file's documents. The whole file is
// checked before anything is changed, and a safety copy of the current data is written first.
func (s *BackupService) Restore(ctx context.Context, file *BackupFile) (map[string]int, string, error) {
	if file.Format != BackupFormat {
		return nil, "", fmt.Errorf("this isn't a tabulation backup file")
	}
	if file.Version != BackupVersion {
		return nil, "", fmt.Errorf("this backup was made by a different version (%d) and can't be restored here", file.Version)
	}
	known := map[string]bool{}
	for _, name := range BackupCollections {
		known[name] = true
	}

	parsed := map[string][]interface{}{}
	for name, docs := range file.Collections {
		if !known[name] {
			return nil, "", fmt.Errorf("the backup contains an unknown collection %q", name)
		}
		list := make([]interface{}, 0, len(docs))
		for i, raw := range docs {
			var doc bson.D
			if err := bson.UnmarshalExtJSON(raw, true, &doc); err != nil {
				return nil, "", fmt.Errorf("record %d in %s is damaged: %w", i+1, name, err)
			}
			list = append(list, doc)
		}
		parsed[name] = list
	}

	safety, err := s.SafetyCopy(ctx, "restore")
	if err != nil {
		return nil, "", err
	}

	counts := map[string]int{}
	for _, name := range BackupCollections {
		docs, ok := parsed[name]
		if !ok {
			continue
		}
		col := s.db.Collection(name)
		if _, err := col.DeleteMany(ctx, bson.M{}); err != nil {
			return counts, safety, fmt.Errorf("failed to clear %s: %w", name, err)
		}
		for start := 0; start < len(docs); start += 500 {
			end := start + 500
			if end > len(docs) {
				end = len(docs)
			}
			if _, err := col.InsertMany(ctx, docs[start:end]); err != nil {
				return counts, safety, fmt.Errorf("failed to restore %s: %w", name, err)
			}
		}
		counts[name] = len(docs)
	}
	return counts, safety, nil
}

// Reset clears scores ("scores") or the whole event except branding and the audit trail
// ("event"), after writing a safety copy.
func (s *BackupService) Reset(ctx context.Context, scope string) (map[string]int64, string, error) {
	var collections []string
	switch scope {
	case "scores":
		collections = []string{"scores"}
	case "event":
		collections = eventCollections
	default:
		return nil, "", fmt.Errorf("unknown reset scope %q", scope)
	}

	safety, err := s.SafetyCopy(ctx, "reset")
	if err != nil {
		return nil, "", err
	}
	counts := map[string]int64{}
	for _, name := range collections {
		result, err := s.db.Collection(name).DeleteMany(ctx, bson.M{})
		if err != nil {
			return counts, safety, fmt.Errorf("failed to clear %s: %w", name, err)
		}
		counts[name] = result.DeletedCount
	}
	if scope == "scores" {
		// A reveal in progress refers to standings that no longer exist.
		_, _ = s.db.Collection("settings").UpdateOne(ctx, bson.M{"_id": "projector"}, bson.M{"$set": bson.M{"revealed": 0}})
	}
	return counts, safety, nil
}
