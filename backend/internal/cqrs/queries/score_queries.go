package queries

import (
	"context"
	"fmt"
	"strings"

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
			{Key: "contestant_status", Value: bson.D{{Key: "$first", Value: "$contestant.status"}}},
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

	return h.Rank(ctx, results, GroupOverall)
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
			{Key: "contestant_status", Value: bson.D{{Key: "$first", Value: "$contestant.status"}}},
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

	return h.Rank(ctx, results, GroupByRound)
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
			{Key: "contestant_status", Value: bson.D{{Key: "$first", Value: "$contestant.status"}}},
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

	return h.Rank(ctx, results, GroupByCut)
}

// judgePanels counts the judges assigned to each round, plus all judges for rounds nobody is
// assigned to (scores from before judges were assigned to rounds).
func (h *ScoreQueryHandler) judgePanels(ctx context.Context) (map[primitive.ObjectID]float64, float64, error) {
	all, err := h.db.Collection("judges").CountDocuments(ctx, bson.M{})
	if err != nil {
		return nil, 0, fmt.Errorf("failed to count judges: %w", err)
	}
	cursor, err := h.db.Collection("judges").Aggregate(ctx, mongo.Pipeline{
		{{Key: "$unwind", Value: "$round_ids"}},
		{{Key: "$group", Value: bson.D{{Key: "_id", Value: "$round_ids"}, {Key: "n", Value: bson.D{{Key: "$sum", Value: 1}}}}}},
	})
	if err != nil {
		return nil, 0, fmt.Errorf("failed to count judges per round: %w", err)
	}
	defer cursor.Close(ctx)
	panels := map[primitive.ObjectID]float64{}
	for cursor.Next(ctx) {
		var row struct {
			ID primitive.ObjectID `bson:"_id"`
			N  int                `bson:"n"`
		}
		if err := cursor.Decode(&row); err != nil {
			return nil, 0, fmt.Errorf("failed to decode judge count: %w", err)
		}
		panels[row.ID] = float64(row.N)
	}
	return panels, float64(all), cursor.Err()
}

func panelFor(panels map[primitive.ObjectID]float64, all float64, roundID primitive.ObjectID) float64 {
	if n := panels[roundID]; n > 0 {
		return n
	}
	return all
}

// CalculateTheoreticalMaxWeightedScore is the most a contestant could score across all rounds:
// every criterion's maximum × criterion weight × round weight × the judges scoring that round.
// A division with rounds of its own (a separate contest) counts only those rounds; any other
// division, or none, counts the rounds open to everyone.
func (h *ScoreQueryHandler) CalculateTheoreticalMaxWeightedScore(ctx context.Context, division string) (float64, error) {
	panels, all, err := h.judgePanels(ctx)
	if err != nil || all == 0 {
		return 0, err
	}

	cursor, err := h.db.Collection("criteria").Aggregate(ctx, mongo.Pipeline{
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "rounds"},
			{Key: "localField", Value: "round_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "round"},
		}}},
		{{Key: "$unwind", Value: "$round"}},
	})
	if err != nil {
		return 0, fmt.Errorf("failed to aggregate criteria: %w", err)
	}
	defer cursor.Close(ctx)

	type row struct {
		MaxScore float64 `bson:"max_score"`
		Weight   float64 `bson:"weight"`
		Round    struct {
			ID       primitive.ObjectID `bson:"_id"`
			Weight   float64            `bson:"weight"`
			Division string             `bson:"division"`
		} `bson:"round"`
	}
	var rows []row
	if err := cursor.All(ctx, &rows); err != nil {
		return 0, fmt.Errorf("failed to decode criteria: %w", err)
	}

	contest := ""
	for _, r := range rows {
		if r.Round.Division != "" && strings.EqualFold(r.Round.Division, division) {
			contest = r.Round.Division
			break
		}
	}
	var totalMax float64
	for _, r := range rows {
		if !strings.EqualFold(r.Round.Division, contest) {
			continue
		}
		totalMax += r.MaxScore * (r.Weight / 100) * (r.Round.Weight / 100) * panelFor(panels, all, r.Round.ID)
	}
	return totalMax, nil
}

// CalculateTheoreticalMaxWeightedScoreForRound is the most a contestant could score in one round
// (or in every round, when roundID is nil). Round weight is not applied to a single round.
func (h *ScoreQueryHandler) CalculateTheoreticalMaxWeightedScoreForRound(ctx context.Context, roundID *primitive.ObjectID) (float64, error) {
	panels, all, err := h.judgePanels(ctx)
	if err != nil || all == 0 {
		return 0, err
	}

	criteriaFilter := bson.M{}
	if roundID != nil {
		criteriaFilter["round_id"] = *roundID
	}
	cursor, err := h.db.Collection("criteria").Find(ctx, criteriaFilter)
	if err != nil {
		return 0, fmt.Errorf("failed to find criteria: %w", err)
	}
	defer cursor.Close(ctx)

	var totalMax float64
	for cursor.Next(ctx) {
		var criteria struct {
			MaxScore float64            `bson:"max_score"`
			Weight   float64            `bson:"weight"`
			RoundID  primitive.ObjectID `bson:"round_id"`
		}
		if err := cursor.Decode(&criteria); err != nil {
			return 0, fmt.Errorf("failed to decode criteria: %w", err)
		}
		totalMax += criteria.MaxScore * (criteria.Weight / 100) * panelFor(panels, all, criteria.RoundID)
	}
	return totalMax, cursor.Err()
}

// CalculateTheoreticalMaxWeightedScoreForCut is the most a contestant could score in a cut's
// rounds (or in every cut, when cutID is nil). Round weights are applied.
func (h *ScoreQueryHandler) CalculateTheoreticalMaxWeightedScoreForCut(ctx context.Context, cutID *primitive.ObjectID) (float64, error) {
	panels, all, err := h.judgePanels(ctx)
	if err != nil || all == 0 {
		return 0, err
	}

	roundFilter := bson.M{}
	if cutID != nil {
		roundFilter["cut_id"] = *cutID
	}
	cursor, err := h.db.Collection("rounds").Aggregate(ctx, mongo.Pipeline{
		{{Key: "$match", Value: roundFilter}},
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "criteria"},
			{Key: "localField", Value: "_id"},
			{Key: "foreignField", Value: "round_id"},
			{Key: "as", Value: "criteria"},
		}}},
		{{Key: "$unwind", Value: "$criteria"}},
	})
	if err != nil {
		return 0, fmt.Errorf("failed to aggregate rounds: %w", err)
	}
	defer cursor.Close(ctx)

	var totalMax float64
	for cursor.Next(ctx) {
		var result struct {
			ID       primitive.ObjectID `bson:"_id"`
			Weight   float64            `bson:"weight"`
			Criteria struct {
				MaxScore float64 `bson:"max_score"`
				Weight   float64 `bson:"weight"`
			} `bson:"criteria"`
		}
		if err := cursor.Decode(&result); err != nil {
			return 0, fmt.Errorf("failed to decode round: %w", err)
		}
		totalMax += result.Criteria.MaxScore * (result.Criteria.Weight / 100) * (result.Weight / 100) * panelFor(panels, all, result.ID)
	}
	return totalMax, cursor.Err()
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
