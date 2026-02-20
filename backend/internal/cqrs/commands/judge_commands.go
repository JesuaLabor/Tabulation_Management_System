package commands

import (
	"context"
	"fmt"
	"math/rand"
	"strings"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type JudgeCommandHandler struct {
	collection *mongo.Collection
}

func NewJudgeCommandHandler(collection *mongo.Collection) *JudgeCommandHandler {
	return &JudgeCommandHandler{collection: collection}
}

func generateAccessKey(judgeName string) string {
	// Clean the judge name: remove spaces and special characters, convert to lowercase
	cleanName := strings.ToLower(strings.ReplaceAll(judgeName, " ", ""))

	// Generate random 4-digit number
	randomNum := rand.Intn(9000) + 1000 // Ensures 4 digits (1000-9999)

	return fmt.Sprintf("%s%04d", cleanName, randomNum)
}

func (h *JudgeCommandHandler) CreateJudge(ctx context.Context, judge *models.Judge) error {
	judge.ID = primitive.NewObjectID()
	judge.CreatedAt = time.Now()
	judge.UpdatedAt = time.Now()

	// Set defaults
	if judge.Status == "" {
		judge.Status = "Pending"
	}
	if judge.Role == "" {
		judge.Role = "Judge"
	}

	// Generate access key if not provided
	if judge.AccessKey == "" {
		judge.AccessKey = generateAccessKey(judge.Name)
	}

	_, err := h.collection.InsertOne(ctx, judge)
	if err != nil {
		return fmt.Errorf("failed to create judge: %w", err)
	}

	return nil
}

func (h *JudgeCommandHandler) UpdateJudge(ctx context.Context, id primitive.ObjectID, judge *models.Judge) error {
	judge.UpdatedAt = time.Now()

	update := bson.M{
		"$set": bson.M{
			"name":       judge.Name,
			"email":      judge.Email,
			"role":       judge.Role,
			"status":     judge.Status,
			"round_ids":  judge.RoundIDs,
			"updated_at": judge.UpdatedAt,
		},
	}

	// Only update access key if provided
	if judge.AccessKey != "" {
		update["$set"].(bson.M)["access_key"] = judge.AccessKey
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return fmt.Errorf("failed to update judge: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("judge not found")
	}

	return nil
}

func (h *JudgeCommandHandler) DeleteJudge(ctx context.Context, id primitive.ObjectID) error {
	result, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete judge: %w", err)
	}

	if result.DeletedCount == 0 {
		return fmt.Errorf("judge not found")
	}

	return nil
}

func (h *JudgeCommandHandler) RegenerateAccessKey(ctx context.Context, id primitive.ObjectID) (string, error) {
	// First, fetch the judge to get their name
	var judge models.Judge
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&judge)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return "", fmt.Errorf("judge not found")
		}
		return "", fmt.Errorf("failed to fetch judge: %w", err)
	}

	// Generate new access key using judge's name
	key := generateAccessKey(judge.Name)

	update := bson.M{
		"$set": bson.M{
			"access_key": key,
			"updated_at": time.Now(),
		},
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return "", fmt.Errorf("failed to regenerate access key: %w", err)
	}

	if result.MatchedCount == 0 {
		return "", fmt.Errorf("judge not found")
	}

	return key, nil
}
