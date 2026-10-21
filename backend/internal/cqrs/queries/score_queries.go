package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type ScoreQueryHandler struct {
	collection *mongo.Collection
	db         *mongo.Database
}

func NewScoreQueryHandler(collection *mongo.Collection, db *mongo.Database) *ScoreQueryHandler {
	return &ScoreQueryHandler{
		collection: collection,
		db:         db,
	}
}

func (h *ScoreQueryHandler) GetScoreByID(ctx context.Context, id primitive.ObjectID) (*models.Score, error) {
	var score models.Score
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&score)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("score not found")
		}
		return nil, fmt.Errorf("failed to get score: %w", err)
	}

	return &score, nil
}

func (h *ScoreQueryHandler) GetScoresByJudge(ctx context.Context, judgeID primitive.ObjectID) ([]*models.Score, error) {
	cursor, err := h.collection.Find(ctx, bson.M{"judge_id": judgeID})
	if err != nil {
		return nil, fmt.Errorf("failed to get scores: %w", err)
	}
	defer cursor.Close(ctx)

	var scores []*models.Score
	if err = cursor.All(ctx, &scores); err != nil {
		return nil, fmt.Errorf("failed to decode scores: %w", err)
	}

	return scores, nil
}

func (h *ScoreQueryHandler) GetScoresByContestant(ctx context.Context, contestantID primitive.ObjectID) ([]*models.Score, error) {
	cursor, err := h.collection.Find(ctx, bson.M{"contestant_id": contestantID})
	if err != nil {
		return nil, fmt.Errorf("failed to get scores: %w", err)
	}
	defer cursor.Close(ctx)

	var scores []*models.Score
	if err = cursor.All(ctx, &scores); err != nil {
		return nil, fmt.Errorf("failed to decode scores: %w", err)
	}

	return scores, nil
}

// GetAllScores returns all scores in the system (for monitoring)
func (h *ScoreQueryHandler) GetAllScores(ctx context.Context) ([]*models.Score, error) {
	cursor, err := h.collection.Find(ctx, bson.M{})
	if err != nil {
		return nil, fmt.Errorf("failed to get all scores: %w", err)
	}
	defer cursor.Close(ctx)

	var scores []*models.Score
	if err = cursor.All(ctx, &scores); err != nil {
		return nil, fmt.Errorf("failed to decode scores: %w", err)
	}

	return scores, nil
}

func (h *ScoreQueryHandler) GetScoresByCriteria(ctx context.Context, criteriaID primitive.ObjectID) ([]*models.Score, error) {
	cursor, err := h.collection.Find(ctx, bson.M{"criteria_id": criteriaID})
	if err != nil {
		return nil, fmt.Errorf("failed to get scores: %w", err)
	}
	defer cursor.Close(ctx)

	var scores []*models.Score
	if err = cursor.All(ctx, &scores); err != nil {
		return nil, fmt.Errorf("failed to decode scores: %w", err)
	}

	return scores, nil
}

// GetTotalScoresByContestant returns aggregated scores for all contestants
func (h *ScoreQueryHandler) GetTotalScoresByContestant(ctx context.Context) ([]*models.ScoreAggregate, error) {
	pipeline := mongo.Pipeline{
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "contestants"},
			{Key: "localField", Value: "contestant_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "contestant"},
		}}},
		{{Key: "$unwind", Value: "$contestant"}},
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "criteria_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "criteria"},
		}}},
		{{Key: "$unwind", Value: "$criteria"}},
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "rounds"},
			{Key: "localField", Value: "criteria.round_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "round"},
		}}},
		{{Key: "$unwind", Value: "$round"}},
		{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: "$contestant_id"},
			{Key: "contestant_name", Value: bson.D{{Key: "$first", Value: "$contestant.name"}}},
			{Key: "category", Value: bson.D{{Key: "$first", Value: "$contestant.category"}}},
			{Key: "pageant_number", Value: bson.D{{Key: "$first", Value: "$contestant.pageant_number"}}},
			{Key: "total_score", Value: bson.D{{Key: "$sum", Value: "$score"}}},
			{Key: "weighted_score", Value: bson.D{{Key: "$sum", Value: bson.D{
				{Key: "$multiply", Value: bson.A{
					"$score",
					bson.D{{Key: "$divide", Value: bson.A{"$criteria.weight", 100}}},
					bson.D{{Key: "$divide", Value: bson.A{"$round.weight", 100}}},
				}},
			}}}},
			{Key: "average_score", Value: bson.D{{Key: "$avg", Value: "$score"}}},
		}}},
		{{Key: "$sort", Value: bson.D{{Key: "weighted_score", Value: -1}}}},
	}

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, fmt.Errorf("failed to aggregate scores: %w", err)
	}
	defer cursor.Close(ctx)

	var results []*models.ScoreAggregate
	for cursor.Next(ctx) {
		var result models.ScoreAggregate
		if err := cursor.Decode(&result); err != nil {
			return nil, fmt.Errorf("failed to decode aggregate: %w", err)
		}
		result.ContestantID = cursor.Current.Lookup("_id").ObjectID()
		results = append(results, &result)
	}

	// Add ranking and tie detection
	for i, result := range results {
		result.Rank = i + 1
	}
	for i := 1; i < len(results); i++ {
		if results[i].WeightedScore == results[i-1].WeightedScore {
			results[i].IsTied = true
			results[i-1].IsTied = true
		}
	}

	return results, nil
}

// GetScoresByJudgeReport returns detailed scoring by judge
func (h *ScoreQueryHandler) GetScoresByJudgeReport(ctx context.Context, judgeID *primitive.ObjectID) ([]*models.ScoreAggregate, error) {
	matchStage := bson.D{}
	if judgeID != nil {
		matchStage = bson.D{{Key: "$match", Value: bson.D{{Key: "judge_id", Value: *judgeID}}}}
	}

	pipeline := mongo.Pipeline{}
	if len(matchStage) > 0 {
		pipeline = append(pipeline, matchStage)
	}

	pipeline = append(pipeline,
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "contestants"},
			{Key: "localField", Value: "contestant_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "contestant"},
		}}},
		bson.D{{Key: "$unwind", Value: "$contestant"}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "judges"},
			{Key: "localField", Value: "judge_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "judge"},
		}}},
		bson.D{{Key: "$unwind", Value: "$judge"}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "criteria_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "criteria"},
		}}},
		bson.D{{Key: "$unwind", Value: "$criteria"}},
		bson.D{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: bson.D{
				{Key: "judge_id", Value: "$judge_id"},
				{Key: "contestant_id", Value: "$contestant_id"},
			}},
			{Key: "judge_id", Value: bson.D{{Key: "$first", Value: "$judge_id"}}},
			{Key: "judge_name", Value: bson.D{{Key: "$first", Value: "$judge.name"}}},
			{Key: "contestant_id", Value: bson.D{{Key: "$first", Value: "$contestant_id"}}},
			{Key: "contestant_name", Value: bson.D{{Key: "$first", Value: "$contestant.name"}}},
			{Key: "category", Value: bson.D{{Key: "$first", Value: "$contestant.category"}}},
			{Key: "pageant_number", Value: bson.D{{Key: "$first", Value: "$contestant.pageant_number"}}},
			{Key: "total_score", Value: bson.D{{Key: "$sum", Value: "$score"}}},
			{Key: "average_score", Value: bson.D{{Key: "$avg", Value: "$score"}}},
		}}},
		bson.D{{Key: "$sort", Value: bson.D{{Key: "total_score", Value: -1}}}},
	)

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, fmt.Errorf("failed to aggregate scores: %w", err)
	}
	defer cursor.Close(ctx)

	var results []*models.ScoreAggregate
	if err = cursor.All(ctx, &results); err != nil {
		return nil, fmt.Errorf("failed to decode aggregates: %w", err)
	}

	return results, nil
}

// GetScoresByCriteriaReport returns scoring breakdown by criteria
func (h *ScoreQueryHandler) GetScoresByCriteriaReport(ctx context.Context, criteriaID *primitive.ObjectID) ([]*models.ScoreAggregate, error) {
	matchStage := bson.D{}
	if criteriaID != nil {
		matchStage = bson.D{{Key: "$match", Value: bson.D{{Key: "criteria_id", Value: *criteriaID}}}}
	}

	pipeline := mongo.Pipeline{}
	if len(matchStage) > 0 {
		pipeline = append(pipeline, matchStage)
	}

	pipeline = append(pipeline,
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "contestants"},
			{Key: "localField", Value: "contestant_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "contestant"},
		}}},
		bson.D{{Key: "$unwind", Value: "$contestant"}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "criteria_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "criteria"},
		}}},
		bson.D{{Key: "$unwind", Value: "$criteria"}},
		bson.D{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: bson.D{
				{Key: "criteria_id", Value: "$criteria_id"},
				{Key: "contestant_id", Value: "$contestant_id"},
			}},
			{Key: "criteria_id", Value: bson.D{{Key: "$first", Value: "$criteria_id"}}},
			{Key: "criteria_name", Value: bson.D{{Key: "$first", Value: "$criteria.name"}}},
			{Key: "contestant_id", Value: bson.D{{Key: "$first", Value: "$contestant_id"}}},
			{Key: "contestant_name", Value: bson.D{{Key: "$first", Value: "$contestant.name"}}},
			{Key: "category", Value: bson.D{{Key: "$first", Value: "$contestant.category"}}},
			{Key: "pageant_number", Value: bson.D{{Key: "$first", Value: "$contestant.pageant_number"}}},
			{Key: "total_score", Value: bson.D{{Key: "$sum", Value: "$score"}}},
			{Key: "average_score", Value: bson.D{{Key: "$avg", Value: "$score"}}},
		}}},
		bson.D{{Key: "$sort", Value: bson.D{{Key: "total_score", Value: -1}}}},
	)

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, fmt.Errorf("failed to aggregate scores: %w", err)
	}
	defer cursor.Close(ctx)

	var results []*models.ScoreAggregate
	if err = cursor.All(ctx, &results); err != nil {
		return nil, fmt.Errorf("failed to decode aggregates: %w", err)
	}

	return results, nil
}

// GetScoresByRoundReport returns scoring breakdown by round
func (h *ScoreQueryHandler) GetScoresByRoundReport(ctx context.Context, roundID *primitive.ObjectID) ([]*models.ScoreAggregate, error) {
	// First, join with criteria to filter by round
	pipeline := mongo.Pipeline{
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "criteria_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "criteria"},
		}}},
		bson.D{{Key: "$unwind", Value: "$criteria"}},
	}

	// Add match stage if roundID is provided
	if roundID != nil {
		pipeline = append(pipeline, bson.D{{Key: "$match", Value: bson.D{{Key: "criteria.round_id", Value: *roundID}}}})
	}

	// Continue with aggregation
	pipeline = append(pipeline,
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "contestants"},
			{Key: "localField", Value: "contestant_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "contestant"},
		}}},
		bson.D{{Key: "$unwind", Value: "$contestant"}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "rounds"},
			{Key: "localField", Value: "criteria.round_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "round"},
		}}},
		bson.D{{Key: "$unwind", Value: "$round"}},
		bson.D{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: bson.D{
				{Key: "round_id", Value: "$criteria.round_id"},
				{Key: "contestant_id", Value: "$contestant_id"},
			}},
			{Key: "round_id", Value: bson.D{{Key: "$first", Value: "$criteria.round_id"}}},
			{Key: "round_name", Value: bson.D{{Key: "$first", Value: "$round.name"}}},
			{Key: "contestant_id", Value: bson.D{{Key: "$first", Value: "$contestant_id"}}},
			{Key: "contestant_name", Value: bson.D{{Key: "$first", Value: "$contestant.name"}}},
			{Key: "category", Value: bson.D{{Key: "$first", Value: "$contestant.category"}}},
			{Key: "pageant_number", Value: bson.D{{Key: "$first", Value: "$contestant.pageant_number"}}},
			{Key: "total_score", Value: bson.D{{Key: "$sum", Value: "$score"}}},
			{Key: "weighted_score", Value: bson.D{{Key: "$sum", Value: bson.D{
				{Key: "$multiply", Value: bson.A{"$score", bson.D{{Key: "$divide", Value: bson.A{"$criteria.weight", 100}}}}},
			}}}},
			{Key: "average_score", Value: bson.D{{Key: "$avg", Value: "$score"}}},
		}}},
		bson.D{{Key: "$sort", Value: bson.D{{Key: "weighted_score", Value: -1}}}},
	)

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, fmt.Errorf("failed to aggregate scores: %w", err)
	}
	defer cursor.Close(ctx)

	var results []*models.ScoreAggregate
	for cursor.Next(ctx) {
		var result models.ScoreAggregate
		if err := cursor.Decode(&result); err != nil {
			return nil, fmt.Errorf("failed to decode aggregate: %w", err)
		}
		results = append(results, &result)
	}

	// Add ranking
	for i, result := range results {
		result.Rank = i + 1
	}

	return results, nil
}

// GetScoresByCutReport returns scoring breakdown by cut
func (h *ScoreQueryHandler) GetScoresByCutReport(ctx context.Context, cutID *primitive.ObjectID) ([]*models.ScoreAggregate, error) {
	// Start by joining with criteria
	pipeline := mongo.Pipeline{
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "criteria_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "criteria"},
		}}},
		bson.D{{Key: "$unwind", Value: "$criteria"}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "rounds"},
			{Key: "localField", Value: "criteria.round_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "round"},
		}}},
		bson.D{{Key: "$unwind", Value: "$round"}},
	}

	// Add match stage if cutID is provided
	if cutID != nil {
		pipeline = append(pipeline, bson.D{{Key: "$match", Value: bson.D{{Key: "round.cut_id", Value: *cutID}}}})
	}

	// Continue with aggregation
	pipeline = append(pipeline,
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "contestants"},
			{Key: "localField", Value: "contestant_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "contestant"},
		}}},
		bson.D{{Key: "$unwind", Value: "$contestant"}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "cuts"},
			{Key: "localField", Value: "round.cut_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "cut"},
		}}},
		bson.D{{Key: "$unwind", Value: "$cut"}},
		bson.D{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: bson.D{
				{Key: "cut_id", Value: "$round.cut_id"},
				{Key: "contestant_id", Value: "$contestant_id"},
			}},
			{Key: "cut_id", Value: bson.D{{Key: "$first", Value: "$round.cut_id"}}},
			{Key: "cut_name", Value: bson.D{{Key: "$first", Value: "$cut.name"}}},
			{Key: "contestant_id", Value: bson.D{{Key: "$first", Value: "$contestant_id"}}},
			{Key: "contestant_name", Value: bson.D{{Key: "$first", Value: "$contestant.name"}}},
			{Key: "category", Value: bson.D{{Key: "$first", Value: "$contestant.category"}}},
			{Key: "pageant_number", Value: bson.D{{Key: "$first", Value: "$contestant.pageant_number"}}},
			{Key: "total_score", Value: bson.D{{Key: "$sum", Value: "$score"}}},
			{Key: "weighted_score", Value: bson.D{{Key: "$sum", Value: bson.D{
				{Key: "$multiply", Value: bson.A{
					"$score",
					bson.D{{Key: "$divide", Value: bson.A{"$criteria.weight", 100}}},
					bson.D{{Key: "$divide", Value: bson.A{"$round.weight", 100}}},
				}},
			}}}},
			{Key: "average_score", Value: bson.D{{Key: "$avg", Value: "$score"}}},
		}}},
		bson.D{{Key: "$sort", Value: bson.D{{Key: "weighted_score", Value: -1}}}},
	)

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, fmt.Errorf("failed to aggregate scores: %w", err)
	}
	defer cursor.Close(ctx)

	var results []*models.ScoreAggregate
	for cursor.Next(ctx) {
		var result models.ScoreAggregate
		if err := cursor.Decode(&result); err != nil {
			return nil, fmt.Errorf("failed to decode aggregate: %w", err)
		}
		results = append(results, &result)
	}

	// Add ranking
	for i, result := range results {
		result.Rank = i + 1
	}

	return results, nil
}

// calculateTheoreticalMaxWeightedScore calculates the theoretical maximum weighted score
// based on the number of judges, criteria weights, round weights, and max scores
func (h *ScoreQueryHandler) CalculateTheoreticalMaxWeightedScore(ctx context.Context) (float64, error) {
	// Get total number of judges
	judgeCount, err := h.db.Collection("judges").CountDocuments(ctx, bson.M{})
	if err != nil {
		return 0, fmt.Errorf("failed to count judges: %w", err)
	}

	if judgeCount == 0 {
		return 0, nil // No judges, max score is 0
	}

	// Get all criteria with their rounds
	pipeline := mongo.Pipeline{
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "rounds"},
			{Key: "localField", Value: "round_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "round"},
		}}},
		{{Key: "$unwind", Value: "$round"}},
	}

	cursor, err := h.db.Collection("criteria").Aggregate(ctx, pipeline)
	if err != nil {
		return 0, fmt.Errorf("failed to aggregate criteria: %w", err)
	}
	defer cursor.Close(ctx)

	var totalMax float64
	for cursor.Next(ctx) {
		var result struct {
			MaxScore float64 `bson:"max_score"`
			Weight   float64 `bson:"weight"`
			Round    struct {
				Weight float64 `bson:"weight"`
			} `bson:"round"`
		}

		if err := cursor.Decode(&result); err != nil {
			return 0, fmt.Errorf("failed to decode criteria: %w", err)
		}

		// For each criteria: max_score × (criteria_weight/100) × (round_weight/100) × num_judges
		contribution := result.MaxScore * (result.Weight / 100) * (result.Round.Weight / 100) * float64(judgeCount)
		totalMax += contribution
	}

	if err := cursor.Err(); err != nil {
		return 0, fmt.Errorf("cursor error: %w", err)
	}

	return totalMax, nil
}

// CalculateTheoreticalMaxWeightedScoreForRound calculates the theoretical maximum for a specific round
// Note: When viewing a specific round, we don't apply round weight (only criteria weight)
// Round weight is only applied when aggregating across multiple rounds
func (h *ScoreQueryHandler) CalculateTheoreticalMaxWeightedScoreForRound(ctx context.Context, roundID *primitive.ObjectID) (float64, error) {
	// Get total number of judges
	judgeCount, err := h.db.Collection("judges").CountDocuments(ctx, bson.M{})
	if err != nil {
		return 0, fmt.Errorf("failed to count judges: %w", err)
	}

	if judgeCount == 0 {
		return 0, nil
	}

	// Build filter for criteria
	criteriaFilter := bson.M{}
	if roundID != nil {
		criteriaFilter["round_id"] = *roundID
	}

	// Get all criteria (optionally filtered by round)
	cursor, err := h.db.Collection("criteria").Find(ctx, criteriaFilter)
	if err != nil {
		return 0, fmt.Errorf("failed to find criteria: %w", err)
	}
	defer cursor.Close(ctx)

	var totalMax float64
	for cursor.Next(ctx) {
		var criteria struct {
			MaxScore float64 `bson:"max_score"`
			Weight   float64 `bson:"weight"`
		}

		if err := cursor.Decode(&criteria); err != nil {
			return 0, fmt.Errorf("failed to decode criteria: %w", err)
		}

		// For single round view: max_score × (criteria_weight/100) × num_judges
		// NO round weight applied - that's only for cross-round aggregation
		contribution := criteria.MaxScore * (criteria.Weight / 100) * float64(judgeCount)
		totalMax += contribution
	}

	if err := cursor.Err(); err != nil {
		return 0, fmt.Errorf("cursor error: %w", err)
	}

	return totalMax, nil
}

// CalculateTheoreticalMaxWeightedScoreForCut calculates the theoretical maximum for a specific cut
// Note: Cuts contain multiple rounds, so round weights ARE applied here
func (h *ScoreQueryHandler) CalculateTheoreticalMaxWeightedScoreForCut(ctx context.Context, cutID *primitive.ObjectID) (float64, error) {
	// Get total number of judges
	judgeCount, err := h.db.Collection("judges").CountDocuments(ctx, bson.M{})
	if err != nil {
		return 0, fmt.Errorf("failed to count judges: %w", err)
	}

	if judgeCount == 0 {
		return 0, nil
	}

	// Build filter for rounds in this cut
	roundFilter := bson.M{}
	if cutID != nil {
		roundFilter["cut_id"] = *cutID
	}

	// Get all rounds in the cut, then get their criteria
	pipeline := mongo.Pipeline{
		{{Key: "$match", Value: roundFilter}},
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "_id"},
			{Key: "foreignField", Value: "round_id"},
			{Key: "as", Value: "criteria"},
		}}},
		{{Key: "$unwind", Value: "$criteria"}},
	}

	cursor, err := h.db.Collection("rounds").Aggregate(ctx, pipeline)
	if err != nil {
		return 0, fmt.Errorf("failed to aggregate rounds: %w", err)
	}
	defer cursor.Close(ctx)

	var totalMax float64
	for cursor.Next(ctx) {
		var result struct {
			Weight   float64 `bson:"weight"`
			Criteria struct {
				MaxScore float64 `bson:"max_score"`
				Weight   float64 `bson:"weight"`
			} `bson:"criteria"`
		}

		if err := cursor.Decode(&result); err != nil {
			return 0, fmt.Errorf("failed to decode round: %w", err)
		}

		// For cut view: max_score × (criteria_weight/100) × (round_weight/100) × num_judges
		// Round weight IS applied because cuts contain multiple rounds
		contribution := result.Criteria.MaxScore * (result.Criteria.Weight / 100) * (result.Weight / 100) * float64(judgeCount)
		totalMax += contribution
	}

	if err := cursor.Err(); err != nil {
		return 0, fmt.Errorf("cursor error: %w", err)
	}

	return totalMax, nil
}

// GetScoresForCrossTab returns scores grouped by contestant and judge for a specific round
func (h *ScoreQueryHandler) GetScoresForCrossTab(ctx context.Context, roundID primitive.ObjectID) ([]bson.M, error) {
	pipeline := mongo.Pipeline{
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "criteria_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "criteria"},
		}}},
		bson.D{{Key: "$unwind", Value: "$criteria"}},
		bson.D{{Key: "$match", Value: bson.D{{Key: "criteria.round_id", Value: roundID}}}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "contestants"},
			{Key: "localField", Value: "contestant_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "contestant"},
		}}},
		bson.D{{Key: "$unwind", Value: "$contestant"}},
		bson.D{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "judges"},
			{Key: "localField", Value: "judge_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "judge"},
		}}},
		bson.D{{Key: "$unwind", Value: "$judge"}},
		bson.D{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: bson.D{
				{Key: "contestant_id", Value: "$contestant_id"},
				{Key: "judge_id", Value: "$judge_id"},
			}},
			{Key: "contestant_id", Value: bson.D{{Key: "$first", Value: "$contestant_id"}}},
			{Key: "contestant_name", Value: bson.D{{Key: "$first", Value: "$contestant.name"}}},
			{Key: "category", Value: bson.D{{Key: "$first", Value: "$contestant.category"}}},
			{Key: "pageant_number", Value: bson.D{{Key: "$first", Value: "$contestant.pageant_number"}}},
			{Key: "judge_id", Value: bson.D{{Key: "$first", Value: "$judge_id"}}},
			{Key: "judge_name", Value: bson.D{{Key: "$first", Value: "$judge.name"}}},
			{Key: "total_score", Value: bson.D{{Key: "$sum", Value: "$score"}}},
		}}},
		bson.D{{Key: "$sort", Value: bson.D{
			{Key: "pageant_number", Value: 1},
			{Key: "judge_name", Value: 1},
		}}},
	}

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)

	var results []bson.M
	if err = cursor.All(ctx, &results); err != nil {
		return nil, err
	}

	return results, nil
}
