package commands

import (
	"context"
	"fmt"
	"time"

	"pageant-tabulation/internal/domain/models"
	"pageant-tabulation/internal/services"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type ScoreCommandHandler struct {
	collection         *mongo.Collection
	criteriaCollection *mongo.Collection
	roundCollection    *mongo.Collection
	auditService       *services.AuditService
}

func NewScoreCommandHandler(collection *mongo.Collection, criteriaCollection *mongo.Collection, roundCollection *mongo.Collection, auditService *services.AuditService) *ScoreCommandHandler {
	return &ScoreCommandHandler{
		collection:         collection,
		criteriaCollection: criteriaCollection,
		roundCollection:    roundCollection,
		auditService:       auditService,
	}
}

func (h *ScoreCommandHandler) CreateScore(ctx context.Context, score *models.Score) error {
	// Validate score range and round status
	if err := h.validateScoreRequest(ctx, score); err != nil {
		return err
	}

	now := time.Now()
	score.UpdatedAt = now

	// Define filter for upsert (find existing score for this combination)
	filter := bson.M{
		"contestant_id": score.ContestantID,
		"judge_id":      score.JudgeID,
		"criteria_id":   score.CriteriaID,
		"round_id":      score.RoundID,
	}

	// Get existing score for audit logging
	var existingScore models.Score
	existingErr := h.collection.FindOne(ctx, filter).Decode(&existingScore)
	isUpdate := existingErr == nil

	// Prepare update document
	update := bson.M{
		"$set": bson.M{
			"score":      score.Score,
			"comments":   score.Comments,
			"updated_at": now,
		},
		"$setOnInsert": bson.M{
			"contestant_id": score.ContestantID,
			"judge_id":      score.JudgeID,
			"criteria_id":   score.CriteriaID,
			"round_id":      score.RoundID,
			"created_at":    now,
		},
	}

	// Perform atomic upsert
	opts := options.Update().SetUpsert(true)
	result, err := h.collection.UpdateOne(ctx, filter, update, opts)
	if err != nil {
		return fmt.Errorf("failed to upsert score: %w", err)
	}

	// Set the ID for audit logging
	if result.UpsertedID != nil {
		score.ID = result.UpsertedID.(primitive.ObjectID)
		score.CreatedAt = now
	} else {
		score.ID = existingScore.ID
		score.CreatedAt = existingScore.CreatedAt
	}

	// Audit logging
	if h.auditService != nil {
		if isUpdate {
			h.auditService.LogScoreChange(ctx, "update", score.ID, score.JudgeID, &existingScore, score)
		} else {
			h.auditService.LogScoreChange(ctx, "create", score.ID, score.JudgeID, nil, score)
		}
	}

	return nil
}

func (h *ScoreCommandHandler) UpdateScore(ctx context.Context, id primitive.ObjectID, score *models.Score) error {
	// Validate score range and round status
	if err := h.validateScoreRequest(ctx, score); err != nil {
		return err
	}

	// Get old score for audit log
	var oldScore models.Score
	if h.auditService != nil {
		h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&oldScore)
	}

	score.UpdatedAt = time.Now()

	update := bson.M{
		"$set": bson.M{
			"score":      score.Score,
			"comments":   score.Comments,
			"updated_at": score.UpdatedAt,
		},
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return fmt.Errorf("failed to update score: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("score not found")
	}

	// Audit log for update
	if h.auditService != nil {
		h.auditService.LogScoreChange(ctx, "update", id, score.JudgeID, &oldScore, score)
	}

	return nil
}

func (h *ScoreCommandHandler) UpdateScoreByComposite(ctx context.Context, contestantID, judgeID, criteriaID primitive.ObjectID, score *models.Score) error {
	// Validate score range and round status
	if err := h.validateScoreRequest(ctx, score); err != nil {
		return err
	}

	score.UpdatedAt = time.Now()

	update := bson.M{
		"$set": bson.M{
			"score":      score.Score,
			"comments":   score.Comments,
			"updated_at": score.UpdatedAt,
		},
	}

	filter := bson.M{
		"contestant_id": contestantID,
		"judge_id":      judgeID,
		"criteria_id":   criteriaID,
	}

	result, err := h.collection.UpdateOne(ctx, filter, update)
	if err != nil {
		return fmt.Errorf("failed to update score: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("score not found")
	}

	return nil
}

func (h *ScoreCommandHandler) DeleteScore(ctx context.Context, id primitive.ObjectID) error {
	// Get old score for audit log
	var oldScore models.Score
	if h.auditService != nil {
		h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&oldScore)
	}

	result, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete score: %w", err)
	}

	if result.DeletedCount == 0 {
		return fmt.Errorf("score not found")
	}

	// Audit log for deletion
	if h.auditService != nil {
		h.auditService.LogScoreChange(ctx, "delete", id, oldScore.JudgeID, &oldScore, nil)
	}

	return nil
}

// validateScoreRequest ensures score is within valid range and round is active
func (h *ScoreCommandHandler) validateScoreRequest(ctx context.Context, score *models.Score) error {
	// Get the criteria to check max_score
	var criteria models.Criteria
	err := h.criteriaCollection.FindOne(ctx, bson.M{"_id": score.CriteriaID}).Decode(&criteria)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return fmt.Errorf("criteria not found")
		}
		return fmt.Errorf("failed to get criteria: %w", err)
	}

	// Validate score is within range
	if score.Score < 0 {
		return fmt.Errorf("score cannot be negative")
	}

	if score.Score > criteria.MaxScore {
		return fmt.Errorf("score %.2f exceeds maximum allowed score of %.2f for this criterion", score.Score, criteria.MaxScore)
	}

	// Validate Round Status
	var round models.Round
	err = h.roundCollection.FindOne(ctx, bson.M{"_id": criteria.RoundID}).Decode(&round)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return fmt.Errorf("round not found")
		}
		return fmt.Errorf("failed to get round: %w", err)
	}

	if round.Status == "Completed" {
		return fmt.Errorf("cannot modify scores for a completed round")
	}

	if round.IsLocked {
		return fmt.Errorf("scoring is locked for this round")
	}

	// Populate RoundID on the score from criteria
	score.RoundID = criteria.RoundID

	return nil
}
