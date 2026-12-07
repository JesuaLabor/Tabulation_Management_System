package commands

import (
	"fmt"

	"go.mongodb.org/mongo-driver/bson"
)

// Typed errors let HTTP handlers answer with the right status instead of a blanket 500,
// and carry a message that is safe to show to the person who made the request.

// ValidationError means the request itself is wrong (400).
type ValidationError struct{ Msg string }

// ForbiddenError means the caller may not do this (403).
type ForbiddenError struct{ Msg string }

// ConflictError means the current state of the data refuses the request, such as a locked
// round or a record that other records depend on (409).
type ConflictError struct{ Msg string }

func (e *ValidationError) Error() string { return e.Msg }
func (e *ForbiddenError) Error() string  { return e.Msg }
func (e *ConflictError) Error() string   { return e.Msg }

func invalid(format string, args ...interface{}) error {
	return &ValidationError{Msg: fmt.Sprintf(format, args...)}
}

func forbidden(format string, args ...interface{}) error {
	return &ForbiddenError{Msg: fmt.Sprintf(format, args...)}
}

func conflict(format string, args ...interface{}) error {
	return &ConflictError{Msg: fmt.Sprintf(format, args...)}
}

func plural(n int64, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("1 %s", one)
	}
	return fmt.Sprintf("%d %s", n, many)
}

// onlySent keeps the fields of an update that the client actually sent (by JSON name), plus
// updated_at, so an older page that doesn't know a newer field can't wipe it. nil sent = all.
func onlySent(set bson.M, sent map[string]bool) bson.M {
	if sent == nil {
		return set
	}
	for name := range set {
		if name != "updated_at" && !sent[name] {
			delete(set, name)
		}
	}
	return set
}
