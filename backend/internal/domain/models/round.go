package models

import (
	"context"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type Round struct {
	ID              primitive.ObjectID  `json:"id" bson:"_id,omitempty"`
	Name            string              `json:"name" bson:"name"`
	Description     string              `json:"description" bson:"description"`
	Order           int                 `json:"order" bson:"order"`
	Weight          float64             `json:"weight" bson:"weight"`
	Status          string              `json:"status" bson:"status"`               // "Upcoming", "Live", "Completed"
	Qualification   string              `json:"qualification" bson:"qualification"` // e.g. "Top 12 Advance"
	ScheduledDate   time.Time           `json:"scheduled_date" bson:"scheduled_date"`
	ContestantCount int                 `json:"contestant_count" bson:"contestant_count"` // Cache or manual set
	CutID           *primitive.ObjectID `json:"cut_id,omitempty" bson:"cut_id,omitempty"`
	IsLocked        bool                `json:"is_locked" bson:"is_locked"`
	LockedAt        *time.Time          `json:"locked_at,omitempty" bson:"locked_at,omitempty"`
	TiebreakerRule  string              `json:"tiebreaker_rule" bson:"tiebreaker_rule"`
	Division        string              `json:"division" bson:"division,omitempty"` // a separate contest (e.g. singing) scores only this division; empty = everyone
	CreatedAt       time.Time           `json:"created_at" bson:"created_at"`
	UpdatedAt       time.Time           `json:"updated_at" bson:"updated_at"`
}

// Accepts reports whether the contestant is scored in the round. A contestant entered in chosen
// rounds is in those only. Otherwise a contest round (Division set) takes only its division, and
// any other round takes everyone except the contests' entrants, so singers never show up in the
// pageant's rounds.
func (r Round) Accepts(c *Contestant, contests []string) bool {
	if len(c.RoundIDs) > 0 {
		for _, id := range c.RoundIDs {
			if id == r.ID {
				return true
			}
		}
		return false
	}
	category := c.Category
	if r.Division != "" {
		return strings.EqualFold(r.Division, category)
	}
	for _, contest := range contests {
		if strings.EqualFold(contest, category) {
			return false
		}
	}
	return true
}

// ContestDivisions lists the divisions that have a contest round of their own.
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
