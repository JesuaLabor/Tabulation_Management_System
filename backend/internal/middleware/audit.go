package middleware

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"pageant-tabulation/internal/services"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// auditResource maps the first path segment under /api/admin to the audit entity and the
// collection that holds it.
var auditResource = map[string]struct{ entity, collection string }{
	"contestants": {"contestant", "contestants"},
	"judges":      {"judge", "judges"},
	"criteria":    {"criteria", "criteria"},
	"rounds":      {"round", "rounds"},
	"cuts":        {"cut", "cuts"},
	"branding":    {"branding", "branding"},
	"awards":      {"award", "awards"},
	"events":      {"event", "events"},
	"projector":   {"projector", "settings"},
	"settings":    {"settings", "settings"},
	"restore":     {"system", ""},
	"reset":       {"system", ""},
}

// Requests whose bodies are not worth keeping (a whole backup file) or must not be read twice.
var auditSkipBody = map[string]bool{"restore": true}

type auditTarget struct {
	entity     string
	collection string
	id         primitive.ObjectID
	settingKey string // settings documents are keyed by name, not ObjectID
	action     string
	segment    string
}

func auditTargetFor(r *http.Request) (auditTarget, bool) {
	path := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/admin"), "/")
	parts := strings.Split(path, "/")
	resource, ok := auditResource[parts[0]]
	if !ok {
		return auditTarget{}, false
	}
	t := auditTarget{entity: resource.entity, collection: resource.collection, segment: parts[0]}

	switch parts[0] {
	case "projector":
		t.settingKey = "projector"
	case "settings":
		if len(parts) < 2 {
			return auditTarget{}, false
		}
		t.entity = parts[1] // e.g. "tiebreak"
		t.settingKey = parts[1]
	case "restore", "reset":
		t.action = parts[0]
		return t, true
	}

	if len(parts) > 1 {
		if id, err := primitive.ObjectIDFromHex(parts[1]); err == nil {
			t.id = id
		}
	}

	switch {
	case len(parts) >= 3 && r.Method == http.MethodPost:
		t.action = parts[2] // lock, unlock, activate, regenerate-key
	case r.Method == http.MethodPost:
		t.action = "create"
	case r.Method == http.MethodPut:
		t.action = "update"
	case r.Method == http.MethodDelete:
		t.action = "delete"
	default:
		return auditTarget{}, false
	}
	return t, true
}

// AdminAudit records every successful change made through the admin API: what changed, the
// values before and after, and the address of the device that made it.
func AdminAudit(audit *services.AuditService, trustProxy bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions {
				next.ServeHTTP(w, r)
				return
			}
			target, ok := auditTargetFor(r)
			if !ok {
				next.ServeHTTP(w, r)
				return
			}

			// Keep a copy of the body for the log without limiting what the handler can read.
			var body []byte
			if r.Body != nil && !auditSkipBody[target.segment] {
				body, _ = io.ReadAll(io.LimitReader(r.Body, 8<<20))
				r.Body = io.NopCloser(io.MultiReader(bytes.NewReader(body), r.Body))
			}

			var lookup interface{}
			if target.settingKey != "" {
				lookup = target.settingKey
			} else if !target.id.IsZero() {
				lookup = target.id
			}
			before := audit.Snapshot(r.Context(), target.collection, lookup)

			recorder := &captureWriter{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(recorder, r)
			if recorder.status >= 400 {
				return
			}

			ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Second)
			defer cancel()

			var after map[string]interface{}
			switch target.action {
			case "create", "restore", "reset":
				_ = json.Unmarshal(recorder.body.Bytes(), &after)
				if target.id.IsZero() {
					if hex, ok := after["id"].(string); ok {
						target.id, _ = primitive.ObjectIDFromHex(hex)
					}
				}
			case "delete":
			case "update":
				if err := json.Unmarshal(body, &after); err != nil || after == nil {
					after = audit.Snapshot(ctx, target.collection, lookup)
				}
				// Each step of a winner reveal is worth its own line in the trail.
				if target.entity == "projector" && before != nil && after != nil && after["mode"] == "reveal" &&
					fmt.Sprint(before["revealed"]) != fmt.Sprint(after["revealed"]) {
					target.action = "reveal"
				}
			default:
				after = audit.Snapshot(ctx, target.collection, lookup)
			}

			audit.LogAdminAction(ctx, services.AdminAction{
				Entity:   target.entity,
				EntityID: target.id,
				Action:   target.action,
				Old:      before,
				New:      after,
				IP:       ClientIP(r, trustProxy),
			})
		})
	}
}

// captureWriter records the status and keeps up to 256 KB of the response for the log.
type captureWriter struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
	body        bytes.Buffer
}

func (c *captureWriter) WriteHeader(code int) {
	if !c.wroteHeader {
		c.status = code
		c.wroteHeader = true
	}
	c.ResponseWriter.WriteHeader(code)
}

func (c *captureWriter) Write(b []byte) (int, error) {
	c.wroteHeader = true
	if room := 256<<10 - c.body.Len(); room > 0 {
		if len(b) < room {
			room = len(b)
		}
		c.body.Write(b[:room])
	}
	return c.ResponseWriter.Write(b)
}

func (c *captureWriter) Unwrap() http.ResponseWriter {
	return c.ResponseWriter
}
