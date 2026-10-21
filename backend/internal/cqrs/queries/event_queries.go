package queries

import (
	"context"
	"fmt"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type EventQueryHandler struct {
	collection *mongo.Collection
}

func NewEventQueryHandler(collection *mongo.Collection) *EventQueryHandler {
	return &EventQueryHandler{collection: collection}
}

func (h *EventQueryHandler) GetAllEvents(ctx context.Context) ([]*models.Event, error) {
	cursor, err := h.collection.Find(ctx, bson.M{})
	if err != nil {
		return nil, fmt.Errorf("failed to get events: %w", err)
	}
	defer cursor.Close(ctx)

	var events []*models.Event
	if err = cursor.All(ctx, &events); err != nil {
		return nil, fmt.Errorf("failed to decode events: %w", err)
	}
	return events, nil
}

func (h *EventQueryHandler) GetActiveEvent(ctx context.Context) (*models.Event, error) {
	var event models.Event
	err := h.collection.FindOne(ctx, bson.M{"is_active": true}).Decode(&event)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to get active event: %w", err)
	}
	return &event, nil
}

func (h *EventQueryHandler) GetEventBySlug(ctx context.Context, slug string) (*models.Event, error) {
	var event models.Event
	err := h.collection.FindOne(ctx, bson.M{"slug": slug}).Decode(&event)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("event not found")
		}
		return nil, fmt.Errorf("failed to get event: %w", err)
	}
	return &event, nil
}

func (h *EventQueryHandler) GetEventByID(ctx context.Context, id primitive.ObjectID) (*models.Event, error) {
	var event models.Event
	err := h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&event)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			return nil, fmt.Errorf("event not found")
		}
		return nil, fmt.Errorf("failed to get event: %w", err)
	}
	return &event, nil
}
