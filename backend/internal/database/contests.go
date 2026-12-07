package database

import (
	"context"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
)

// ContestDivisions lists the divisions that have a contest round of their own, so rounds open to
// everyone can leave those divisions' entrants out (see models.Round.Accepts).
func ContestDivisions(ctx context.Context, rounds *mongo.Collection) ([]string, error) {
	values, err := rounds.Distinct(ctx, "division", bson.M{"division": bson.M{"$nin": bson.A{"", nil}}})
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(values))
	for _, v := range values {
		if s, ok := v.(string); ok {
			out = append(out, s)
		}
	}
	return out, nil
}
