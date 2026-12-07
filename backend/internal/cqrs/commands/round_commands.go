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

type RoundCommandHandler struct {
	collection *mongo.Collection
	integrity  *Integrity
}

func NewRoundCommandHandler(collection *mongo.Collection, integrity *Integrity) *RoundCommandHandler {
	return &RoundCommandHandler{collection: collection, integrity: integrity}
}

func (h *RoundCommandHandler) CreateRound(ctx context.Context, round *models.Round) error {
	round.ID = primitive.NewObjectID()
	round.CreatedAt = time.Now()
	round.UpdatedAt = time.Now()

	// Ensure status default if missing
	if round.Status == "" {
		round.Status = "Upcoming"
	}

	_, err := h.collection.InsertOne(ctx, round)
	if err != nil {
		return fmt.Errorf("failed to create round: %w", err)
	}

	return nil
}

// sent names the JSON fields the client sent; the others are left as they are (nil = all).
func (h *RoundCommandHandler) UpdateRound(ctx context.Context, id primitive.ObjectID, round *models.Round, sent map[string]bool) error {
	round.UpdatedAt = time.Now()

	update := bson.M{
		"$set": onlySent(bson.M{
			"name":             round.Name,
			"description":      round.Description,
			"order":            round.Order,
			"weight":           round.Weight,
			"status":           round.Status,
			"qualification":    round.Qualification,
			"scheduled_date":   round.ScheduledDate,
			"contestant_count": round.ContestantCount,
			"cut_id":           round.CutID,
			"is_locked":        round.IsLocked,
			"tiebreaker_rule":  round.TiebreakerRule,
			"division":         round.Division,
			"updated_at":       round.UpdatedAt,
		}, sent),
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return fmt.Errorf("failed to update round: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("round not found")
	}

	return nil
}

func (h *RoundCommandHandler) LockRound(ctx context.Context, id primitive.ObjectID) error {
	now := time.Now()
	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, bson.M{
		"$set": bson.M{"is_locked": true, "locked_at": now, "updated_at": now},
	})
	if err != nil {
		return fmt.Errorf("failed to lock round: %w", err)
	}
	if result.MatchedCount == 0 {
		return fmt.Errorf("round not found")
	}
	return nil
}

func (h *RoundCommandHandler) UnlockRound(ctx context.Context, id primitive.ObjectID) error {
	now := time.Now()
	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, bson.M{
		"$set": bson.M{"is_locked": false, "locked_at": nil, "updated_at": now},
	})
	if err != nil {
		return fmt.Errorf("failed to unlock round: %w", err)
	}
	if result.MatchedCount == 0 {
		return fmt.Errorf("round not found")
	}
	return nil
}

// DeleteRound refuses when the round has scores; otherwise it also removes the round's criteria
// and judge assignments so nothing is left pointing at a missing round.
func (h *RoundCommandHandler) DeleteRound(ctx context.Context, id primitive.ObjectID) error {
	if h.integrity != nil {
		n, err := h.integrity.ScoresForRound(ctx, id)
		if err != nil {
			return err
		}
		if n > 0 {
			return conflict("Judges have already submitted %s in this round, so deleting it would change the results.", plural(n, "score", "scores"))
		}
	}

	result, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete round: %w", err)
	}

	if result.DeletedCount == 0 {
		return fmt.Errorf("round not found")
	}

	if h.integrity != nil {
		return h.integrity.RemoveRoundDependents(ctx, id)
	}
	return nil
}
