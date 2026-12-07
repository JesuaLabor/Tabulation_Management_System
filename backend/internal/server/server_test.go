package server_test

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	gopng "image/png"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

// scoreEvent gives Maria and Andrea the same total (16.4) with Andrea ahead on the Q&A answer,
// and Carlos 13.2:
//
//	weighted = score × criterion weight × round weight, summed over both judges
//	Maria:  gown 9,9,9,9 → 10.8   answer 7,7     → 5.6
//	Andrea: gown 8,8,8,8 →  9.6   answer 8.5,8.5 → 6.8
//	Carlos: gown 7,7,7,7 →  8.4   answer 6,6     → 4.8
func scoreEvent(e *env, ev event) {
	for _, s := range []struct {
		contestant   string
		gown, answer float64
	}{{ev.maria, 9, 7}, {ev.andrea, 8, 8.5}, {ev.carlos, 7, 6}} {
		for _, key := range []string{ev.anaKey, ev.benKey} {
			e.score(key, s.contestant, ev.beauty, s.gown)
			e.score(key, s.contestant, ev.poise, s.gown)
			e.score(key, s.contestant, ev.answer, s.answer)
		}
	}
}

func TestWeightedTotalsAndTieBreaking(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	// Without rules the tie stays a tie: both share 1st and the next place is 3rd.
	got := standing(e.report("/api/admin/reports/total-scores"))
	if !strings.HasPrefix(got, "1= Maria 16.40; 1= Andrea 16.40; 3 Carlos 13.20;") &&
		!strings.HasPrefix(got, "1= Andrea 16.40; 1= Maria 16.40; 3 Carlos 13.20;") {
		t.Fatalf("totals without tie-break: %s", got)
	}

	max := decode[struct {
		Max float64 `json:"max_possible_weighted_score"`
	}](t, e.mustAdmin("GET", "/api/admin/reports/total-scores", nil)).Max
	if max < 19.9999 || max > 20.0001 {
		t.Fatalf("max possible = %v, want 20", max)
	}

	// A judge who only scores the gown round raises only that round's maximum:
	// gown 2 × (10 × 0.5 × 0.6) × 3 judges = 18, Q&A 10 × 1 × 0.4 × 2 judges = 8.
	e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{"name": "Guest", "status": "Accepted", "round_ids": []string{ev.gown}})
	max = decode[struct {
		Max float64 `json:"max_possible_weighted_score"`
	}](t, e.mustAdmin("GET", "/api/admin/reports/total-scores", nil)).Max
	if max < 25.9999 || max > 26.0001 {
		t.Fatalf("max possible with a gown-only judge = %v, want 26", max)
	}

	// A rule on the Q&A answer puts Andrea first.
	e.mustAdmin("PUT", "/api/admin/settings/tiebreak", map[string]interface{}{
		"rules": []map[string]string{{"type": "criterion", "id": ev.answer}},
	})
	rows := e.report("/api/admin/reports/total-scores")
	if got := standing(rows); !strings.HasPrefix(got, "1 Andrea 16.40; 2 Maria 16.40; 3 Carlos 13.20;") {
		t.Fatalf("totals with tie-break: %s", got)
	}
	if rows[0].TieBreak != "Tie broken by Answer" || rows[1].TieBreak != "Tie broken by Answer" {
		t.Fatalf("tie-break note = %q / %q", rows[0].TieBreak, rows[1].TieBreak)
	}

	// The same rules apply to cut rankings and to a single division.
	if got := standing(e.report("/api/admin/reports/cut-scores?cut_id=" + ev.cut)); !strings.HasPrefix(got, "1 Andrea 16.40; 2 Maria 16.40; 3 Carlos 13.20;") {
		t.Fatalf("cut ranking: %s", got)
	}
	if got := standing(e.report("/api/admin/reports/total-scores?category=Male")); got != "1 Carlos 13.20; " {
		t.Fatalf("male division: %s", got)
	}

	// A rule that cannot separate them leaves the tie and says so.
	e.mustAdmin("PUT", "/api/admin/settings/tiebreak", map[string]interface{}{
		"rules": []map[string]string{{"type": "round", "id": ev.qa}, {"type": "criterion", "id": ev.beauty}},
	})
	if got := standing(e.report("/api/admin/reports/total-scores")); !strings.HasPrefix(got, "1 Andrea") {
		t.Fatalf("round rule: %s", got)
	}
}

func TestRoundReportRanksEachRoundSeparately(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	byRound := map[string][]string{}
	for _, r := range e.report("/api/admin/reports/round-scores") {
		byRound[r.RoundName] = append(byRound[r.RoundName], r.ContestantName+"#"+string(rune('0'+r.Rank)))
	}
	if got := strings.Join(byRound["Evening gown"], " "); got != "Maria#1 Andrea#2 Carlos#3" {
		t.Fatalf("gown ranking: %s", got)
	}
	if got := strings.Join(byRound["Q&A"], " "); got != "Andrea#1 Maria#2 Carlos#3" {
		t.Fatalf("Q&A ranking: %s", got)
	}
}

func TestScoresBelongToTheirJudgeAndRespectLocks(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	e.score(ev.anaKey, ev.maria, ev.beauty, 8)

	scores := decode[[]map[string]interface{}](t, func() []byte { _, b := e.judge(ev.anaKey, "GET", "/api/judge/scores", nil); return b }())
	anaScore := scores[0]["id"].(string)

	// Another judge cannot change Ana's score.
	if status, body := e.judge(ev.benKey, "PUT", "/api/judge/scores/"+anaScore, map[string]interface{}{"criteria_id": ev.beauty, "score": 1}); status != http.StatusForbidden {
		t.Fatalf("other judge update: %d %s", status, body)
	}

	// Ana can, while the round is open.
	if status, body := e.judge(ev.anaKey, "PUT", "/api/judge/scores/"+anaScore, map[string]interface{}{"criteria_id": ev.beauty, "score": 9}); status != http.StatusOK {
		t.Fatalf("own update: %d %s", status, body)
	}

	// Once the round is locked nothing changes, even when the request names a criterion from a
	// round that is still open.
	e.mustAdmin("POST", "/api/admin/rounds/"+ev.gown+"/lock", nil)
	for _, criterion := range []string{ev.beauty, ev.answer} {
		if status, body := e.judge(ev.anaKey, "PUT", "/api/judge/scores/"+anaScore, map[string]interface{}{"criteria_id": criterion, "score": 2}); status != http.StatusConflict {
			t.Fatalf("locked update via %s: %d %s", criterion, status, body)
		}
	}
	if status, _ := e.judge(ev.anaKey, "POST", "/api/judge/scores", map[string]interface{}{"contestant_id": ev.andrea, "criteria_id": ev.poise, "score": 5}); status != http.StatusConflict {
		t.Fatalf("new score in locked round: %d", status)
	}
	var stored struct {
		Score float64 `bson:"score"`
	}
	id, _ := primitive.ObjectIDFromHex(anaScore)
	if err := e.db.Collection("scores").FindOne(context.Background(), bson.M{"_id": id}).Decode(&stored); err != nil || stored.Score != 9 {
		t.Fatalf("stored score = %v (%v), want 9", stored.Score, err)
	}

	// Scores outside the range, for missing contestants or from unassigned judges are refused.
	if status, _ := e.judge(ev.anaKey, "POST", "/api/judge/scores", map[string]interface{}{"contestant_id": ev.maria, "criteria_id": ev.answer, "score": 11}); status != http.StatusBadRequest {
		t.Fatalf("above max: %d", status)
	}
	if status, _ := e.judge(ev.anaKey, "POST", "/api/judge/scores", map[string]interface{}{"contestant_id": primitive.NewObjectID().Hex(), "criteria_id": ev.answer, "score": 5}); status != http.StatusBadRequest {
		t.Fatalf("missing contestant: %d", status)
	}
	outsider := decode[map[string]interface{}](t, e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{"name": "Guest", "status": "Accepted", "round_ids": []string{ev.gown}}))
	if status, _ := e.judge(outsider["access_key"].(string), "POST", "/api/judge/scores", map[string]interface{}{"contestant_id": ev.maria, "criteria_id": ev.answer, "score": 5}); status != http.StatusForbidden {
		t.Fatalf("unassigned judge: %d", status)
	}

	// Completed and upcoming rounds take no scores.
	for _, status := range []string{"Completed", "Upcoming"} {
		e.mustAdmin("PUT", "/api/admin/rounds/"+ev.qa, map[string]interface{}{"name": "Q&A", "order": 2, "weight": 40, "status": status, "cut_id": ev.cut})
		if code, body := e.judge(ev.anaKey, "POST", "/api/judge/scores", map[string]interface{}{"contestant_id": ev.maria, "criteria_id": ev.answer, "score": 5}); code != http.StatusConflict {
			t.Fatalf("%s round: %d %s", status, code, body)
		}
	}
}

func TestDeletesNeverDropScores(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	e.score(ev.anaKey, ev.maria, ev.beauty, 8)

	for _, path := range []string{
		"/api/admin/contestants/" + ev.maria,
		"/api/admin/criteria/" + ev.beauty,
		"/api/admin/rounds/" + ev.gown,
		"/api/admin/judges/" + ev.ana,
	} {
		status, body := e.admin("DELETE", path, nil)
		if status != http.StatusConflict || !strings.Contains(string(body), "1 score") {
			t.Fatalf("DELETE %s: %d %s", path, status, body)
		}
	}
	if n, _ := e.db.Collection("contestants").CountDocuments(context.Background(), bson.M{}); n != 3 {
		t.Fatalf("contestants left: %d", n)
	}

	// Without scores a round goes, and takes its criteria and judge assignments with it.
	e.mustAdmin("DELETE", "/api/admin/rounds/"+ev.qa, nil)
	qa, _ := primitive.ObjectIDFromHex(ev.qa)
	if n, _ := e.db.Collection("criteria").CountDocuments(context.Background(), bson.M{"round_id": qa}); n != 0 {
		t.Fatalf("criteria left for deleted round: %d", n)
	}
	if n, _ := e.db.Collection("judges").CountDocuments(context.Background(), bson.M{"round_ids": qa}); n != 0 {
		t.Fatalf("judges still assigned to deleted round: %d", n)
	}

	// Deleting a cut unlinks its rounds.
	e.mustAdmin("DELETE", "/api/admin/cuts/"+ev.cut, nil)
	cut, _ := primitive.ObjectIDFromHex(ev.cut)
	if n, _ := e.db.Collection("rounds").CountDocuments(context.Background(), bson.M{"cut_id": cut}); n != 0 {
		t.Fatalf("rounds still linked to deleted cut: %d", n)
	}
}

func TestAuditTrailRecordsAdminChanges(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()

	e.mustAdmin("PUT", "/api/admin/contestants/"+ev.maria, map[string]interface{}{"name": "Maria Santos", "pageant_number": 1, "category": "Female", "status": "Active"})
	e.mustAdmin("POST", "/api/admin/rounds/"+ev.gown+"/lock", nil)
	e.mustAdmin("POST", "/api/admin/judges/"+ev.ben+"/regenerate-key", nil)

	logs := decode[[]map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/audit-logs", nil))
	find := func(entity, action string) map[string]interface{} {
		for _, l := range logs {
			if l["entity_type"] == entity && l["action"] == action {
				return l
			}
		}
		t.Fatalf("no %s %s entry in %d logs", entity, action, len(logs))
		return nil
	}

	update := find("contestant", "update")
	if changes := update["changes"].(map[string]interface{}); changes["name"] != "Maria → Maria Santos" || len(changes) != 1 {
		t.Fatalf("contestant changes = %v", changes)
	}
	if update["user_type"] != "admin" || update["ip_address"] == "" {
		t.Fatalf("contestant entry = %v", update)
	}
	if changes := find("round", "lock")["changes"].(map[string]interface{}); changes["is_locked"] != "false → true" {
		t.Fatalf("lock changes = %v", changes)
	}
	key := find("judge", "regenerate-key")
	if changes := key["changes"].(map[string]interface{}); changes["access_key"] != "changed" {
		t.Fatalf("key changes = %v", changes)
	}
	raw, _ := json.Marshal(key)
	if strings.Contains(string(raw), ev.benKey) {
		t.Fatalf("judge key leaked into the audit trail: %s", raw)
	}
	find("contestant", "create")
	find("judge", "create")
}

var keyFormat = regexp.MustCompile(`^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$`)

func TestJudgeKeysAndSignInLimits(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()

	if !keyFormat.MatchString(ev.anaKey) {
		t.Fatalf("judge key %q is not a strong random key", ev.anaKey)
	}
	// Keys work from the header, in any case and without dashes.
	typed := strings.ToLower(strings.ReplaceAll(ev.anaKey, "-", ""))
	if status, body := e.do("GET", "/api/judges/verify", nil, map[string]string{"X-Access-Key": typed}); status != http.StatusOK {
		t.Fatalf("verify typed key: %d %s", status, body)
	}

	// The admin key itself is no longer accepted in place of a token.
	if status, _ := e.do("GET", "/api/admin/rounds", nil, map[string]string{"Authorization": "Bearer " + testAdminKey}); status != http.StatusUnauthorized {
		t.Fatalf("raw admin key accepted: %d", status)
	}

	// Repeated wrong keys get the device blocked, even for a correct key afterwards.
	for i := 0; i < 30; i++ {
		if status, _ := e.do("GET", "/api/judges/verify", nil, map[string]string{"X-Access-Key": "WRONG-KEY0-0000"}); status != http.StatusUnauthorized {
			t.Fatalf("attempt %d: %d", i+1, status)
		}
	}
	status, body := e.do("GET", "/api/judges/verify", nil, map[string]string{"X-Access-Key": ev.anaKey})
	if status != http.StatusTooManyRequests || !strings.Contains(string(body), "Try again in") {
		t.Fatalf("after 30 failures: %d %s", status, body)
	}

	for i := 0; i < 10; i++ {
		e.do("POST", "/api/admin/login", map[string]string{"admin_key": "nope"}, nil)
	}
	if status, _ := e.do("POST", "/api/admin/login", map[string]string{"admin_key": testAdminKey}, nil); status != http.StatusTooManyRequests {
		t.Fatalf("admin login after 10 failures: %d", status)
	}
}

type publicResults struct {
	Mode     string `json:"mode"`
	Total    int    `json:"total"`
	Revealed int    `json:"revealed"`
	Entries  []struct {
		Rank           int      `json:"rank"`
		Label          string   `json:"label"`
		ContestantName string   `json:"contestant_name"`
		WeightedScore  *float64 `json:"weighted_score"`
	} `json:"entries"`
}

func TestProjectorControlsWhatThePublicSees(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)
	e.mustAdmin("PUT", "/api/admin/settings/tiebreak", map[string]interface{}{"rules": []map[string]string{{"type": "criterion", "id": ev.answer}}})

	public := func() (publicResults, string) {
		status, body := e.do("GET", "/api/public/results", nil, nil)
		if status != http.StatusOK {
			t.Fatalf("public results: %d %s", status, body)
		}
		// The raw text is searched for names and scores; drop the timestamp, whose digits ("16.459Z")
		// can look like a score.
		fields := decode[map[string]interface{}](t, body)
		delete(fields, "updated_at")
		raw, _ := json.Marshal(fields)
		return decode[publicResults](t, body), string(raw)
	}

	// Default: the live leaderboard, as the projector always showed it.
	live, _ := public()
	if live.Mode != "live" || len(live.Entries) != 3 || live.Entries[0].ContestantName != "Andrea" || live.Entries[0].WeightedScore == nil {
		t.Fatalf("live: %+v", live)
	}

	setState := func(state map[string]interface{}) {
		base := map[string]interface{}{"mode": "live", "source": "overall", "division": "All", "top_n": 3, "show_scores": true}
		for k, v := range state {
			base[k] = v
		}
		e.mustAdmin("PUT", "/api/admin/projector", base)
	}

	setState(map[string]interface{}{"mode": "hidden"})
	hidden, raw := public()
	if len(hidden.Entries) != 0 || strings.Contains(raw, "Andrea") || strings.Contains(raw, "16.4") {
		t.Fatalf("hidden leaked results: %s", raw)
	}

	// A reveal shows places from the last one up, and nothing else.
	setState(map[string]interface{}{"mode": "reveal", "revealed": 1, "show_scores": false})
	reveal, raw := public()
	if reveal.Total != 3 || reveal.Revealed != 1 || len(reveal.Entries) != 1 || reveal.Entries[0].ContestantName != "Carlos" || reveal.Entries[0].Label != "2nd runner-up" {
		t.Fatalf("reveal 1: %s", raw)
	}
	if strings.Contains(raw, "Andrea") || strings.Contains(raw, "Maria") || strings.Contains(raw, "weighted_score") {
		t.Fatalf("reveal leaked unrevealed places or scores: %s", raw)
	}
	setState(map[string]interface{}{"mode": "reveal", "revealed": 3, "show_scores": false})
	if all, raw := public(); len(all.Entries) != 3 || all.Entries[0].Label != "Winner" || all.Entries[0].ContestantName != "Andrea" {
		t.Fatalf("reveal all: %s", raw)
	}

	// One division, ranked among itself.
	setState(map[string]interface{}{"division": "Female"})
	if female, raw := public(); len(female.Entries) != 2 || female.Entries[1].Rank != 2 {
		t.Fatalf("female: %s", raw)
	}

	if status, _ := e.admin("PUT", "/api/admin/projector", map[string]interface{}{"mode": "party", "source": "overall"}); status != http.StatusBadRequest {
		t.Fatalf("bad mode accepted: %d", status)
	}
}

func TestSpecialAwards(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	e.mustAdmin("POST", "/api/admin/awards", map[string]interface{}{"name": "Best in Gown", "source_type": "round", "source_id": ev.gown, "division": "All"})
	e.mustAdmin("POST", "/api/admin/awards", map[string]interface{}{"name": "Best Answer (Male)", "source_type": "criterion", "source_id": ev.answer, "division": "Male"})
	if status, _ := e.admin("POST", "/api/admin/awards", map[string]interface{}{"name": "Ghost", "source_type": "criterion", "source_id": primitive.NewObjectID().Hex()}); status != http.StatusBadRequest {
		t.Fatalf("award for a missing criterion accepted: %d", status)
	}

	results := decode[[]struct {
		Award struct {
			Name string `json:"name"`
		} `json:"award"`
		Standings []ranked `json:"standings"`
	}](t, e.mustAdmin("GET", "/api/admin/awards/results", nil))
	if len(results) != 2 {
		t.Fatalf("results: %+v", results)
	}
	if got := standing(results[0].Standings); got != "1 Maria 18.00; 2 Andrea 16.00; 3 Carlos 14.00; " {
		t.Fatalf("best in gown: %s", got)
	}
	if got := standing(results[1].Standings); got != "1 Carlos 12.00; " {
		t.Fatalf("best answer (male): %s", got)
	}
}

func TestBackupRestoreAndNewEvent(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	backup := e.mustAdmin("GET", "/api/admin/backup", nil)
	if !strings.Contains(string(backup), `"format":"tabulation-backup"`) {
		t.Fatalf("backup header missing: %.200s", backup)
	}

	cleared := decode[map[string]interface{}](t, e.mustAdmin("POST", "/api/admin/reset", map[string]string{"scope": "event"}))
	if safety, _ := cleared["safety_copy"].(string); safety == "" {
		t.Fatalf("no safety copy: %v", cleared)
	} else if _, err := os.Stat(safety); err != nil {
		t.Fatalf("safety copy missing: %v", err)
	}
	for _, name := range []string{"contestants", "scores", "rounds", "criteria", "judges"} {
		if n, _ := e.db.Collection(name).CountDocuments(context.Background(), bson.M{}); n != 0 {
			t.Fatalf("%s not cleared: %d", name, n)
		}
	}

	// Restoring brings everything back with the same ids, so the standings are identical.
	var file map[string]interface{}
	if err := json.Unmarshal(backup, &file); err != nil {
		t.Fatal(err)
	}
	restored := decode[struct {
		Restored map[string]float64 `json:"restored"`
	}](t, e.mustAdmin("POST", "/api/admin/restore", file)).Restored
	if restored["scores"] != 18 || restored["contestants"] != 3 {
		t.Fatalf("restored counts: %v", restored)
	}
	if got := standing(e.report("/api/admin/reports/total-scores")); !strings.HasPrefix(got, "1= ") || !strings.Contains(got, "3 Carlos 13.20") {
		t.Fatalf("after restore: %s", got)
	}

	if status, _ := e.admin("POST", "/api/admin/restore", map[string]string{"format": "something-else"}); status != http.StatusBadRequest {
		t.Fatalf("foreign file accepted: %d", status)
	}
	if n, _ := e.db.Collection("scores").CountDocuments(context.Background(), bson.M{}); n != 18 {
		t.Fatalf("a rejected restore changed data: %d scores", n)
	}
}

func TestLiveUpdatesSurviveTheWriteTimeout(t *testing.T) {
	e := newEnvWith(t, func(s *http.Server) { s.WriteTimeout = time.Second })
	ev := e.setupEvent()

	req, _ := http.NewRequest("GET", e.srv.URL+"/api/sse/stream", nil)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	res, err := http.DefaultClient.Do(req.WithContext(ctx))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()

	time.Sleep(1500 * time.Millisecond) // past the server's write timeout
	e.mustAdmin("POST", "/api/admin/rounds/"+ev.gown+"/lock", nil)

	lines := bufio.NewScanner(res.Body)
	for lines.Scan() {
		if lines.Text() == "event: round_status_changed" {
			return
		}
	}
	t.Fatalf("event never arrived: %v", lines.Err())
}

// A round tied to a division is a separate contest: only that division's contestants can be
// scored in it, and it doesn't count toward the other divisions' maximum.
func TestDivisionRoundIsASeparateContest(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()

	singing := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Singing finals", "order": 3, "weight": 100, "status": "Live", "division": "Singing"}))
	voice := idOf(t, e.mustAdmin("POST", "/api/admin/criteria", map[string]interface{}{"name": "Voice", "max_score": 10, "weight": 100, "round_id": singing}))
	// Editing a round keeps or changes its division like any other field.
	e.mustAdmin("PUT", "/api/admin/rounds/"+singing, map[string]interface{}{"name": "Singing finals", "order": 3, "weight": 100, "status": "Live", "division": ""})
	e.mustAdmin("PUT", "/api/admin/rounds/"+singing, map[string]interface{}{"name": "Singing finals", "order": 3, "weight": 100, "status": "Live", "division": "Singing"})
	if got := decode[map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/rounds/"+singing, nil))["division"]; got != "Singing" {
		t.Fatalf("division after edit: %v", got)
	}
	lea := idOf(t, e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Lea", "pageant_number": 21, "category": "Singing", "status": "Active"}))
	body := e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{"name": "Cora", "status": "Accepted", "round_ids": []string{singing}})
	coraKey := decode[map[string]interface{}](t, body)["access_key"].(string)

	if status, body := e.judge(coraKey, "POST", "/api/judge/scores", map[string]interface{}{
		"contestant_id": ev.maria, "criteria_id": voice, "score": 9,
	}); status != http.StatusBadRequest {
		t.Fatalf("pageant contestant scored in the singing round: %d %s", status, body)
	}
	if status, body := e.judge(ev.anaKey, "POST", "/api/judge/scores", map[string]interface{}{
		"contestant_id": lea, "criteria_id": ev.beauty, "score": 9,
	}); status != http.StatusBadRequest {
		t.Fatalf("singer scored in the pageant: %d %s", status, body)
	}
	e.score(coraKey, lea, voice, 9)

	names := func(key string) string {
		_, body := e.judge(key, "GET", "/api/judge/contestants", nil)
		out := ""
		for _, c := range decode[[]map[string]interface{}](t, body) {
			out += c["name"].(string) + " "
		}
		return out
	}
	if got := names(coraKey); got != "Lea " {
		t.Fatalf("singing judge sees: %s", got)
	}
	if got := names(ev.anaKey); strings.Contains(got, "Lea") || !strings.Contains(got, "Maria") {
		t.Fatalf("pageant judge sees: %s", got)
	}

	maxFor := func(category string) float64 {
		return decode[struct {
			Max float64 `json:"max_possible_weighted_score"`
		}](t, e.mustAdmin("GET", "/api/admin/reports/total-scores?category="+category, nil)).Max
	}
	if pageant, contest := maxFor("Female"), maxFor("Singing"); pageant != 20 || contest != 10 {
		t.Fatalf("maximums: Female %v (want 20), Singing %v (want 10)", pageant, contest)
	}
	if got := standing(e.report("/api/admin/reports/total-scores?category=Singing")); got != "1 Lea 9.00; " {
		t.Fatalf("singing ranking: %s", got)
	}
}

// A contestant entered in chosen rounds is scored and listed in those rounds only.
func TestContestantEnteredInChosenRoundsOnly(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()

	talent := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Talent", "order": 3, "weight": 0, "status": "Live"}))
	voice := idOf(t, e.mustAdmin("POST", "/api/admin/criteria", map[string]interface{}{"name": "Voice", "max_score": 10, "weight": 100, "round_id": talent}))
	spare := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Spare", "order": 4, "weight": 0, "status": "Upcoming"}))
	nina := idOf(t, e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Nina", "pageant_number": 9, "category": "Female", "status": "Active", "round_ids": []string{talent, spare}}))
	body := e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{"name": "Cora", "status": "Accepted", "round_ids": []string{talent}})
	coraKey := decode[map[string]interface{}](t, body)["access_key"].(string)
	body = e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{"name": "Gil", "status": "Accepted", "round_ids": []string{ev.gown}})
	gilKey := decode[map[string]interface{}](t, body)["access_key"].(string)

	if status, body := e.judge(ev.anaKey, "POST", "/api/judge/scores", map[string]interface{}{
		"contestant_id": nina, "criteria_id": ev.beauty, "score": 9,
	}); status != http.StatusBadRequest {
		t.Fatalf("scored outside her rounds: %d %s", status, body)
	}
	e.score(coraKey, nina, voice, 9)
	e.score(coraKey, ev.maria, voice, 8) // everyone else still follows their division

	names := func(key string) string {
		_, body := e.judge(key, "GET", "/api/judge/contestants", nil)
		out := ""
		for _, c := range decode[[]map[string]interface{}](t, body) {
			out += c["name"].(string) + " "
		}
		return out
	}
	if got := names(coraKey); !strings.Contains(got, "Nina") {
		t.Fatalf("talent judge sees: %s", got)
	}
	if got := names(gilKey); strings.Contains(got, "Nina") || !strings.Contains(got, "Maria") {
		t.Fatalf("gown judge sees: %s", got)
	}

	e.mustAdmin("DELETE", "/api/admin/rounds/"+spare, nil)
	entered := decode[map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/contestants/"+nina, nil))["round_ids"].([]interface{})
	if len(entered) != 1 || entered[0] != talent {
		t.Fatalf("entries after deleting a round: %v", entered)
	}
}

// An update changes only the fields the client sent, so a page that doesn't know a newer field
// (round entries, a round's division) can't wipe it.
func TestUpdatesKeepFieldsTheClientDidNotSend(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()

	nina := idOf(t, e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Nina", "pageant_number": 9, "category": "Female", "status": "Active", "round_ids": []string{ev.qa}}))
	contestant := func() map[string]interface{} {
		return decode[map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/contestants/"+nina, nil))
	}

	// An older page sends the contestant without round_ids: the entry stays.
	e.mustAdmin("PUT", "/api/admin/contestants/"+nina, map[string]interface{}{"name": "Nina R.", "pageant_number": 9, "category": "Female", "status": "Active"})
	if got := contestant(); got["name"] != "Nina R." || len(got["round_ids"].([]interface{})) != 1 {
		t.Fatalf("after an update without round_ids: %v", got)
	}
	// An empty list is a real change: back to every round for the division.
	e.mustAdmin("PUT", "/api/admin/contestants/"+nina, map[string]interface{}{"name": "Nina R.", "pageant_number": 9, "category": "Female", "status": "Active", "round_ids": []string{}})
	if _, has := contestant()["round_ids"]; has {
		t.Fatalf("round_ids should be cleared: %v", contestant())
	}

	// Same for a round: an update without division keeps it.
	singing := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Singing", "order": 3, "weight": 0, "status": "Live", "division": "Singing"}))
	e.mustAdmin("PUT", "/api/admin/rounds/"+singing, map[string]interface{}{"name": "Singing finals", "order": 3, "weight": 0, "status": "Live"})
	round := decode[map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/rounds/"+singing, nil))
	if round["division"] != "Singing" || round["name"] != "Singing finals" {
		t.Fatalf("round after an update without division: %v", round)
	}
}

// Rounds and contestants refer to a division by name, so a branding save must not orphan them.
func TestDivisionChangesFollowTheBranding(t *testing.T) {
	e := newEnv(t)
	divisions := func(names ...string) []map[string]interface{} {
		out := []map[string]interface{}{}
		for _, n := range names {
			out = append(out, map[string]interface{}{"id": strings.ToLower(n), "name": n})
		}
		return out
	}
	save := func(id string, names ...string) (int, []byte) {
		return e.admin("PUT", "/api/admin/branding/"+id, map[string]interface{}{"event_name": "Fiesta", "is_active": true, "category_mode": "custom", "divisions": divisions(names...)})
	}
	id := idOf(t, e.mustAdmin("POST", "/api/admin/branding", map[string]interface{}{"event_name": "Fiesta", "is_active": true, "category_mode": "custom", "divisions": divisions("Female", "Sing")}))
	lea := idOf(t, e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Lea", "pageant_number": 1, "category": "Sing", "status": "Active"}))
	round := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Singing", "order": 1, "weight": 0, "status": "Live", "division": "Sing"}))

	// A division still in use can't be removed; the answer names what uses it.
	status, body := save(id, "Female")
	var refusal struct {
		Code        string   `json:"code"`
		Division    string   `json:"division"`
		Contestants int64    `json:"contestants"`
		Rounds      []string `json:"rounds"`
	}
	if status != http.StatusConflict || json.Unmarshal(body, &refusal) != nil || refusal.Code != "division_in_use" ||
		refusal.Division != "Sing" || refusal.Contestants != 1 || len(refusal.Rounds) != 1 || refusal.Rounds[0] != "Singing" {
		t.Fatalf("removing a used division: %d %s", status, body)
	}
	// Renaming it (same id) carries the contestants and rounds along.
	if status, body := e.admin("PUT", "/api/admin/branding/"+id, map[string]interface{}{"event_name": "Fiesta", "is_active": true, "category_mode": "custom",
		"divisions": []map[string]interface{}{{"id": "female", "name": "Female"}, {"id": "sing", "name": "Singing Contest"}}}); status != http.StatusOK {
		t.Fatalf("rename: %d %s", status, body)
	}
	if got := decode[map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/contestants/"+lea, nil))["category"]; got != "Singing Contest" {
		t.Fatalf("contestant division after rename: %v", got)
	}
	if got := decode[map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/rounds/"+round, nil))["division"]; got != "Singing Contest" {
		t.Fatalf("round division after rename: %v", got)
	}
	// Once nothing uses it, it can go.
	e.mustAdmin("DELETE", "/api/admin/contestants/"+lea, nil)
	e.mustAdmin("DELETE", "/api/admin/rounds/"+round, nil)
	if status, body := save(id, "Female"); status != http.StatusOK {
		t.Fatalf("removing an unused division: %d %s", status, body)
	}
}

// A logo the PDF library can't embed (an SVG) must not break the score sheets: it is skipped.
func TestScoreSheetsSurviveAnUnsupportedLogo(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	svg := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>`))
	var png bytes.Buffer
	if err := gopng.Encode(&png, image.NewRGBA(image.Rect(0, 0, 4, 4))); err != nil {
		t.Fatal(err)
	}
	pngURL := "data:image/png;base64," + base64.StdEncoding.EncodeToString(png.Bytes())

	for name, logo := range map[string]string{"svg": svg, "png": pngURL, "broken": "data:image/png;base64,AAAA", "none": ""} {
		e.mustAdmin("POST", "/api/admin/branding", map[string]interface{}{"event_name": "Fiesta", "event_logo": logo, "is_active": true, "category_mode": "both"})
		for _, path := range []string{"/api/admin/scoresheets/blank?judge_id=" + ev.ana + "&round_id=" + ev.gown, "/api/admin/scoresheets/filled?judge_id=" + ev.ana} {
			status, body := e.admin("GET", path, nil)
			if status != http.StatusOK || !bytes.HasPrefix(body, []byte("%PDF")) {
				t.Fatalf("%s logo, %s: %d %.60s", name, path, status, body)
			}
		}
	}
}

// pdfText returns the text drawn in a PDF, inflating its compressed content streams.
func pdfText(t *testing.T, pdf []byte) string {
	t.Helper()
	var text strings.Builder
	rest := pdf
	for {
		start := bytes.Index(rest, []byte("stream"))
		if start < 0 {
			break
		}
		rest = rest[start+len("stream"):]
		rest = bytes.TrimLeft(rest, "\r\n")
		end := bytes.Index(rest, []byte("endstream"))
		if end < 0 {
			break
		}
		if r, err := zlib.NewReader(bytes.NewReader(rest[:end])); err == nil {
			if inflated, err := io.ReadAll(r); err == nil {
				text.Write(inflated)
			}
		}
		rest = rest[end+len("endstream"):]
	}
	return text.String()
}

// Only the judges and the tabulator sign a result: one line per judge who can score the report,
// then the tabulator; no other signatories.
func TestResultPDFsAreSignedByJudgesAndTheTabulatorOnly(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent() // Ana and Ben are accepted and assigned to both rounds
	e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{"name": "Gil", "status": "Accepted", "round_ids": []string{ev.qa}})
	e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{"name": "Pia", "status": "Pending", "round_ids": []string{ev.gown}})
	scoreEvent(e, ev)

	pdfFor := func(path string) string {
		status, body := e.admin("GET", path, nil)
		if status != http.StatusOK || !bytes.HasPrefix(body, []byte("%PDF")) {
			t.Fatalf("%s: %d %.60s", path, status, body)
		}
		return pdfText(t, body)
	}
	check := func(path string, want, notWant []string) {
		t.Helper()
		text := pdfFor(path)
		for _, w := range append([]string{"Tabulator", "Judge"}, want...) {
			if !strings.Contains(text, "("+w+")") {
				t.Errorf("%s: %q missing from the signatures", path, w)
			}
		}
		for _, n := range append([]string{"Chief Adjudicator", "Head Scrutineer", "Internal Auditor"}, notWant...) {
			if strings.Contains(text, n) {
				t.Errorf("%s: %q should not be there", path, n)
			}
		}
	}

	check("/api/admin/reports/pdf/total-scores", []string{"Ana", "Ben", "Gil"}, []string{"Pia"})
	check("/api/admin/reports/pdf/round-scores?round_id="+ev.gown, []string{"Ana", "Ben"}, []string{"Gil", "Pia"})
	check("/api/admin/reports/pdf/judge-scores?judge_id="+ev.ben, []string{"Ben"}, []string{"Gil", "Pia"})
	check("/api/admin/reports/pdf/cut-scores?cut_id="+ev.cut, []string{"Tabulator"}, []string{"Pia"})
	check("/api/admin/reports/pdf/cross-tab?round_id="+ev.qa, []string{"Ana", "Ben", "Gil"}, []string{"Pia"})
}

// The weighted score decides the ranking but is not printed on the signed PDFs.
func TestSignedPDFsHideTheWeightedColumn(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	// The ranking still follows the weighted score: Maria and Andrea tie on 16.40 (listed by number), Carlos is third,
	// although Maria has the higher raw total.
	if got := standing(e.report("/api/admin/reports/total-scores")); got != "1= Maria 16.40; 1= Andrea 16.40; 3 Carlos 13.20; " {
		t.Fatalf("ranking: %s", got)
	}
	for _, path := range []string{
		"/api/admin/reports/pdf/total-scores",
		"/api/admin/reports/pdf/round-scores?round_id=" + ev.gown,
		"/api/admin/reports/pdf/cut-scores?cut_id=" + ev.cut,
	} {
		status, body := e.admin("GET", path, nil)
		if status != http.StatusOK {
			t.Fatalf("%s: %d", path, status)
		}
		text := pdfText(t, body)
		if strings.Contains(text, "Weighted") {
			t.Errorf("%s still prints a Weighted column", path)
		}
		wantRaw := "Raw Total"
		if !strings.Contains(path, "total-scores") {
			wantRaw = "Raw Scores" // the by-round and by-cut tables
		}
		for _, want := range []string{"Rank", wantRaw, "Andrea"} {
			if !strings.Contains(text, want) {
				t.Errorf("%s: %q missing", path, want)
			}
		}
	}
}

// The detailed breakdown (cross-tabulation) has the same official look as the other reports and
// fits one landscape page for a small event, instead of spilling the footer onto blank pages.
func TestDetailedBreakdownPDF(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	status, body := e.admin("GET", "/api/admin/reports/pdf/cross-tab?round_id="+ev.gown, nil)
	if status != http.StatusOK || !bytes.HasPrefix(body, []byte("%PDF")) {
		t.Fatalf("cross-tab: %d %.60s", status, body)
	}
	text := pdfText(t, body)
	for _, want := range []string{"DETAILED BREAKDOWN: Evening gown", "(Contestant)", "(Total)", "(Ana)", "(Ben)", "Maria", "Tabulator"} {
		if !strings.Contains(text, want) {
			t.Errorf("%q missing from the breakdown", want)
		}
	}
	if strings.Contains(text, "Contestant / Judges") {
		t.Error("the old header is still there")
	}
	// One page means one footer: no blank pages holding only the footer.
	if got := strings.Count(text, "VERIFICATION HASH"); got != 1 {
		t.Errorf("%d footers, want 1 page", got)
	}
}

// A separate report logo is printed on the PDFs; it falls back to the event logo, and bad
// uploads are refused. The public branding response leaves it out.
func TestReportLogo(t *testing.T) {
	e := newEnv(t)
	ev := e.setupEvent()
	scoreEvent(e, ev)

	dataURL := func(mime string, data []byte) string {
		return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)
	}
	var png bytes.Buffer
	if err := gopng.Encode(&png, image.NewRGBA(image.Rect(0, 0, 60, 20))); err != nil {
		t.Fatal(err)
	}
	pngLogo := dataURL("image/png", png.Bytes())
	svgLogo := dataURL("image/svg+xml", []byte(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>`))

	branding := func(eventLogo, reportLogo string) map[string]interface{} {
		return map[string]interface{}{"event_name": "Fiesta", "event_logo": eventLogo, "report_logo": reportLogo, "is_active": true, "category_mode": "both"}
	}
	id := idOf(t, e.mustAdmin("POST", "/api/admin/branding", branding(svgLogo, pngLogo)))
	hasImage := func(path string) bool {
		status, body := e.admin("GET", path, nil)
		if status != http.StatusOK || !bytes.HasPrefix(body, []byte("%PDF")) {
			t.Fatalf("%s: %d %.60s", path, status, body)
		}
		return bytes.Contains(body, []byte("/Subtype /Image"))
	}
	pdfs := []string{
		"/api/admin/reports/pdf/total-scores",
		"/api/admin/reports/pdf/cross-tab?round_id=" + ev.gown,
		"/api/admin/scoresheets/blank?round_id=" + ev.gown,
	}

	// The report logo prints even though the event logo is an SVG the PDF can't show.
	for _, path := range pdfs {
		if !hasImage(path) {
			t.Errorf("%s: the report logo is not printed", path)
		}
	}

	// Without a report logo, a printable event logo is used; an SVG one is skipped.
	e.mustAdmin("PUT", "/api/admin/branding/"+id, branding(pngLogo, ""))
	if !hasImage(pdfs[0]) {
		t.Error("the event logo should be the fallback")
	}
	e.mustAdmin("PUT", "/api/admin/branding/"+id, branding(svgLogo, ""))
	for _, path := range pdfs {
		if hasImage(path) {
			t.Errorf("%s: an SVG logo should be skipped, not printed", path)
		}
	}

	// Uploads the PDFs can't print are refused with a message, and nothing is saved.
	e.mustAdmin("PUT", "/api/admin/branding/"+id, branding(svgLogo, pngLogo))
	for name, bad := range map[string]string{"svg": svgLogo, "link": "https://example.com/logo.png", "broken": dataURL("image/png", []byte("not an image")), "huge": dataURL("image/png", append(png.Bytes(), make([]byte, 4<<20)...))} {
		if status, body := e.admin("PUT", "/api/admin/branding/"+id, branding(svgLogo, bad)); status != http.StatusBadRequest || !strings.Contains(string(body), "report logo") && !strings.Contains(string(body), "Report logo") {
			t.Errorf("%s report logo: %d %.80s", name, status, body)
		}
	}

	// Admins get it back for editing; the public branding response leaves it out.
	list := decode[[]map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/branding", nil))
	if len(list) != 1 || list[0]["report_logo"] != pngLogo {
		t.Fatalf("admin branding lost the report logo")
	}
	status, body := e.do("GET", "/api/branding/active", nil, nil)
	if status != http.StatusOK || strings.Contains(string(body), "base64,iVBOR") || decode[map[string]interface{}](t, body)["report_logo"] != "" {
		t.Fatalf("public branding should not carry the report logo: %d", status)
	}
}

// Rounds limited to a removed division can be opened to every division on request; contestants
// in it still have to be moved by hand, and nothing changes when the save is refused.
func TestRemovingADivisionCanOpenItsRounds(t *testing.T) {
	e := newEnv(t)
	body := func(names ...string) map[string]interface{} {
		divisions := []map[string]interface{}{}
		for _, n := range names {
			divisions = append(divisions, map[string]interface{}{"id": strings.ToLower(n), "name": n})
		}
		return map[string]interface{}{"event_name": "Fiesta", "is_active": true, "category_mode": "custom", "divisions": divisions}
	}
	id := idOf(t, e.mustAdmin("POST", "/api/admin/branding", body("Male", "Female")))
	gown := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Sport Wear", "order": 2, "weight": 50, "status": "Live", "division": "Male"}))
	talent := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Talent", "order": 1, "weight": 50, "status": "Live", "division": "male"}))
	open := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Opening", "order": 3, "weight": 0, "status": "Live"}))
	division := func(round string) interface{} {
		return decode[map[string]interface{}](t, e.mustAdmin("GET", "/api/admin/rounds/"+round, nil))["division"]
	}

	// Refused without the option, and the rounds are untouched; the names follow round order.
	status, raw := e.admin("PUT", "/api/admin/branding/"+id, body("Female"))
	var refusal struct{ Rounds []string }
	if status != http.StatusConflict || json.Unmarshal(raw, &refusal) != nil || strings.Join(refusal.Rounds, ",") != "Talent,Sport Wear" {
		t.Fatalf("refusal: %d %s", status, raw)
	}
	if division(gown) != "Male" || division(talent) != "male" {
		t.Fatal("a refused save changed the rounds")
	}

	// With the option, those rounds open to every division and the division goes.
	if status, raw := e.admin("PUT", "/api/admin/branding/"+id+"?release_rounds=1", body("Female")); status != http.StatusOK {
		t.Fatalf("release: %d %s", status, raw)
	}
	for _, round := range []string{gown, talent, open} {
		if got := division(round); got != nil && got != "" {
			t.Fatalf("round %s is still limited to %v", round, got)
		}
	}

	// A contestant in a removed division is never released: they have to be moved.
	e.mustAdmin("PUT", "/api/admin/branding/"+id, body("Female", "Dance"))
	e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Ambo", "pageant_number": 1, "category": "Dance", "status": "Active"})
	dance := idOf(t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Dance", "order": 4, "weight": 0, "status": "Live", "division": "Dance"}))
	status, raw = e.admin("PUT", "/api/admin/branding/"+id+"?release_rounds=1", body("Female"))
	if status != http.StatusConflict || !strings.Contains(string(raw), "still has 1 contestant") {
		t.Fatalf("a division with contestants: %d %s", status, raw)
	}
	if division(dance) != "Dance" {
		t.Fatal("the round was released although a contestant still needs the division")
	}
}
