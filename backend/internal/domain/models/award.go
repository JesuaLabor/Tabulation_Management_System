package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// Award is a special award (Best in Gown, Miss Photogenic, …) won by the highest score in one
// criterion or one round.
type Award struct {
	ID         primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	Name       string             `json:"name" bson:"name"`
	SourceType string             `json:"source_type" bson:"source_type"` // "criterion" or "round"
	SourceID   primitive.ObjectID `json:"source_id" bson:"source_id"`
	Division   string             `json:"division" bson:"division"` // "All" or a division name
	CreatedAt  time.Time          `json:"created_at" bson:"created_at"`
	UpdatedAt  time.Time          `json:"updated_at" bson:"updated_at"`
}

// AwardResult is an award with its current leaders. Standings holds everyone placed in the top
// three, so a tie shows every tied contestant.
type AwardResult struct {
	Award      Award             `json:"award"`
	SourceName string            `json:"source_name"`
	Missing    bool              `json:"missing,omitempty"` // the criterion or round was deleted
	Standings  []*ScoreAggregate `json:"standings"`
}
