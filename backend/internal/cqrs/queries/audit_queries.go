package queries

import (
	"context"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type AuditQueryHandler struct {
	collection *mongo.Collection
}

func NewAuditQueryHandler(collection *mongo.Collection) *AuditQueryHandler {
	return &AuditQueryHandler{collection: collection}
}

func (h *AuditQueryHandler) GetAllAuditLogs(ctx context.Context) ([]*models.AuditLog, error) {
	// Use aggregation pipeline to lookup judge/admin names
	pipeline := mongo.Pipeline{
		// Lookup judges collection to get judge name
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "judges"},
			{Key: "localField", Value: "user_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "user_info"},
		}}},
		// Unwind the user_info array (it will have 0 or 1 elements)
		{{Key: "$unwind", Value: bson.D{
			{Key: "path", Value: "$user_info"},
			{Key: "preserveNullAndEmptyArrays", Value: true},
		}}},
		// Add a field for the user name
		{{Key: "$addFields", Value: bson.D{
			{Key: "user_name", Value: bson.D{{Key: "$ifNull", Value: bson.A{"$user_info.name", "$user_name"}}}},
		}}},
		// Remove the temporary user_info field
		{{Key: "$project", Value: bson.D{
			{Key: "user_info", Value: 0},
		}}},
		// Sort by timestamp descending (newest first)
		{{Key: "$sort", Value: bson.D{{Key: "timestamp", Value: -1}}}},
	}

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)

	var logs []*models.AuditLog
	if err = cursor.All(ctx, &logs); err != nil {
		return nil, err
	}

	return withPlainValues(logs), nil
}

func (h *AuditQueryHandler) GetAuditLogsByEntity(ctx context.Context, entityType string, entityID string) ([]*models.AuditLog, error) {
	// Build match filter
	matchFilter := bson.M{}
	if entityType != "" {
		matchFilter["entity_type"] = entityType
	}
	if entityID != "" {
		matchFilter["entity_id"] = entityID
	}

	// Use aggregation pipeline to lookup judge/admin names
	pipeline := mongo.Pipeline{
		// Match the filter
		{{Key: "$match", Value: matchFilter}},
		// Lookup judges collection to get judge name
		{{Key: "$lookup", Value: bson.D{
			{Key: "from", Value: "judges"},
			{Key: "localField", Value: "user_id"},
			{Key: "foreignField", Value: "_id"},
			{Key: "as", Value: "user_info"},
		}}},
		// Unwind the user_info array (it will have 0 or 1 elements)
		{{Key: "$unwind", Value: bson.D{
			{Key: "path", Value: "$user_info"},
			{Key: "preserveNullAndEmptyArrays", Value: true},
		}}},
		// Add a field for the user name
		{{Key: "$addFields", Value: bson.D{
			{Key: "user_name", Value: bson.D{{Key: "$ifNull", Value: bson.A{"$user_info.name", "$user_name"}}}},
		}}},
		// Remove the temporary user_info field
		{{Key: "$project", Value: bson.D{
			{Key: "user_info", Value: 0},
		}}},
		// Sort by timestamp descending (newest first)
		{{Key: "$sort", Value: bson.D{{Key: "timestamp", Value: -1}}}},
	}

	cursor, err := h.collection.Aggregate(ctx, pipeline)
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)

	var logs []*models.AuditLog
	if err = cursor.All(ctx, &logs); err != nil {
		return nil, err
	}

	return withPlainValues(logs), nil
}

// withPlainValues turns the stored before/after documents into JSON objects. Decoded into an
// interface{} they arrive as ordered key/value pairs, which the browser can't diff.
func withPlainValues(logs []*models.AuditLog) []*models.AuditLog {
	for _, l := range logs {
		l.OldValue = plainBSON(l.OldValue)
		l.NewValue = plainBSON(l.NewValue)
	}
	return logs
}

func plainBSON(v interface{}) interface{} {
	switch t := v.(type) {
	case primitive.D:
		out := make(map[string]interface{}, len(t))
		for _, e := range t {
			out[e.Key] = plainBSON(e.Value)
		}
		return out
	case primitive.M:
		out := make(map[string]interface{}, len(t))
		for k, inner := range t {
			out[k] = plainBSON(inner)
		}
		return out
	case primitive.A:
		out := make([]interface{}, len(t))
		for i, inner := range t {
			out[i] = plainBSON(inner)
		}
		return out
	default:
		return v
	}
}
