import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL, publicAPI } from '../../services/api';

// Events after which the public standings may have changed.
const RESULT_EVENTS = ['scores_updated', 'round_status_changed', 'projector_updated', 'data_replaced'];

// Placement label for a slot that hasn't been revealed yet (revealed ones carry the server's label).
export function placeLabel(position) {
  if (position <= 1) return 'Winner';
  const n = position - 1;
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  return `${n}${suffix} runner-up`;
}

// Loads the active branding and the public results, and keeps both current: the server pushes
// changes over the live-update stream, and a slow poll covers any time the stream is down.
export function usePublicResults() {
  const [branding, setBranding] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const timer = useRef(null);

  const loadBranding = useCallback(() => {
    publicAPI
      .getActiveBranding()
      .then((res) => setBranding(res.data || null))
      .catch(() => {
        // Branding is optional; the screens fall back to a neutral look.
      });
  }, []);

  const loadResults = useCallback(() => {
    publicAPI
      .getResults()
      .then((res) => {
        setResults(res.data);
        setError('');
      })
      .catch(() => setError('Results are not available right now.'));
  }, []);

  // Several events can arrive together (a score and a round change); fetch once.
  const scheduleResults = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(loadResults, 250);
  }, [loadResults]);

  useEffect(() => {
    loadBranding();
    loadResults();

    let poll = null;
    const startPolling = () => {
      if (!poll) poll = setInterval(loadResults, 15000);
    };
    const stopPolling = () => {
      clearInterval(poll);
      poll = null;
    };

    let stream = null;
    if (window.EventSource) {
      stream = new EventSource(`${API_BASE_URL}/sse/stream`);
      RESULT_EVENTS.forEach((name) => stream.addEventListener(name, scheduleResults));
      stream.addEventListener('branding_updated', loadBranding);
      stream.onopen = () => {
        stopPolling();
        loadResults(); // catch up on anything missed while disconnected
      };
      // The browser reconnects by itself; poll until it does.
      stream.onerror = startPolling;
    } else {
      startPolling();
    }

    const bc = window.BroadcastChannel ? new BroadcastChannel('branding_updates') : null;
    if (bc) {
      bc.onmessage = (event) => {
        if (event.data === 'refresh') loadBranding();
      };
    }

    return () => {
      clearTimeout(timer.current);
      stopPolling();
      if (stream) stream.close();
      if (bc) bc.close();
    };
  }, [loadBranding, loadResults, scheduleResults]);

  return { branding, results, error };
}
