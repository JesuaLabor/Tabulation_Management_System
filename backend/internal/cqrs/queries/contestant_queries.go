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

type ContestantQueryHandler struct {
	collection *mongo.Collection
}

func NewContestantQueryHandler(collection *mongo.Collection) *ContestantQueryHandler {
	return &ContestantQueryHandler{collection: collection}
}

func (h *ContestantQueryHandler) GetContestantByID(ctx context.Context, id primitive.ObjectID) (*models.Contestant, error) {
	var contestant models.Contestant
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&contestant)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("contestant not found")
		}
		return nil, fmt.Errorf("failed to get contestant: %w", err)
	}

	return &contestant, nil
}

func (h *ContestantQueryHandler) GetAllContestants(ctx context.Context) ([]*models.Contestant, error) {
	opts := options.Find().SetSort(bson.D{{Key: "pageant_number", Value: 1}})
	cursor, err := h.collection.Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get contestants: %w", err)
	}
	defer cursor.Close(ctx)

	var contestants []*models.Contestant
	if err = cursor.All(ctx, &contestants); err != nil {
		return nil, fmt.Errorf("failed to decode contestants: %w", err)
	}

	return contestants, nil
}

func (h *ContestantQueryHandler) SearchContestants(ctx context.Context, searchTerm string) ([]*models.Contestant, error) {
	filter := bson.M{
		"$or": []bson.M{
			{"name": bson.M{"$regex": searchTerm, "$options": "i"}},
			{"description": bson.M{"$regex": searchTerm, "$options": "i"}},
		},
	}

	opts := options.Find().SetSort(bson.D{{Key: "pageant_number", Value: 1}})
	cursor, err := h.collection.Find(ctx, filter, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to search contestants: %w", err)
	}
	defer cursor.Close(ctx)

	var contestants []*models.Contestant
	if err = cursor.All(ctx, &contestants); err != nil {
		return nil, fmt.Errorf("failed to decode contestants: %w", err)
	}

	return contestants, nil
}

func (h *ContestantQueryHandler) GetActiveContestants(ctx context.Context) ([]*models.Contestant, error) {
	opts := options.Find().SetSort(bson.D{{Key: "pageant_number", Value: 1}})
	filter := bson.M{"status": "Active"}
	cursor, err := h.collection.Find(ctx, filter, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get active contestants: %w", err)
	}
	defer cursor.Close(ctx)

	var contestants []*models.Contestant
	if err = cursor.All(ctx, &contestants); err != nil {
		return nil, fmt.Errorf("failed to decode active contestants: %w", err)
	}

	return contestants, nil
}

func (h *ContestantQueryHandler) SearchActiveContestants(ctx context.Context, searchTerm string) ([]*models.Contestant, error) {
	filter := bson.M{
		"status": "Active",
		"$or": []bson.M{
			{"name": bson.M{"$regex": searchTerm, "$options": "i"}},
			{"description": bson.M{"$regex": searchTerm, "$options": "i"}},
		},
	}

	opts := options.Find().SetSort(bson.D{{Key: "pageant_number", Value: 1}})
	cursor, err := h.collection.Find(ctx, filter, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to search active contestants: %w", err)
	}
	defer cursor.Close(ctx)

	var contestants []*models.Contestant
	if err = cursor.All(ctx, &contestants); err != nil {
		return nil, fmt.Errorf("failed to decode active contestants: %w", err)
	}

	return contestants, nil
}
