package database

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type MongoDB struct {
	Client   *mongo.Client
	Database *mongo.Database
}

func NewMongoDB(uri, dbName string) (*MongoDB, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	clientOptions := options.Client().ApplyURI(uri)
	client, err := mongo.Connect(ctx, clientOptions)
	if err != nil {
		return nil, fmt.Errorf("failed to connect to MongoDB: %w", err)
	}

	if err = client.Ping(ctx, nil); err != nil {
		return nil, fmt.Errorf("failed to ping MongoDB: %w", err)
	}

	slog.Info("Connected to MongoDB", "db", dbName)

	return &MongoDB{
		Client:   client,
		Database: client.Database(dbName),
	}, nil
}

func (m *MongoDB) Close() error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return m.Client.Disconnect(ctx)
}

func (m *MongoDB) GetCollection(name string) *mongo.Collection {
	return m.Database.Collection(name)
}

// CreateScoreUniqueIndex creates a unique compound index on scores collection
// including round_id to allow the same criteria to be scored across rounds.
func CreateScoreUniqueIndex(collection *mongo.Collection) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Drop the old index if it exists (it didn't include round_id)
	_, _ = collection.Indexes().DropOne(ctx, "unique_contestant_judge_criteria")

	indexModel := mongo.IndexModel{
		Keys: bson.D{
			{Key: "contestant_id", Value: 1},
			{Key: "judge_id", Value: 1},
			{Key: "criteria_id", Value: 1},
			{Key: "round_id", Value: 1},
		},
		Options: options.Index().SetUnique(true).SetName("unique_contestant_judge_criteria_round"),
	}

	_, err := collection.Indexes().CreateOne(ctx, indexModel)
	if err != nil {
		return fmt.Errorf("failed to create unique index: %w", err)
	}

	slog.Info("Score unique index ensured")
	return nil
}

// CreateAllIndexes creates compound performance indexes across all collections.
func CreateAllIndexes(db *mongo.Database) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	indexes := []struct {
		col  string
		keys bson.D
		name string
	}{
		{"scores", bson.D{{Key: "contestant_id", Value: 1}, {Key: "round_id", Value: 1}}, "idx_scores_contestant_round"},
		{"scores", bson.D{{Key: "judge_id", Value: 1}}, "idx_scores_judge"},
		{"contestants", bson.D{{Key: "status", Value: 1}}, "idx_contestants_status"},
		{"contestants", bson.D{{Key: "pageant_number", Value: 1}}, "idx_contestants_pageant_number"},
		{"audit_logs", bson.D{{Key: "entity_type", Value: 1}, {Key: "created_at", Value: -1}}, "idx_audit_entity_created"},
		{"criteria", bson.D{{Key: "round_id", Value: 1}}, "idx_criteria_round"},
	}

	for _, idx := range indexes {
		model := mongo.IndexModel{
			Keys:    idx.keys,
			Options: options.Index().SetName(idx.name),
		}
		if _, err := db.Collection(idx.col).Indexes().CreateOne(ctx, model); err != nil {
			slog.Warn("Failed to create index", "collection", idx.col, "name", idx.name, "error", err)
		}
	}

	slog.Info("Performance indexes ensured")
	return nil
}
