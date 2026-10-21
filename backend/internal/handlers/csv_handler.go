package handlers

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"pageant-tabulation/internal/cqrs/queries"
)

type CSVHandler struct {
	scoreQuery *queries.ScoreQueryHandler
}

func NewCSVHandler(scoreQuery *queries.ScoreQueryHandler) *CSVHandler {
	return &CSVHandler{scoreQuery: scoreQuery}
}

// ExportTotalScoresCSV exports the overall leaderboard as a CSV file.
func (h *CSVHandler) ExportTotalScoresCSV(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	scores, err := h.scoreQuery.GetTotalScoresByContestant(ctx)
	if err != nil {
		http.Error(w, "Failed to get scores: "+err.Error(), http.StatusInternalServerError)
		return
	}

	filename := fmt.Sprintf("total_scores_%s.csv", time.Now().Format("20060102_150405"))
	w.Header().Set("Content-Type", "text/csv")
	w.Header().Set("Content-Disposition", "attachment; filename="+filename)

	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"Rank", "Pageant #", "Contestant Name", "Category", "Weighted Score", "Average Score", "Is Tied"})

	for _, s := range scores {
		_ = cw.Write([]string{
			strconv.Itoa(s.Rank),
			strconv.Itoa(s.PageantNumber),
			s.ContestantName,
			s.Category,
			strconv.FormatFloat(s.WeightedScore, 'f', 4, 64),
			strconv.FormatFloat(s.AverageScore, 'f', 4, 64),
			strconv.FormatBool(s.IsTied),
		})
	}

	cw.Flush()
}

// ExportRoundScoresCSV exports per-round scores as a CSV file.
func (h *CSVHandler) ExportRoundScoresCSV(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	scores, err := h.scoreQuery.GetScoresByRoundReport(ctx, nil)
	if err != nil {
		http.Error(w, "Failed to get round scores: "+err.Error(), http.StatusInternalServerError)
		return
	}

	filename := fmt.Sprintf("round_scores_%s.csv", time.Now().Format("20060102_150405"))
	w.Header().Set("Content-Type", "text/csv")
	w.Header().Set("Content-Disposition", "attachment; filename="+filename)

	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"Rank", "Pageant #", "Contestant Name", "Category", "Round", "Weighted Score", "Average Score"})

	for _, s := range scores {
		_ = cw.Write([]string{
			strconv.Itoa(s.Rank),
			strconv.Itoa(s.PageantNumber),
			s.ContestantName,
			s.Category,
			s.RoundName,
			strconv.FormatFloat(s.WeightedScore, 'f', 4, 64),
			strconv.FormatFloat(s.AverageScore, 'f', 4, 64),
		})
	}

	cw.Flush()
}
