package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type JudgeQueryHandler struct {
	collection *mongo.Collection
}

func NewJudgeQueryHandler(collection *mongo.Collection) *JudgeQueryHandler {
	return &JudgeQueryHandler{collection: collection}
}

func (h *JudgeQueryHandler) GetJudgeByID(ctx context.Context, id primitive.ObjectID) (*models.Judge, error) {
	var judge models.Judge
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&judge)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("judge not found")
		}
		return nil, fmt.Errorf("failed to get judge: %w", err)
	}

	return &judge, nil
}

func (h *JudgeQueryHandler) GetJudgeByAccessKey(ctx context.Context, accessKey string) (*models.Judge, error) {
	accessKey = models.NormalizeAccessKey(accessKey)
	if accessKey == "" {
		return nil, fmt.Errorf("judge not found")
	}
	var judge models.Judge
	err := h.collection.FindOne(ctx, bson.M{"access_key": accessKey}).Decode(&judge)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("judge not found")
		}
		return nil, fmt.Errorf("failed to get judge: %w", err)
	}

	return &judge, nil
}

func (h *JudgeQueryHandler) GetAllJudges(ctx context.Context) ([]*models.Judge, error) {
	opts := options.Find().SetSort(bson.D{{Key: "name", Value: 1}})
	cursor, err := h.collection.Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get judges: %w", err)
	}
	defer cursor.Close(ctx)

	var judges []*models.Judge
	if err = cursor.All(ctx, &judges); err != nil {
		return nil, fmt.Errorf("failed to decode judges: %w", err)
	}

	return judges, nil
}

// GetCollection returns the judge collection for use in other query handlers
func (h *JudgeQueryHandler) GetCollection() *mongo.Collection {
	return h.collection
}
