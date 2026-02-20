package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type AuditLog struct {
	ID           primitive.ObjectID `json:"id" bson:"_id,omitempty"`
	EntityType   string             `json:"entity_type" bson:"entity_type"`     // "score", "criteria", etc.
	EntityID     primitive.ObjectID `json:"entity_id" bson:"entity_id"`         // ID of the entity being modified
	Action       string             `json:"action" bson:"action"`               // "create", "update", "delete"
	UserID       primitive.ObjectID `json:"user_id,omitempty" bson:"user_id,omitempty"`     // Admin or Judge ID
	UserType     string             `json:"user_type,omitempty" bson:"user_type,omitempty"` // "admin" or "judge"
	UserName     string             `json:"user_name,omitempty" bson:"user_name,omitempty"` // Name of the judge/admin (populated via lookup)
	OldValue     interface{}        `json:"old_value,omitempty" bson:"old_value,omitempty"`
	NewValue     interface{}        `json:"new_value,omitempty" bson:"new_value,omitempty"`
	Changes      map[string]string  `json:"changes,omitempty" bson:"changes,omitempty"` // Field-level changes
	Timestamp    time.Time          `json:"timestamp" bson:"timestamp"`
	IPAddress    string             `json:"ip_address,omitempty" bson:"ip_address,omitempty"`
}
