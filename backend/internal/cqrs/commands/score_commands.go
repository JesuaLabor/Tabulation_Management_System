package commands

import (
	"context"
	"fmt"
	"strings"
	"time"

	"pageant-tabulation/internal/database"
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
	db                 *mongo.Database
	auditService       *services.AuditService
}

func NewScoreCommandHandler(collection *mongo.Collection, criteriaCollection *mongo.Collection, roundCollection *mongo.Collection, db *mongo.Database, auditService *services.AuditService) *ScoreCommandHandler {
	return &ScoreCommandHandler{
		collection:         collection,
		criteriaCollection: criteriaCollection,
		roundCollection:    roundCollection,
		db:                 db,
		auditService:       auditService,
	}
}

// CreateScore records (or replaces) the authenticated judge's score for one contestant and criterion.
func (h *ScoreCommandHandler) CreateScore(ctx context.Context, score *models.Score) error {
	// Validate score range and round status
	if err := h.validateScoreRequest(ctx, score); err != nil {
		return err
	}
	if err := h.validateParticipants(ctx, score); err != nil {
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

// UpdateScore changes the value and comments of an existing score. Only the judge who gave the
// score may change it, and the round checks use the stored score's criterion, never one supplied
// in the request, so a locked or finished round cannot be edited through another criterion.
func (h *ScoreCommandHandler) UpdateScore(ctx context.Context, id primitive.ObjectID, judgeID primitive.ObjectID, score *models.Score) error {
	var oldScore models.Score
	if err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&oldScore); err != nil {
		if err == mongo.ErrNoDocuments {
			return fmt.Errorf("score not found")
		}
		return fmt.Errorf("failed to get score: %w", err)
	}
	if oldScore.JudgeID != judgeID {
		return forbidden("You can only change your own scores.")
	}

	score.ContestantID = oldScore.ContestantID
	score.CriteriaID = oldScore.CriteriaID
	score.JudgeID = oldScore.JudgeID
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

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id, "judge_id": judgeID}, update)
	if err != nil {
		return fmt.Errorf("failed to update score: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("score not found")
	}

	score.ID = id
	score.CreatedAt = oldScore.CreatedAt
	if h.auditService != nil {
		h.auditService.LogScoreChange(ctx, "update", id, score.JudgeID, &oldScore, score)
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

// validateScoreRequest ensures the score is within range and its round is open for scoring.
func (h *ScoreCommandHandler) validateScoreRequest(ctx context.Context, score *models.Score) error {
	// Get the criteria to check max_score
	var criteria models.Criteria
	err := h.criteriaCollection.FindOne(ctx, bson.M{"_id": score.CriteriaID}).Decode(&criteria)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return invalid("This criterion no longer exists.")
		}
		return fmt.Errorf("failed to get criteria: %w", err)
	}

	// Validate score is within range
	if score.Score < 0 {
		return invalid("Scores can't be negative.")
	}

	if score.Score > criteria.MaxScore {
		return invalid("%s is above the maximum of %s for %s.", formatScore(score.Score), formatScore(criteria.MaxScore), criteria.Name)
	}

	// Validate Round Status
	var round models.Round
	err = h.roundCollection.FindOne(ctx, bson.M{"_id": criteria.RoundID}).Decode(&round)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return invalid("This criterion's round no longer exists.")
		}
		return fmt.Errorf("failed to get round: %w", err)
	}

	if round.IsLocked {
		return conflict("Scoring is locked for %s.", round.Name)
	}

	switch strings.ToLower(round.Status) {
	case "live":
	case "completed":
		return conflict("%s has ended, so its scores can no longer change.", round.Name)
	default:
		return conflict("%s isn't open for scoring yet.", round.Name)
	}

	// Populate RoundID on the score from criteria
	score.RoundID = criteria.RoundID

	return nil
}

// validateParticipants checks that the contestant exists and the judge is assigned to the round.
// Call it after validateScoreRequest, which fills in score.RoundID.
func (h *ScoreCommandHandler) validateParticipants(ctx context.Context, score *models.Score) error {
	if h.db == nil {
		return nil
	}

	var contestant models.Contestant
	if err := h.db.Collection("contestants").FindOne(ctx, bson.M{"_id": score.ContestantID}).Decode(&contestant); err != nil {
		if err == mongo.ErrNoDocuments {
			return invalid("This contestant no longer exists.")
		}
		return fmt.Errorf("failed to check contestant: %w", err)
	}

	var round models.Round
	if err := h.db.Collection("rounds").FindOne(ctx, bson.M{"_id": score.RoundID}).Decode(&round); err != nil && err != mongo.ErrNoDocuments {
		return fmt.Errorf("failed to check round: %w", err)
	}
	contests, err := database.ContestDivisions(ctx, h.db.Collection("rounds"))
	if err != nil {
		return fmt.Errorf("failed to check contests: %w", err)
	}
	if !round.Accepts(&contestant, contests) {
		if len(contestant.RoundIDs) > 0 {
			return invalid("%s isn't entered in %s.", contestant.Name, round.Name)
		}
		if round.Division != "" {
			return invalid("%s is only for the %s division.", round.Name, round.Division)
		}
		return invalid("%s is entered in the %s contest, not in %s.", contestant.Name, contestant.Category, round.Name)
	}

	var judge models.Judge
	if err := h.db.Collection("judges").FindOne(ctx, bson.M{"_id": score.JudgeID}).Decode(&judge); err != nil {
		if err == mongo.ErrNoDocuments {
			return forbidden("This judge no longer exists.")
		}
		return fmt.Errorf("failed to check judge: %w", err)
	}
	for _, roundID := range judge.RoundIDs {
		if roundID == score.RoundID {
			return nil
		}
	}
	return forbidden("You aren't assigned to score this round.")
}

func formatScore(v float64) string {
	return strings.TrimSuffix(strings.TrimRight(fmt.Sprintf("%.2f", v), "0"), ".")
}
