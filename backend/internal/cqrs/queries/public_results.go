package queries

import (
	"context"
	"fmt"
	"strings"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

// Standings returns the placements in play for a projector state, ranked with tie-breaks, along
// with a title and the maximum possible weighted score.
func (h *ScoreQueryHandler) Standings(ctx context.Context, state models.ProjectorState) ([]*models.ScoreAggregate, string, float64, error) {
	var (
		results []*models.ScoreAggregate
		group   = GroupOverall
		title   = "Overall results"
		max     float64
		err     error
	)

	switch state.Source {
	case "cut", "round":
		id, idErr := primitive.ObjectIDFromHex(state.SourceID)
		if idErr != nil {
			return nil, "", 0, fmt.Errorf("invalid %s id", state.Source)
		}
		collection := map[string]string{"cut": "cuts", "round": "rounds"}[state.Source]
		var named struct {
			Name string `bson:"name"`
		}
		if err := h.db.Collection(collection).FindOne(ctx, bson.M{"_id": id}).Decode(&named); err == nil {
			title = named.Name
		}
		if state.Source == "cut" {
			group = GroupByCut
			results, err = h.GetScoresByCutReport(ctx, &id)
			if err == nil {
				max, err = h.CalculateTheoreticalMaxWeightedScoreForCut(ctx, &id)
			}
		} else {
			group = GroupByRound
			results, err = h.GetScoresByRoundReport(ctx, &id)
			if err == nil {
				max, err = h.CalculateTheoreticalMaxWeightedScoreForRound(ctx, &id)
			}
		}
	default:
		results, err = h.GetTotalScoresByContestant(ctx)
		if err == nil {
			max, err = h.CalculateTheoreticalMaxWeightedScore(ctx, state.Division)
		}
	}
	if err != nil {
		return nil, "", 0, err
	}

	if state.ActiveOnly {
		kept := results[:0]
		for _, r := range results {
			if !strings.EqualFold(r.ContestantStatus, "Eliminated") && !strings.EqualFold(r.ContestantStatus, "Withdrawn") {
				kept = append(kept, r)
			}
		}
		results = kept
	}
	// Ranking again after filtering keeps ranks consecutive within what is shown.
	if state.Division != "" && state.Division != "All" {
		results, err = h.FilterByCategory(ctx, results, state.Division, group)
	} else {
		results, err = h.Rank(ctx, results, group)
	}
	if err != nil {
		return nil, "", 0, err
	}

	if state.TopN > 0 {
		inPlay := results[:0]
		for _, r := range results {
			if r.Rank <= state.TopN {
				inPlay = append(inPlay, r)
			}
		}
		results = inPlay
	}
	return results, title, max, nil
}

// PublicResults applies the projector state to the standings: nothing while hidden, only the
// revealed placements during a reveal, and scores only when the organizer shows them.
func PublicResults(state models.ProjectorState, standings []*models.ScoreAggregate, title string, max float64) models.PublicResults {
	out := models.PublicResults{
		Mode:       state.Mode,
		Title:      title,
		Division:   state.Division,
		ShowScores: state.ShowScores,
		Message:    state.Message,
		Entries:    []models.PublicEntry{},
		UpdatedAt:  state.UpdatedAt,
	}
	if state.Mode == models.ProjectorHidden {
		return out
	}

	out.Total = len(standings)
	visible := standings
	if state.Mode == models.ProjectorReveal {
		out.Revealed = state.Revealed
		if out.Revealed > out.Total {
			out.Revealed = out.Total
		}
		visible = standings[out.Total-out.Revealed:]
	}
	for _, s := range visible {
		out.Entries = append(out.Entries, PublicEntryFor(s, state.ShowScores, max))
	}
	return out
}

// PublicEntryFor converts one ranked result into a public placement.
func PublicEntryFor(s *models.ScoreAggregate, withScore bool, max float64) models.PublicEntry {
	entry := models.PublicEntry{
		Rank:           s.Rank,
		Label:          PlaceLabel(s.Rank),
		ContestantName: s.ContestantName,
		PageantNumber:  s.PageantNumber,
		Category:       s.Category,
		IsTied:         s.IsTied,
	}
	if withScore {
		score := comparable(s.WeightedScore)
		entry.WeightedScore = &score
		if max > 0 {
			pct := comparable(s.WeightedScore / max * 100)
			entry.Percentage = &pct
		}
	}
	return entry
}

// PlaceLabel names a placement the way pageants announce it.
func PlaceLabel(rank int) string {
	if rank <= 1 {
		return "Winner"
	}
	return ordinal(rank-1) + " runner-up"
}

func ordinal(n int) string {
	suffix := "th"
	if n%100 < 11 || n%100 > 13 {
		switch n % 10 {
		case 1:
			suffix = "st"
		case 2:
			suffix = "nd"
		case 3:
			suffix = "rd"
		}
	}
	return fmt.Sprintf("%d%s", n, suffix)
}
