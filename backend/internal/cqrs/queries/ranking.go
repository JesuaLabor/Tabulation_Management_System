package queries

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

// GroupKey picks the ranking a result belongs to: overall, one round or one cut.
type GroupKey func(*models.ScoreAggregate) string

var (
	GroupOverall GroupKey = func(*models.ScoreAggregate) string { return "" }
	GroupByRound GroupKey = func(s *models.ScoreAggregate) string { return s.RoundID.Hex() }
	GroupByCut   GroupKey = func(s *models.ScoreAggregate) string { return s.CutID.Hex() }
)

// Scores are compared at 4 decimal places, so sums that differ only by floating-point noise
// count as a tie.
func comparable(v float64) float64 {
	return math.Round(v*1e4) / 1e4
}

// Rank orders results within each group by weighted score, settles ties with the configured
// tie-break rules and gives ties that remain a shared rank (1, 2, 2, 4). Groups keep the order in
// which they first appear.
func (h *ScoreQueryHandler) Rank(ctx context.Context, results []*models.ScoreAggregate, group GroupKey) ([]*models.ScoreAggregate, error) {
	rules, err := NewSettingsQueryHandler(h.db).TieBreakRules(ctx)
	if err != nil {
		return nil, err
	}
	return h.rankWith(ctx, results, group, rules)
}

func (h *ScoreQueryHandler) rankWith(ctx context.Context, results []*models.ScoreAggregate, group GroupKey, rules []models.TieBreakRule) ([]*models.ScoreAggregate, error) {
	var order []string
	groups := map[string][]*models.ScoreAggregate{}
	for _, r := range results {
		key := group(r)
		if _, seen := groups[key]; !seen {
			order = append(order, key)
		}
		groups[key] = append(groups[key], r)
	}

	breaker := &tieBreaker{h: h, rules: rules, values: map[int]map[primitive.ObjectID]float64{}}
	ranked := make([]*models.ScoreAggregate, 0, len(results))
	for _, key := range order {
		g := groups[key]
		sort.SliceStable(g, func(i, j int) bool {
			if wi, wj := comparable(g[i].WeightedScore), comparable(g[j].WeightedScore); wi != wj {
				return wi > wj
			}
			// Tied contestants keep a fixed order, so a printed result is the same every time.
			if g[i].PageantNumber != g[j].PageantNumber {
				return g[i].PageantNumber < g[j].PageantNumber
			}
			return g[i].ContestantName < g[j].ContestantName
		})

		standing := make(map[*models.ScoreAggregate]string, len(g))
		for start := 0; start < len(g); {
			end := start + 1
			for end < len(g) && comparable(g[end].WeightedScore) == comparable(g[start].WeightedScore) {
				end++
			}
			cluster := g[start:end]
			for _, r := range cluster {
				r.IsTied = false
				r.TieBreak = ""
				standing[r] = ""
			}
			if len(cluster) > 1 {
				if err := breaker.settle(ctx, cluster, standing); err != nil {
					return nil, err
				}
			}
			start = end
		}

		for i, r := range g {
			if i > 0 && comparable(g[i-1].WeightedScore) == comparable(r.WeightedScore) && standing[g[i-1]] == standing[r] {
				r.Rank = g[i-1].Rank
			} else {
				r.Rank = i + 1
			}
		}
		ranked = append(ranked, g...)
	}
	return ranked, nil
}

func equalFold(a, b string) bool {
	return strings.EqualFold(a, b)
}

// FilterByCategory keeps one division's results and ranks them again among themselves.
func (h *ScoreQueryHandler) FilterByCategory(ctx context.Context, results []*models.ScoreAggregate, category string, group GroupKey) ([]*models.ScoreAggregate, error) {
	if category == "" || category == "All" {
		return results, nil
	}
	filtered := make([]*models.ScoreAggregate, 0, len(results))
	for _, s := range results {
		if strings.EqualFold(s.Category, category) {
			filtered = append(filtered, s)
		}
	}
	return h.Rank(ctx, filtered, group)
}

type tieBreaker struct {
	h      *ScoreQueryHandler
	rules  []models.TieBreakRule
	values map[int]map[primitive.ObjectID]float64 // rule index → contestant → score
}

// settle orders a cluster of contestants who tie on the total. standing receives a key per
// contestant; contestants with equal keys are still tied.
func (b *tieBreaker) settle(ctx context.Context, cluster []*models.ScoreAggregate, standing map[*models.ScoreAggregate]string) error {
	if len(b.rules) == 0 {
		for _, r := range cluster {
			r.IsTied = true
		}
		return nil
	}

	vectors := make(map[*models.ScoreAggregate][]float64, len(cluster))
	for _, r := range cluster {
		vector := make([]float64, len(b.rules))
		for i := range b.rules {
			values, err := b.ruleValues(ctx, i)
			if err != nil {
				return err
			}
			vector[i] = comparable(values[r.ContestantID])
		}
		vectors[r] = vector
	}

	sort.SliceStable(cluster, func(i, j int) bool {
		a, c := vectors[cluster[i]], vectors[cluster[j]]
		for k := range a {
			if a[k] != c[k] {
				return a[k] > c[k]
			}
		}
		return false
	})

	// How many rules it took to separate everyone who could be separated.
	depth := 0
	for i := 1; i < len(cluster); i++ {
		a, c := vectors[cluster[i-1]], vectors[cluster[i]]
		for k := range a {
			if a[k] != c[k] {
				if k+1 > depth {
					depth = k + 1
				}
				break
			}
		}
	}
	names := make([]string, 0, len(b.rules))
	for _, rule := range b.rules {
		names = append(names, rule.Name)
	}

	for i, r := range cluster {
		key := fmt.Sprint(vectors[r])
		standing[r] = key
		sameAsPrev := i > 0 && standing[cluster[i-1]] == key
		sameAsNext := i+1 < len(cluster) && fmt.Sprint(vectors[cluster[i+1]]) == key
		switch {
		case sameAsPrev || sameAsNext:
			r.IsTied = true
			r.TieBreak = "Still tied after " + strings.Join(names, ", then ")
		case depth > 0:
			r.TieBreak = "Tie broken by " + strings.Join(names[:depth], ", then ")
		}
	}
	return nil
}

// ruleValues loads, once per rule, every contestant's score for the rule's criterion (raw points
// across judges) or round (points weighted by each criterion's weight).
func (b *tieBreaker) ruleValues(ctx context.Context, index int) (map[primitive.ObjectID]float64, error) {
	if values, ok := b.values[index]; ok {
		return values, nil
	}
	rule := b.rules[index]

	var pipeline mongo.Pipeline
	if rule.Type == "round" {
		pipeline = mongo.Pipeline{
			{{Key: "$lookup", Value: bson.D{
				{Key: "from", Value: "criteria"},
				{Key: "localField", Value: "criteria_id"},
				{Key: "foreignField", Value: "_id"},
				{Key: "as", Value: "criteria"},
			}}},
			{{Key: "$unwind", Value: "$criteria"}},
			{{Key: "$match", Value: bson.D{{Key: "criteria.round_id", Value: rule.ID}}}},
			{{Key: "$group", Value: bson.D{
				{Key: "_id", Value: "$contestant_id"},
				{Key: "value", Value: bson.D{{Key: "$sum", Value: bson.D{
					{Key: "$multiply", Value: bson.A{"$score", bson.D{{Key: "$divide", Value: bson.A{"$criteria.weight", 100}}}}},
				}}}},
			}}},
		}
	} else {
		pipeline = mongo.Pipeline{
			{{Key: "$match", Value: bson.D{{Key: "criteria_id", Value: rule.ID}}}},
			{{Key: "$group", Value: bson.D{
				{Key: "_id", Value: "$contestant_id"},
				{Key: "value", Value: bson.D{{Key: "$sum", Value: "$score"}}},
			}}},
		}
	}

	cursor, err := b.h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, fmt.Errorf("failed to compute tie-break scores: %w", err)
	}
	defer cursor.Close(ctx)

	values := map[primitive.ObjectID]float64{}
	for cursor.Next(ctx) {
		var row struct {
			ID    primitive.ObjectID `bson:"_id"`
			Value float64            `bson:"value"`
		}
		if err := cursor.Decode(&row); err != nil {
			return nil, fmt.Errorf("failed to decode tie-break score: %w", err)
		}
		values[row.ID] = row.Value
	}
	if err := cursor.Err(); err != nil {
		return nil, err
	}
	b.values[index] = values
	return values, nil
}
