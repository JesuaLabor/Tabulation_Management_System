package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/database"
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

// ForJudge keeps the contestants a judge scores in at least one of their rounds, so a pageant
// judge never sees a singing contest's entrants and the other way round.
func (h *ContestantQueryHandler) ForJudge(ctx context.Context, judgeID primitive.ObjectID, contestants []*models.Contestant) ([]*models.Contestant, error) {
	db := h.collection.Database()
	var judge models.Judge
	if err := db.Collection("judges").FindOne(ctx, bson.M{"_id": judgeID}).Decode(&judge); err != nil {
		return nil, fmt.Errorf("failed to get judge: %w", err)
	}
	contests, err := database.ContestDivisions(ctx, db.Collection("rounds"))
	if err != nil {
		return nil, fmt.Errorf("failed to get contests: %w", err)
	}
	cursor, err := db.Collection("rounds").Find(ctx, bson.M{"_id": bson.M{"$in": judge.RoundIDs}})
	if err != nil {
		return nil, fmt.Errorf("failed to get rounds: %w", err)
	}
	var rounds []models.Round
	if err := cursor.All(ctx, &rounds); err != nil {
		return nil, fmt.Errorf("failed to decode rounds: %w", err)
	}
	kept := make([]*models.Contestant, 0, len(contestants))
	for _, c := range contestants {
		for _, r := range rounds {
			if r.Accepts(c, contests) {
				kept = append(kept, c)
				break
			}
		}
	}
	return kept, nil
}
