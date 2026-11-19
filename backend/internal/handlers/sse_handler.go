package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

const (
	EventScoresUpdated      = "scores_updated"
	EventRoundStatusChanged = "round_status_changed"
	EventProjectorUpdated   = "projector_updated"
	EventBrandingUpdated    = "branding_updated"
	EventDataReplaced       = "data_replaced"
)

// A comment line every so often keeps proxies and browsers from treating a quiet stream as dead.
const sseHeartbeat = 20 * time.Second

type sseClient struct {
	ch chan string
}

// SSEHub manages Server-Sent Events connections.
type SSEHub struct {
	mu      sync.RWMutex
	clients map[*sseClient]struct{}
}

func NewSSEHub() *SSEHub {
	return &SSEHub{clients: make(map[*sseClient]struct{})}
}

func (h *SSEHub) subscribe() *sseClient {
	c := &sseClient{ch: make(chan string, 16)}
	h.mu.Lock()
	h.clients[c] = struct{}{}
	h.mu.Unlock()
	return c
}

func (h *SSEHub) unsubscribe(c *sseClient) {
	h.mu.Lock()
	delete(h.clients, c)
	h.mu.Unlock()
	close(c.ch)
}

// Broadcast sends an event payload to all connected SSE clients.
func (h *SSEHub) Broadcast(event string, payload interface{}) {
	if h == nil {
		return
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return
	}
	msg := fmt.Sprintf("event: %s\ndata: %s\n\n", event, data)

	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.clients {
		select {
		case c.ch <- msg:
		default:
			// drop if buffer full — slow client
		}
	}
}

// ServeSSE is the HTTP handler for the SSE stream endpoint.
func (h *SSEHub) ServeSSE(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming not supported", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	// The server's WriteTimeout would otherwise cut the stream at the first event sent after it
	// expires; a stream has no natural end, so it gets no write deadline.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})

	client := h.subscribe()
	defer h.unsubscribe(client)

	// Tell the browser how soon to reconnect, and that the stream is live.
	if _, err := fmt.Fprint(w, "retry: 3000\n: connected\n\n"); err != nil {
		return
	}
	flusher.Flush()

	heartbeat := time.NewTicker(sseHeartbeat)
	defer heartbeat.Stop()

	for {
		select {
		case msg, ok := <-client.ch:
			if !ok {
				return
			}
			if _, err := fmt.Fprint(w, msg); err != nil {
				return
			}
			flusher.Flush()
		case <-heartbeat.C:
			if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}
