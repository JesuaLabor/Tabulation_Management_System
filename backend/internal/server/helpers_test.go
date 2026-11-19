package server_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"pageant-tabulation/internal/database"
	"pageant-tabulation/internal/server"
	"pageant-tabulation/internal/testdb"

	"go.mongodb.org/mongo-driver/mongo"
)

const testAdminKey = "test-admin-key-0123456789"

// env is a running API on a throwaway database, signed in as admin.
type env struct {
	t     *testing.T
	srv   *httptest.Server
	db    *mongo.Database
	token string
	dir   string
}

func newEnv(t *testing.T) *env {
	return newEnvWith(t, nil)
}

// newEnvWith lets a test adjust the http.Server (for example its timeouts) before it starts.
func newEnvWith(t *testing.T, configure func(*http.Server)) *env {
	t.Helper()
	client, db := testdb.New(t)
	if err := database.CreateScoreUniqueIndex(db.Collection("scores")); err != nil {
		t.Fatalf("index: %v", err)
	}
	dir := t.TempDir()
	srv := httptest.NewUnstartedServer(server.New(client, db, server.Config{
		AdminKey:       testAdminKey,
		AllowedOrigins: "*",
		BackupDir:      dir,
	}))
	if configure != nil {
		configure(srv.Config)
	}
	srv.Start()
	t.Cleanup(srv.Close)

	e := &env{t: t, srv: srv, db: db, dir: dir}
	status, body := e.do(http.MethodPost, "/api/admin/login", map[string]string{"admin_key": testAdminKey}, nil)
	if status != http.StatusOK {
		t.Fatalf("login: %d %s", status, body)
	}
	e.token = decode[map[string]interface{}](t, body)["token"].(string)
	return e
}

func (e *env) do(method, path string, payload interface{}, headers map[string]string) (int, []byte) {
	e.t.Helper()
	var reader io.Reader
	if payload != nil {
		data, err := json.Marshal(payload)
		if err != nil {
			e.t.Fatalf("marshal: %v", err)
		}
		reader = bytes.NewReader(data)
	}
	req, err := http.NewRequest(method, e.srv.URL+path, reader)
	if err != nil {
		e.t.Fatalf("request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	return res.StatusCode, body
}

func (e *env) admin(method, path string, payload interface{}) (int, []byte) {
	e.t.Helper()
	return e.do(method, path, payload, map[string]string{"Authorization": "Bearer " + e.token})
}

func (e *env) judge(key, method, path string, payload interface{}) (int, []byte) {
	e.t.Helper()
	return e.do(method, path, payload, map[string]string{"X-Access-Key": key})
}

// mustAdmin performs an admin request and fails the test unless it succeeds.
func (e *env) mustAdmin(method, path string, payload interface{}) []byte {
	e.t.Helper()
	status, body := e.admin(method, path, payload)
	if status >= 300 {
		e.t.Fatalf("%s %s: %d %s", method, path, status, body)
	}
	return body
}

func decode[T any](t *testing.T, data []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(data, &v); err != nil {
		t.Fatalf("decode %q: %v", data, err)
	}
	return v
}

func idOf(t *testing.T, body []byte) string {
	t.Helper()
	id, _ := decode[map[string]interface{}](t, body)["id"].(string)
	if id == "" {
		t.Fatalf("no id in %s", body)
	}
	return id
}

// event is a small pageant: two rounds (60% / 40%), two judges and three contestants.
type event struct {
	cut                   string
	gown, qa              string // rounds
	beauty, poise, answer string // criteria: beauty & poise in gown, answer in Q&A
	ana, ben              string // judge ids
	anaKey, benKey        string
	maria, carlos, andrea string // contestants
}

func (e *env) setupEvent() event {
	e.t.Helper()
	var ev event
	ev.cut = idOf(e.t, e.mustAdmin("POST", "/api/admin/cuts", map[string]interface{}{"name": "Finals", "count": 3}))
	ev.gown = idOf(e.t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Evening gown", "order": 1, "weight": 60, "status": "Live", "cut_id": ev.cut}))
	ev.qa = idOf(e.t, e.mustAdmin("POST", "/api/admin/rounds", map[string]interface{}{"name": "Q&A", "order": 2, "weight": 40, "status": "Live", "cut_id": ev.cut}))
	ev.beauty = idOf(e.t, e.mustAdmin("POST", "/api/admin/criteria", map[string]interface{}{"name": "Beauty", "max_score": 10, "weight": 50, "round_id": ev.gown}))
	ev.poise = idOf(e.t, e.mustAdmin("POST", "/api/admin/criteria", map[string]interface{}{"name": "Poise", "max_score": 10, "weight": 50, "round_id": ev.gown}))
	ev.answer = idOf(e.t, e.mustAdmin("POST", "/api/admin/criteria", map[string]interface{}{"name": "Answer", "max_score": 10, "weight": 100, "round_id": ev.qa}))
	ev.maria = idOf(e.t, e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Maria", "pageant_number": 1, "category": "Female", "status": "Active"}))
	ev.carlos = idOf(e.t, e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Carlos", "pageant_number": 2, "category": "Male", "status": "Active"}))
	ev.andrea = idOf(e.t, e.mustAdmin("POST", "/api/admin/contestants", map[string]interface{}{"name": "Andrea", "pageant_number": 3, "category": "Female", "status": "Active"}))

	for _, j := range []struct {
		name string
		id   *string
		key  *string
	}{{"Ana", &ev.ana, &ev.anaKey}, {"Ben", &ev.ben, &ev.benKey}} {
		body := e.mustAdmin("POST", "/api/admin/judges", map[string]interface{}{
			"name": j.name, "status": "Accepted", "round_ids": []string{ev.gown, ev.qa},
		})
		judge := decode[map[string]interface{}](e.t, body)
		*j.id = judge["id"].(string)
		*j.key = judge["access_key"].(string)
	}
	return ev
}

// score submits a judge's score and fails the test unless it is accepted.
func (e *env) score(key, contestant, criterion string, value float64) {
	e.t.Helper()
	status, body := e.judge(key, "POST", "/api/judge/scores", map[string]interface{}{
		"contestant_id": contestant, "criteria_id": criterion, "score": value,
	})
	if status != http.StatusCreated {
		e.t.Fatalf("score %v: %d %s", value, status, body)
	}
}

type ranked struct {
	ContestantName string  `json:"contestant_name"`
	WeightedScore  float64 `json:"weighted_score"`
	Rank           int     `json:"rank"`
	IsTied         bool    `json:"is_tied"`
	TieBreak       string  `json:"tie_break"`
	RoundName      string  `json:"round_name"`
}

func (e *env) report(path string) []ranked {
	e.t.Helper()
	return decode[struct {
		Scores []ranked `json:"scores"`
	}](e.t, e.mustAdmin("GET", path, nil)).Scores
}

func standing(rows []ranked) string {
	out := ""
	for _, r := range rows {
		tie := ""
		if r.IsTied {
			tie = "="
		}
		out += fmt.Sprintf("%d%s %s %.2f; ", r.Rank, tie, r.ContestantName, r.WeightedScore)
	}
	return out
}
