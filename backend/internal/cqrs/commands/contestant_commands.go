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

type ContestantCommandHandler struct {
	collection *mongo.Collection
	integrity  *Integrity
}

func NewContestantCommandHandler(collection *mongo.Collection, integrity *Integrity) *ContestantCommandHandler {
	return &ContestantCommandHandler{collection: collection, integrity: integrity}
}

func (h *ContestantCommandHandler) CreateContestant(ctx context.Context, contestant *models.Contestant) error {
	contestant.ID = primitive.NewObjectID()
	contestant.CreatedAt = time.Now()
	contestant.UpdatedAt = time.Now()

	_, err := h.collection.InsertOne(ctx, contestant)
	if err != nil {
		return fmt.Errorf("failed to create contestant: %w", err)
	}

	return nil
}

// sent names the JSON fields the client sent; the others are left as they are (nil = all).
func (h *ContestantCommandHandler) UpdateContestant(ctx context.Context, id primitive.ObjectID, contestant *models.Contestant, sent map[string]bool) error {
	contestant.UpdatedAt = time.Now()

	update := bson.M{
		"$set": onlySent(bson.M{
			"pageant_number": contestant.PageantNumber,
			"name":           contestant.Name,
			"age":            contestant.Age,
			"description":    contestant.Description,
			"category":       contestant.Category,
			"status":         contestant.Status,
			"image_url":      contestant.ImageUrl,
			"location":       contestant.Location,
			"round_ids":      contestant.RoundIDs,
			"updated_at":     contestant.UpdatedAt,
		}, sent),
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return fmt.Errorf("failed to update contestant: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("contestant not found")
	}

	return nil
}

func (h *ContestantCommandHandler) DeleteContestant(ctx context.Context, id primitive.ObjectID) error {
	if h.integrity != nil {
		n, err := h.integrity.ScoresForContestant(ctx, id)
		if err != nil {
			return err
		}
		if n > 0 {
			return conflict("This contestant already has %s, so deleting them would change the results. Set their status to Withdrawn instead.", plural(n, "score", "scores"))
		}
	}

	result, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete contestant: %w", err)
	}

	if result.DeletedCount == 0 {
		return fmt.Errorf("contestant not found")
	}

	return nil
}
