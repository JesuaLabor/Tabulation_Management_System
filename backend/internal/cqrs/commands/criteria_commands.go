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

type CriteriaCommandHandler struct {
	collection *mongo.Collection
	db         *mongo.Database
}

func NewCriteriaCommandHandler(collection *mongo.Collection, db *mongo.Database) *CriteriaCommandHandler {
	return &CriteriaCommandHandler{
		collection: collection,
		db:         db,
	}
}

func (h *CriteriaCommandHandler) integrity() *Integrity {
	return NewIntegrity(h.db)
}

func (h *CriteriaCommandHandler) CreateCriteria(ctx context.Context, criteria *models.Criteria) error {
	// Only check if weight exceeds 100% (allow building up to 100%)
	if err := h.validateWeightNotExceeding(ctx, criteria.RoundID, criteria.Weight, primitive.NilObjectID); err != nil {
		return err
	}

	criteria.ID = primitive.NewObjectID()
	criteria.CreatedAt = time.Now()
	criteria.UpdatedAt = time.Now()

	_, err := h.collection.InsertOne(ctx, criteria)
	if err != nil {
		return fmt.Errorf("failed to create criteria: %w", err)
	}

	return nil
}

func (h *CriteriaCommandHandler) UpdateCriteria(ctx context.Context, id primitive.ObjectID, criteria *models.Criteria) error {
	// Only check if weight exceeds 100% (allow building up to 100%)
	if err := h.validateWeightNotExceeding(ctx, criteria.RoundID, criteria.Weight, id); err != nil {
		return err
	}

	criteria.UpdatedAt = time.Now()

	update := bson.M{
		"$set": bson.M{
			"name":        criteria.Name,
			"description": criteria.Description,
			"max_score":   criteria.MaxScore,
			"weight":      criteria.Weight,
			"round_id":    criteria.RoundID,
			"updated_at":  criteria.UpdatedAt,
		},
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return fmt.Errorf("failed to update criteria: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("criteria not found")
	}

	return nil
}

func (h *CriteriaCommandHandler) DeleteCriteria(ctx context.Context, id primitive.ObjectID) error {
	if h.db != nil {
		n, err := h.integrity().ScoresForCriteria(ctx, id)
		if err != nil {
			return err
		}
		if n > 0 {
			return conflict("Judges have already submitted %s for this criterion, so deleting it would change the results.", plural(n, "score", "scores"))
		}
	}

	result, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete criteria: %w", err)
	}

	if result.DeletedCount == 0 {
		return fmt.Errorf("criteria not found")
	}

	return nil
}

// validateWeightNotExceeding ensures that the sum of weights for a round doesn't exceed 100%
func (h *CriteriaCommandHandler) validateWeightNotExceeding(ctx context.Context, roundID primitive.ObjectID, newWeight float64, excludeID primitive.ObjectID) error {
	// Build filter to get all criteria for this round except the one being updated
	filter := bson.M{"round_id": roundID}
	if !excludeID.IsZero() {
		filter["_id"] = bson.M{"$ne": excludeID}
	}

	cursor, err := h.collection.Find(ctx, filter)
	if err != nil {
		return fmt.Errorf("failed to validate weights: %w", err)
	}
	defer cursor.Close(ctx)

	var existingCriteria []*models.Criteria
	if err = cursor.All(ctx, &existingCriteria); err != nil {
		return fmt.Errorf("failed to decode criteria: %w", err)
	}

	// Calculate total weight including the new one
	totalWeight := newWeight
	for _, c := range existingCriteria {
		totalWeight += c.Weight
	}

	// Only reject if exceeds 100% (allow tolerance for floating point)
	if totalWeight > 100.01 {
		return fmt.Errorf("criteria weights cannot exceed 100%% for a round (current sum would be %.2f%%)", totalWeight)
	}

	return nil
}

// ValidateWeightsEqual100 checks if weights sum exactly to 100% for a round
func (h *CriteriaCommandHandler) ValidateWeightsEqual100(ctx context.Context, roundID primitive.ObjectID) (float64, error) {
	cursor, err := h.collection.Find(ctx, bson.M{"round_id": roundID})
	if err != nil {
		return 0, fmt.Errorf("failed to fetch criteria: %w", err)
	}
	defer cursor.Close(ctx)

	var criteria []*models.Criteria
	if err = cursor.All(ctx, &criteria); err != nil {
		return 0, fmt.Errorf("failed to decode criteria: %w", err)
	}

	totalWeight := 0.0
	for _, c := range criteria {
		totalWeight += c.Weight
	}

	return totalWeight, nil
}
