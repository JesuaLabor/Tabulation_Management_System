package commands

import (
	"context"
	"crypto/rand"
	"fmt"
	"time"

	"pageant-tabulation/internal/domain/models"
	"pageant-tabulation/internal/services"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type JudgeCommandHandler struct {
	collection   *mongo.Collection
	emailService *services.EmailService
	integrity    *Integrity
}

func NewJudgeCommandHandler(collection *mongo.Collection, emailService *services.EmailService, integrity *Integrity) *JudgeCommandHandler {
	return &JudgeCommandHandler{collection: collection, emailService: emailService, integrity: integrity}
}

// generateAccessKey returns a random key such as "K7QM-2XRP-9HDT": 60 bits from a crypto-grade
// source, without look-alike characters (0/O, 1/I), so it can be read aloud or typed from paper.
// Older keys were the judge's name plus four digits, which anyone who heard the name could guess.
func generateAccessKey() string {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		panic(fmt.Sprintf("crypto/rand unavailable: %v", err))
	}
	key := make([]byte, 0, 14)
	for i, b := range buf {
		if i > 0 && i%4 == 0 {
			key = append(key, '-')
		}
		key = append(key, models.AccessKeyAlphabet[int(b)%len(models.AccessKeyAlphabet)])
	}
	return string(key)
}

func (h *JudgeCommandHandler) CreateJudge(ctx context.Context, judge *models.Judge) error {
	judge.ID = primitive.NewObjectID()
	judge.CreatedAt = time.Now()
	judge.UpdatedAt = time.Now()

	// Set defaults
	if judge.Status == "" {
		judge.Status = "Pending"
	}
	if judge.Role == "" {
		judge.Role = "Judge"
	}

	// Generate access key if not provided
	if judge.AccessKey == "" {
		judge.AccessKey = generateAccessKey()
	}

	_, err := h.collection.InsertOne(ctx, judge)
	if err != nil {
		return fmt.Errorf("failed to create judge: %w", err)
	}

	if h.emailService != nil && judge.Email != "" {
		go h.emailService.SendJudgeWelcome(judge.Email, judge.Name, judge.AccessKey, "Pageant")
	}

	return nil
}

func (h *JudgeCommandHandler) UpdateJudge(ctx context.Context, id primitive.ObjectID, judge *models.Judge) error {
	// Fetch current state for email notification logic
	var oldJudge models.Judge
	_ = h.collection.FindOne(ctx, bson.M{"_id": id}).Decode(&oldJudge)

	judge.UpdatedAt = time.Now()

	update := bson.M{
		"$set": bson.M{
			"name":       judge.Name,
			"email":      judge.Email,
			"role":       judge.Role,
			"status":     judge.Status,
			"round_ids":  judge.RoundIDs,
			"updated_at": judge.UpdatedAt,
		},
	}

	// Only update access key if provided
	if judge.AccessKey != "" {
		update["$set"].(bson.M)["access_key"] = judge.AccessKey
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return fmt.Errorf("failed to update judge: %w", err)
	}

	if result.MatchedCount == 0 {
		return fmt.Errorf("judge not found")
	}

	// Send approval email when status changes to Accepted
	if h.emailService != nil && judge.Status == "Accepted" && oldJudge.Status != "Accepted" {
		email := judge.Email
		if email == "" {
			email = oldJudge.Email
		}
		if email != "" {
			name := judge.Name
			if name == "" {
				name = oldJudge.Name
			}
			key := judge.AccessKey
			if key == "" {
				key = oldJudge.AccessKey
			}
			go h.emailService.SendJudgeApproved(email, name, key, "Pageant")
		}
	}

	return nil
}

func (h *JudgeCommandHandler) DeleteJudge(ctx context.Context, id primitive.ObjectID) error {
	if h.integrity != nil {
		n, err := h.integrity.ScoresForJudge(ctx, id)
		if err != nil {
			return err
		}
		if n > 0 {
			return conflict("This judge has already submitted %s, which count in the results. Set their status to Declined to remove their access instead.", plural(n, "score", "scores"))
		}
	}

	result, err := h.collection.DeleteOne(ctx, bson.M{"_id": id})
	if err != nil {
		return fmt.Errorf("failed to delete judge: %w", err)
	}

	if result.DeletedCount == 0 {
		return fmt.Errorf("judge not found")
	}

	return nil
}

func (h *JudgeCommandHandler) RegenerateAccessKey(ctx context.Context, id primitive.ObjectID) (string, error) {
	key := generateAccessKey()

	update := bson.M{
		"$set": bson.M{
			"access_key": key,
			"updated_at": time.Now(),
		},
	}

	result, err := h.collection.UpdateOne(ctx, bson.M{"_id": id}, update)
	if err != nil {
		return "", fmt.Errorf("failed to regenerate access key: %w", err)
	}

	if result.MatchedCount == 0 {
		return "", fmt.Errorf("judge not found")
	}

	return key, nil
}
