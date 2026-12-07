package handlers

import (
	"encoding/json"
	"io"
	"net/http"
)

// decodeBody reads a JSON body into v and returns the names of the fields the client sent, so a
// partial update leaves the other fields alone instead of overwriting them with zero values.
func decodeBody(r *http.Request, v interface{}) (map[string]bool, error) {
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(raw, v); err != nil {
		return nil, err
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return nil, err
	}
	sent := make(map[string]bool, len(fields))
	for name := range fields {
		sent[name] = true
	}
	return sent, nil
}
