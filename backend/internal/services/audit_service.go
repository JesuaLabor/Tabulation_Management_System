package services

import (
	"context"
	"fmt"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type AuditService struct {
	collection *mongo.Collection
	db         *mongo.Database
}

func NewAuditService(collection *mongo.Collection) *AuditService {
	return &AuditService{collection: collection, db: collection.Database()}
}

// LogScoreChange logs score creation or update
func (s *AuditService) LogScoreChange(ctx context.Context, action string, scoreID primitive.ObjectID, judgeID primitive.ObjectID, oldScore, newScore *models.Score) error {
	changes := make(map[string]string)
	
	if oldScore != nil && newScore != nil {
		if oldScore.Score != newScore.Score {
			changes["score"] = fmt.Sprintf("%.2f -> %.2f", oldScore.Score, newScore.Score)
		}
		if oldScore.Comments != newScore.Comments {
			changes["comments"] = fmt.Sprintf("%s -> %s", oldScore.Comments, newScore.Comments)
		}
	}

	auditLog := &models.AuditLog{
		ID:         primitive.NewObjectID(),
		EntityType: "score",
		EntityID:   scoreID,
		Action:     action,
		UserID:     judgeID,
		UserType:   "judge",
		OldValue:   oldScore,
		NewValue:   newScore,
		Changes:    changes,
		Timestamp:  time.Now(),
	}

	_, err := s.collection.InsertOne(ctx, auditLog)
	if err != nil {
		return fmt.Errorf("failed to create audit log: %w", err)
	}

	return nil
}

// LogCriteriaChange logs criteria creation or update
func (s *AuditService) LogCriteriaChange(ctx context.Context, action string, criteriaID primitive.ObjectID, oldCriteria, newCriteria *models.Criteria) error {
	changes := make(map[string]string)
	
	if oldCriteria != nil && newCriteria != nil {
		if oldCriteria.Weight != newCriteria.Weight {
			changes["weight"] = fmt.Sprintf("%.2f%% -> %.2f%%", oldCriteria.Weight, newCriteria.Weight)
		}
		if oldCriteria.MaxScore != newCriteria.MaxScore {
			changes["max_score"] = fmt.Sprintf("%.2f -> %.2f", oldCriteria.MaxScore, newCriteria.MaxScore)
		}
	}

	auditLog := &models.AuditLog{
		ID:         primitive.NewObjectID(),
		EntityType: "criteria",
		EntityID:   criteriaID,
		Action:     action,
		UserType:   "admin",
		OldValue:   oldCriteria,
		NewValue:   newCriteria,
		Changes:    changes,
		Timestamp:  time.Now(),
	}

	_, err := s.collection.InsertOne(ctx, auditLog)
	if err != nil {
		return fmt.Errorf("failed to create audit log: %w", err)
	}

	return nil
}
