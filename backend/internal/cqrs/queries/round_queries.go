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

type RoundQueryHandler struct {
	collection *mongo.Collection
}

func NewRoundQueryHandler(collection *mongo.Collection) *RoundQueryHandler {
	return &RoundQueryHandler{collection: collection}
}

func (h *RoundQueryHandler) GetRoundByID(ctx context.Context, id primitive.ObjectID) (*models.Round, error) {
	var round models.Round
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&round)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("round not found")
		}
		return nil, fmt.Errorf("failed to get round: %w", err)
	}

	return &round, nil
}

func (h *RoundQueryHandler) GetAllRounds(ctx context.Context) ([]*models.Round, error) {
	opts := options.Find().SetSort(bson.D{{Key: "order", Value: 1}})
	cursor, err := h.collection.Find(ctx, bson.M{}, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get rounds: %w", err)
	}
	defer cursor.Close(ctx)

	var rounds []*models.Round
	if err = cursor.All(ctx, &rounds); err != nil {
		return nil, fmt.Errorf("failed to decode rounds: %w", err)
	}

	return rounds, nil
}

func (h *RoundQueryHandler) GetActiveRounds(ctx context.Context) ([]*models.Round, error) {
	opts := options.Find().SetSort(bson.D{{Key: "order", Value: 1}})
	// Show judges "Live" and "Completed" rounds. "Upcoming" are hidden.
	// Use case-insensitive regex to match status regardless of capitalization
	filter := bson.M{
		"$or": []bson.M{
			{"status": bson.M{"$regex": "^live$", "$options": "i"}},
			{"status": bson.M{"$regex": "^completed$", "$options": "i"}},
		},
	}

	cursor, err := h.collection.Find(ctx, filter, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get active rounds: %w", err)
	}
	defer cursor.Close(ctx)

	var rounds []*models.Round
	if err = cursor.All(ctx, &rounds); err != nil {
		return nil, fmt.Errorf("failed to decode active rounds: %w", err)
	}

	return rounds, nil
}

// GetActiveRoundsForJudge returns only the active rounds (Live/Completed) that the judge is assigned to
func (h *RoundQueryHandler) GetActiveRoundsForJudge(ctx context.Context, judgeCollection *mongo.Collection, judgeID primitive.ObjectID) ([]*models.Round, error) {
	// First, get the judge to retrieve their assigned round IDs
	var judge models.Judge
	err := judgeCollection.FindOne(ctx, bson.M{"_id": judgeID}).Decode(&judge)
	if err != nil {
		return nil, fmt.Errorf("failed to get judge: %w", err)
	}

	// If judge has no assigned rounds, return empty list
	if len(judge.RoundIDs) == 0 {
		return []*models.Round{}, nil
	}

	opts := options.Find().SetSort(bson.D{{Key: "order", Value: 1}})
	// Filter by: (1) Active status (Live/Completed) AND (2) Assigned to this judge
	filter := bson.M{
		"$and": []bson.M{
			{
				"$or": []bson.M{
					{"status": bson.M{"$regex": "^live$", "$options": "i"}},
					{"status": bson.M{"$regex": "^completed$", "$options": "i"}},
				},
			},
			{
				"_id": bson.M{"$in": judge.RoundIDs},
			},
		},
	}

	cursor, err := h.collection.Find(ctx, filter, opts)
	if err != nil {
		return nil, fmt.Errorf("failed to get active rounds for judge: %w", err)
	}
	defer cursor.Close(ctx)

	var rounds []*models.Round
	if err = cursor.All(ctx, &rounds); err != nil {
		return nil, fmt.Errorf("failed to decode active rounds for judge: %w", err)
	}

	return rounds, nil
}
