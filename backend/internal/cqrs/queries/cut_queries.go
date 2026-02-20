package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type CutQueryHandler struct {
	collection *mongo.Collection
}

func NewCutQueryHandler(collection *mongo.Collection) *CutQueryHandler {
	return &CutQueryHandler{collection: collection}
}

func (h *CutQueryHandler) GetCutByID(ctx context.Context, id primitive.ObjectID) (*models.Cut, error) {
	var cut models.Cut
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&cut)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("cut not found")
		}
		return nil, fmt.Errorf("failed to get cut: %w", err)
	}

	return &cut, nil
}

func (h *CutQueryHandler) GetAllCuts(ctx context.Context) ([]*models.Cut, error) {
	cursor, err := h.collection.Find(ctx, bson.M{})
	if err != nil {
		return nil, fmt.Errorf("failed to get cuts: %w", err)
	}
	defer cursor.Close(ctx)

	var cuts []*models.Cut
	if err = cursor.All(ctx, &cuts); err != nil {
		return nil, fmt.Errorf("failed to decode cuts: %w", err)
	}

	return cuts, nil
}
