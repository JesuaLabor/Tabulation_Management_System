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

type CriteriaQueryHandler struct {
	collection *mongo.Collection
}

func NewCriteriaQueryHandler(collection *mongo.Collection) *CriteriaQueryHandler {
	return &CriteriaQueryHandler{collection: collection}
}

func (h *CriteriaQueryHandler) GetCriteriaByID(ctx context.Context, id primitive.ObjectID) (*models.Criteria, error) {
	var criteria models.Criteria
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&criteria)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("criteria not found")
		}
		return nil, fmt.Errorf("failed to get criteria: %w", err)
	}

	return &criteria, nil
}

func (h *CriteriaQueryHandler) GetAllCriteria(ctx context.Context) ([]*models.Criteria, error) {
	opts := options.Find().SetSort(bson.D{{Key: "name", Value: 1}})
	cursor, err := h.collection.Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get criteria: %w", err)
	}
	defer cursor.Close(ctx)

	var criteria []*models.Criteria
	if err = cursor.All(ctx, &criteria); err != nil {
		return nil, fmt.Errorf("failed to decode criteria: %w", err)
	}

	return criteria, nil
}

func (h *CriteriaQueryHandler) GetCriteriaByRound(ctx context.Context, roundID primitive.ObjectID) ([]*models.Criteria, error) {
	opts := options.Find().SetSort(bson.D{{Key: "name", Value: 1}})
	cursor, err := h.collection.Find(ctx, bson.M{"round_id": roundID}, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get criteria: %w", err)
	}
	defer cursor.Close(ctx)

	var criteria []*models.Criteria
	if err = cursor.All(ctx, &criteria); err != nil {
		return nil, fmt.Errorf("failed to decode criteria: %w", err)
	}

	return criteria, nil
}
