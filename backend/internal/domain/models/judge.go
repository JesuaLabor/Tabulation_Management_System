package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Judge struct {
	ID        primitive.ObjectID   `json:"id" bson:"_id,omitempty"`
	Name      string               `json:"name" bson:"name"`
	AccessKey string               `json:"access_key" bson:"access_key"`
	Email     string               `json:"email" bson:"email"`
	Role      string               `json:"role" bson:"role"`           // e.g., "Judge", "Chief Adjudicator"
	Status    string               `json:"status" bson:"status"`       // "Pending", "Accepted", "Active", "Declined"
	RoundIDs  []primitive.ObjectID `json:"round_ids" bson:"round_ids"`
	EventID   *primitive.ObjectID  `json:"event_id,omitempty" bson:"event_id,omitempty"`
	CreatedAt time.Time            `json:"created_at" bson:"created_at"`
	UpdatedAt time.Time            `json:"updated_at" bson:"updated_at"`
}
