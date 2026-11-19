package models

import (
	"strings"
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

// AccessKeyAlphabet has no look-alike characters (0/O, 1/I), so keys survive being read aloud.
const AccessKeyAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

// NormalizeAccessKey accepts a key the way people type it: any letter case, with or without the
// dashes. Older keys (judge name plus digits) are returned trimmed but otherwise unchanged.
func NormalizeAccessKey(key string) string {
	key = strings.TrimSpace(key)
	compact := strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(key))
	if len(compact) != 12 {
		return key
	}
	for _, c := range compact {
		if !strings.ContainsRune(AccessKeyAlphabet, c) {
			return key
		}
	}
	return compact[0:4] + "-" + compact[4:8] + "-" + compact[8:12]
}
