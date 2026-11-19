package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo/options"
)

func (h *ScoreQueryHandler) GetAllAwards(ctx context.Context) ([]models.Award, error) {
	cursor, err := h.db.Collection("awards").Find(ctx, bson.M{}, options.Find().SetSort(bson.D{{Key: "created_at", Value: 1}}))
	if err != nil {
		return nil, fmt.Errorf("failed to get awards: %w", err)
	}
	defer cursor.Close(ctx)
	awards := []models.Award{}
	if err := cursor.All(ctx, &awards); err != nil {
		return nil, fmt.Errorf("failed to decode awards: %w", err)
	}
	return awards, nil
}

// AwardResults works out the current leaders of every award. A criterion award compares the
// points judges gave for that criterion; a round award compares the weighted round score.
// Tie-break rules are not applied: a tie for a special award is the organizer's call.
func (h *ScoreQueryHandler) AwardResults(ctx context.Context) ([]models.AwardResult, error) {
	awards, err := h.GetAllAwards(ctx)
	if err != nil {
		return nil, err
	}

	results := make([]models.AwardResult, 0, len(awards))
	for _, award := range awards {
		result := models.AwardResult{Award: award, Standings: []*models.ScoreAggregate{}}
		collection := map[string]string{"criterion": "criteria", "round": "rounds"}[award.SourceType]
		var source struct {
			Name string `bson:"name"`
		}
		if err := h.db.Collection(collection).FindOne(ctx, bson.M{"_id": award.SourceID}).Decode(&source); err != nil {
			result.Missing = true
			results = append(results, result)
			continue
		}
		result.SourceName = source.Name

		var scores []*models.ScoreAggregate
		if award.SourceType == "round" {
			scores, err = h.GetScoresByRoundReport(ctx, &award.SourceID)
		} else {
			scores, err = h.GetScoresByCriteriaReport(ctx, &award.SourceID)
			for _, s := range scores {
				s.WeightedScore = s.TotalScore
			}
		}
		if err != nil {
			return nil, err
		}

		if award.Division != "" && award.Division != "All" {
			kept := scores[:0]
			for _, s := range scores {
				if equalFold(s.Category, award.Division) {
					kept = append(kept, s)
				}
			}
			scores = kept
		}
		ranked, err := h.rankWith(ctx, scores, GroupOverall, nil)
		if err != nil {
			return nil, err
		}
		for _, s := range ranked {
			if s.Rank <= 3 {
				result.Standings = append(result.Standings, s)
			}
		}
		results = append(results, result)
	}
	return results, nil
}
