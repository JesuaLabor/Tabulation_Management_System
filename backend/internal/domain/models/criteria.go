package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Criteria struct {
	ID          primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	Name        string             `json:"name" bson:"name"`
	Description string             `json:"description" bson:"description"`
	MaxScore    float64            `json:"max_score" bson:"max_score"`
	Weight      float64            `json:"weight" bson:"weight"` // Percentage weight (0-100)
	RoundID     primitive.ObjectID  `json:"round_id" bson:"round_id"`
	EventID     *primitive.ObjectID `json:"event_id,omitempty" bson:"event_id,omitempty"`
	CreatedAt   time.Time           `json:"created_at" bson:"created_at"`
	UpdatedAt   time.Time           `json:"updated_at" bson:"updated_at"`
}
