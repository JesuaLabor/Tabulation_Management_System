package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Contestant struct {
	ID            primitive.ObjectID  `json:"id" bson:"_id,omitempty"`
	PageantNumber int                 `json:"pageant_number" bson:"pageant_number"`
	Name          string              `json:"name" bson:"name"`
	Age           int                 `json:"age" bson:"age"`
	Category      string              `json:"category" bson:"category"` // e.g., Vocal Solo, Dance
	Status        string              `json:"status" bson:"status"`     // "Active" or "Eliminated"
	ImageUrl      string              `json:"image_url" bson:"image_url"`
	Location      string              `json:"location" bson:"location"`
	Description   string              `json:"description" bson:"description"`
	EventID       *primitive.ObjectID `json:"event_id,omitempty" bson:"event_id,omitempty"`
	// RoundIDs enters the contestant in these rounds only (e.g. just the singing contest); empty = the rounds for their division.
	RoundIDs []primitive.ObjectID `json:"round_ids,omitempty" bson:"round_ids,omitempty"`

	CreatedAt time.Time `json:"created_at" bson:"created_at"`
	UpdatedAt time.Time `json:"updated_at" bson:"updated_at"`
}
