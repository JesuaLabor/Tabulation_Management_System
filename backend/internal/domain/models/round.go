package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Round struct {
	ID              primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	Name            string             `json:"name" bson:"name"`
	Description     string             `json:"description" bson:"description"`
	Order           int                `json:"order" bson:"order"`
	Weight          float64            `json:"weight" bson:"weight"`
	Status          string             `json:"status" bson:"status"`               // "Upcoming", "Live", "Completed"
	Qualification   string             `json:"qualification" bson:"qualification"` // e.g. "Top 12 Advance"
	ScheduledDate   time.Time          `json:"scheduled_date" bson:"scheduled_date"`
	ContestantCount int                `json:"contestant_count" bson:"contestant_count"` // Cache or manual set
	CutID           *primitive.ObjectID `json:"cut_id,omitempty" bson:"cut_id,omitempty"`
	IsLocked        bool                `json:"is_locked" bson:"is_locked"`
	LockedAt        *time.Time          `json:"locked_at,omitempty" bson:"locked_at,omitempty"`
	TiebreakerRule  string              `json:"tiebreaker_rule" bson:"tiebreaker_rule"`
	CreatedAt       time.Time           `json:"created_at" bson:"created_at"`
	UpdatedAt       time.Time           `json:"updated_at" bson:"updated_at"`
}
