package services

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"time"

	"pageant-tabulation/internal/domain/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

// AdminAction is one change made from the admin console.
type AdminAction struct {
	Entity   string             // "contestant", "round", "projector", …
	EntityID primitive.ObjectID // zero for settings and system actions
	Action   string             // "create", "update", "delete", "lock", "reveal", …
	Old      map[string]interface{}
	New      map[string]interface{}
	IP       string
}

// Fields that change on every write and would only add noise to the change list.
var auditIgnoredFields = map[string]bool{"_id": true, "id": true, "created_at": true, "updated_at": true}

// Secrets are never written to the audit trail; a change shows up as "changed".
var auditSecretFields = map[string]bool{"access_key": true, "admin_key": true}

// LogAdminAction stores an admin change with a field-by-field summary of what changed.
func (s *AuditService) LogAdminAction(ctx context.Context, a AdminAction) {
	old := SanitizeForAudit(a.Old)
	updated := SanitizeForAudit(a.New)

	// Compare the real values (a masked key would look unchanged) and show the sanitized ones.
	changes := map[string]string{}
	if a.Action != "delete" && a.Action != "create" {
		keys := make([]string, 0, len(a.New))
		for k := range a.New {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			if auditIgnoredFields[k] {
				continue
			}
			if a.Old != nil && sameAuditValue(a.Old[k], a.New[k]) {
				continue
			}
			if auditSecretFields[k] {
				changes[k] = "changed"
				continue
			}
			changes[k] = fmt.Sprintf("%s → %s", auditText(old[k]), auditText(updated[k]))
		}
	}

	entry := &models.AuditLog{
		ID:         primitive.NewObjectID(),
		EntityType: a.Entity,
		EntityID:   a.EntityID,
		Action:     a.Action,
		UserType:   "admin",
		UserName:   "Admin",
		Changes:    changes,
		Timestamp:  time.Now(),
		IPAddress:  a.IP,
	}
	if old != nil {
		entry.OldValue = old
	}
	if updated != nil {
		entry.NewValue = updated
	}
	if _, err := s.collection.InsertOne(ctx, entry); err != nil {
		slog.Warn("Failed to write audit log", "entity", a.Entity, "action", a.Action, "error", err)
	}
}

// Snapshot reads a record as plain JSON-style values, for the "before" side of a change.
func (s *AuditService) Snapshot(ctx context.Context, collection string, id interface{}) map[string]interface{} {
	if collection == "" || id == nil {
		return nil
	}
	raw, err := s.db.Collection(collection).FindOne(ctx, bson.M{"_id": id}).Raw()
	if err != nil {
		return nil
	}
	ext, err := bson.MarshalExtJSON(raw, false, false)
	if err != nil {
		return nil
	}
	var doc map[string]interface{}
	if err := json.Unmarshal(ext, &doc); err != nil {
		return nil
	}
	simplified, _ := simplifyExtJSON(doc).(map[string]interface{})
	return simplified
}

// sameAuditValue compares a stored value with a submitted one. Dates are compared as instants,
// because the database and the browser write the same moment in different formats.
func sameAuditValue(a, b interface{}) bool {
	if reflect.DeepEqual(a, b) {
		return true
	}
	as, aok := a.(string)
	bs, bok := b.(string)
	if aok && bok {
		at, aerr := time.Parse(time.RFC3339Nano, as)
		bt, berr := time.Parse(time.RFC3339Nano, bs)
		return aerr == nil && berr == nil && at.Truncate(time.Millisecond).Equal(bt.Truncate(time.Millisecond))
	}
	return false
}

// simplifyExtJSON turns {"$oid": "…"} and {"$date": "…"} wrappers back into plain values.
func simplifyExtJSON(v interface{}) interface{} {
	switch t := v.(type) {
	case map[string]interface{}:
		if len(t) == 1 {
			// Dates outside 1970–9999 come as milliseconds; give them the usual text form.
			if date, ok := t["$date"].(map[string]interface{}); ok {
				if ms, ok := date["$numberLong"].(string); ok {
					if n, err := strconv.ParseInt(ms, 10, 64); err == nil {
						return time.UnixMilli(n).UTC().Format(time.RFC3339Nano)
					}
				}
			}
			for _, key := range []string{"$oid", "$date", "$numberLong", "$numberDecimal"} {
				if inner, ok := t[key]; ok {
					return simplifyExtJSON(inner)
				}
			}
		}
		out := make(map[string]interface{}, len(t))
		for k, inner := range t {
			out[k] = simplifyExtJSON(inner)
		}
		return out
	case []interface{}:
		out := make([]interface{}, len(t))
		for i, inner := range t {
			out[i] = simplifyExtJSON(inner)
		}
		return out
	default:
		return v
	}
}

// SanitizeForAudit hides secrets and replaces uploaded files and very long text with a short note.
func SanitizeForAudit(doc map[string]interface{}) map[string]interface{} {
	if doc == nil {
		return nil
	}
	out := make(map[string]interface{}, len(doc))
	for k, v := range doc {
		if auditSecretFields[k] {
			if s, ok := v.(string); ok && s != "" {
				out[k] = "••••"
			} else {
				out[k] = v
			}
			continue
		}
		out[k] = sanitizeValue(v)
	}
	return out
}

func sanitizeValue(v interface{}) interface{} {
	switch t := v.(type) {
	case string:
		if strings.HasPrefix(t, "data:") {
			return "(uploaded file)"
		}
		if len(t) > 300 {
			return t[:300] + "…"
		}
		return t
	case map[string]interface{}:
		return SanitizeForAudit(t)
	case []interface{}:
		out := make([]interface{}, len(t))
		for i, inner := range t {
			out[i] = sanitizeValue(inner)
		}
		return out
	default:
		return v
	}
}

func auditText(v interface{}) string {
	if v == nil {
		return "(none)"
	}
	var text string
	switch t := v.(type) {
	case string:
		if t == "" {
			return "(empty)"
		}
		text = t
	case float64:
		text = strings.TrimSuffix(strings.TrimRight(fmt.Sprintf("%.4f", t), "0"), ".")
	default:
		b, err := json.Marshal(t)
		if err != nil {
			text = fmt.Sprint(t)
		} else {
			text = string(b)
		}
	}
	if len(text) > 120 {
		text = text[:120] + "…"
	}
	return text
}
