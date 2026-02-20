package queries

import (
	"context"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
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
			{Key: "user_name", Value: "$user_info.name"},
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

	return logs, nil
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
			{Key: "user_name", Value: "$user_info.name"},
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

	return logs, nil
}
