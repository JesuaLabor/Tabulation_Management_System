package commands

import (
	"context"
	"fmt"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type CutCommandHandler struct {
	collection *mongo.Collection
	integrity  *Integrity
}

func NewCutCommandHandler(collection *mongo.Collection, integrity *Integrity) *CutCommandHandler {
	return &CutCommandHandler{collection: collection, integrity: integrity}
}

func (h *CutCommandHandler) CreateCut(ctx context.Context, cut *models.Cut) error {
	cut.ID = primitive.NewObjectID()
	cut.CreatedAt = time.Now()
	cut.UpdatedAt = time.Now()

	_, err := h.collection.InsertOne(ctx, cut)
	if err != nil {
		return fmt.Errorf("failed to create cut: %w", err)
	}

	return nil
}

func (h *CutCommandHandler) UpdateCut(ctx context.Context, id primitive.ObjectID, cut *models.Cut) error {
	cut.UpdatedAt = time.Now()

	update := bson.M{
		"$set": bson.M{
			"name":        cut.Name,
			"description": cut.Description,
			"count":       cut.Count,
			"updated_at":  cut.UpdatedAt,
		},
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return fmt.Errorf("failed to update cut: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("cut not found")
	}

	return nil
}

func (h *CutCommandHandler) DeleteCut(ctx context.Context, id primitive.ObjectID) error {
	if h.integrity != nil {
		if err := h.integrity.UnlinkCut(ctx, id); err != nil {
			return err
		}
	}

	result, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete cut: %w", err)
	}

	if result.DeletedCount == 0 {
		return fmt.Errorf("cut not found")
	}

	return nil
}
