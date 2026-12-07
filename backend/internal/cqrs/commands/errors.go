package commands

import (
	"fmt"
	"strings"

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

// DivisionInUseError means a division being removed from the branding is still used by
// contestants or rounds (409). It carries what uses it, so the admin console can offer to open
// the rounds to every division instead of only showing a message.
type DivisionInUseError struct {
	Division    string
	Contestants int64
	Rounds      []string // names of the rounds limited to the division
}

func (e *DivisionInUseError) Error() string {
	if e.Contestants > 0 {
		return fmt.Sprintf("The %s division still has %s. Move or delete them before removing it.",
			e.Division, plural(e.Contestants, "contestant", "contestants"))
	}
	return fmt.Sprintf("The %s division is still used by %s (%s). Open them to every division or delete them before removing it.",
		e.Division, plural(int64(len(e.Rounds)), "round", "rounds"), strings.Join(e.Rounds, ", "))
}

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
