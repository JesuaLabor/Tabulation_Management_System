package commands

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type EventCommandHandler struct {
	collection *mongo.Collection
}

func NewEventCommandHandler(collection *mongo.Collection) *EventCommandHandler {
	return &EventCommandHandler{collection: collection}
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

func generateSlug(name string) string {
	s := strings.ToLower(name)
	s = slugRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	return s
}

func (h *EventCommandHandler) CreateEvent(ctx context.Context, event *models.Event) error {
	event.ID = primitive.NewObjectID()
	event.Slug = generateSlug(event.Name)
	event.CreatedAt = time.Now()
	event.UpdatedAt = time.Now()

	_, err := h.collection.InsertOne(ctx, event)
	if err != nil {
		return fmt.Errorf("failed to create event: %w", err)
	}

	return nil
}

// SetActiveEvent marks a single event as active and deactivates all others.
func (h *EventCommandHandler) SetActiveEvent(ctx context.Context, id primitive.ObjectID) error {
	// Deactivate all events
	if _, err := h.collection.UpdateMany(ctx, bson.M{}, bson.M{"$set": bson.M{"is_active": false}}); err != nil {
		return fmt.Errorf("failed to deactivate events: %w", err)
	}

	// Activate the target event
	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, bson.M{
		"$set": bson.M{"is_active": true, "updated_at": time.Now()},
	})
	if err != nil {
		return fmt.Errorf("failed to activate event: %w", err)
	}
	if result.MatchedCount == 0 {
		return fmt.Errorf("event not found")
	}

	return nil
}
