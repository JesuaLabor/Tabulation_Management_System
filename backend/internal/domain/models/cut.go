package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Cut struct {
	ID          primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	Name        string             `json:"name" bson:"name"`               // e.g., "Top 10", "Top 5"
	Description string             `json:"description" bson:"description"` // Optional description
	Count       int                 `json:"count" bson:"count"`
	EventID     *primitive.ObjectID `json:"event_id,omitempty" bson:"event_id,omitempty"`
	CreatedAt   time.Time           `json:"created_at" bson:"created_at"`
	UpdatedAt   time.Time           `json:"updated_at" bson:"updated_at"`
}
