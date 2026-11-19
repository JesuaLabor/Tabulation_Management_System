package commands

import (
	"context"
	"fmt"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

// Integrity answers "what depends on this record?" so deletes can refuse to silently change
// results. Report queries join scores to contestants, criteria and rounds, so removing any of
// them would drop its scores from every total.
type Integrity struct {
	db *mongo.Database
}

func NewIntegrity(db *mongo.Database) *Integrity {
	return &Integrity{db: db}
}

func (i *Integrity) count(ctx context.Context, collection string, filter bson.M) (int64, error) {
	n, err := i.db.Collection(collection).CountDocuments(ctx, filter)
	if err != nil {
		return 0, fmt.Errorf("failed to count %s: %w", collection, err)
	}
	return n, nil
}

func (i *Integrity) ScoresForContestant(ctx context.Context, id primitive.ObjectID) (int64, error) {
	return i.count(ctx, "scores", bson.M{"contestant_id": id})
}

func (i *Integrity) ScoresForCriteria(ctx context.Context, id primitive.ObjectID) (int64, error) {
	return i.count(ctx, "scores", bson.M{"criteria_id": id})
}

func (i *Integrity) ScoresForJudge(ctx context.Context, id primitive.ObjectID) (int64, error) {
	return i.count(ctx, "scores", bson.M{"judge_id": id})
}

// ScoresForRound counts scores recorded against the round directly or against any of its
// criteria (older scores were saved before scores carried a round_id).
func (i *Integrity) ScoresForRound(ctx context.Context, id primitive.ObjectID) (int64, error) {
	criteriaIDs, err := i.CriteriaIDsForRound(ctx, id)
	if err != nil {
		return 0, err
	}
	filter := bson.M{"round_id": id}
	if len(criteriaIDs) > 0 {
		filter = bson.M{"$or": bson.A{
			bson.M{"round_id": id},
			bson.M{"criteria_id": bson.M{"$in": criteriaIDs}},
		}}
	}
	return i.count(ctx, "scores", filter)
}

func (i *Integrity) CriteriaIDsForRound(ctx context.Context, id primitive.ObjectID) ([]primitive.ObjectID, error) {
	cursor, err := i.db.Collection("criteria").Find(ctx, bson.M{"round_id": id})
	if err != nil {
		return nil, fmt.Errorf("failed to find criteria: %w", err)
	}
	defer cursor.Close(ctx)
	var ids []primitive.ObjectID
	for cursor.Next(ctx) {
		var doc struct {
			ID primitive.ObjectID `bson:"_id"`
		}
		if err := cursor.Decode(&doc); err != nil {
			return nil, fmt.Errorf("failed to decode criteria: %w", err)
		}
		ids = append(ids, doc.ID)
	}
	return ids, cursor.Err()
}

// RemoveRoundDependents deletes a round's criteria and drops the round from judges' and contestants' lists,
// so deleting a round leaves no orphaned criteria behind. Callers check for scores first.
func (i *Integrity) RemoveRoundDependents(ctx context.Context, id primitive.ObjectID) error {
	if _, err := i.db.Collection("criteria").DeleteMany(ctx, bson.M{"round_id": id}); err != nil {
		return fmt.Errorf("failed to delete the round's criteria: %w", err)
	}
	if _, err := i.db.Collection("judges").UpdateMany(ctx, bson.M{"round_ids": id}, bson.M{"$pull": bson.M{"round_ids": id}}); err != nil {
		return fmt.Errorf("failed to update judge assignments: %w", err)
	}
	if _, err := i.db.Collection("contestants").UpdateMany(ctx, bson.M{"round_ids": id}, bson.M{"$pull": bson.M{"round_ids": id}}); err != nil {
		return fmt.Errorf("failed to update contestant entries: %w", err)
	}
	return nil
}

// UnlinkCut detaches every round from a cut that is about to be deleted.
func (i *Integrity) UnlinkCut(ctx context.Context, id primitive.ObjectID) error {
	if _, err := i.db.Collection("rounds").UpdateMany(ctx, bson.M{"cut_id": id}, bson.M{"$unset": bson.M{"cut_id": ""}}); err != nil {
		return fmt.Errorf("failed to unlink rounds from the cut: %w", err)
	}
	return nil
}
