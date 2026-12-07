import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap, useScrollLock } from '../ui/useFocusTrap';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const BUTTON_STEP = 1.5;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 320;
const TAP_SLOP = 8; // pixels a finger may move and still count as a tap

const clampScale = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

// A full-screen view of a contestant's photo: the whole picture uncropped, zoomable by pinch, wheel,
// double tap or the buttons, and draggable when zoomed. Closing never touches the scoring form.
export default function PhotoViewer({ src, name, number, onClose }) {
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false);
  const [failed, setFailed] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;

  useFocusTrap(rootRef, true, onClose);
  useScrollLock(true);

  // The picture as drawn at scale 1 (object-fit: contain leaves empty bars on one axis).
  const fittedSize = useCallback(() => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return { w: 0, h: 0 };
    const ratio = img.naturalWidth / img.naturalHeight;
    const boxW = img.offsetWidth;
    const boxH = img.offsetHeight;
    return boxW / boxH > ratio ? { w: boxH * ratio, h: boxH } : { w: boxW, h: boxW / ratio };
  }, []);

  // Keeps the zoom in range and the picture from being dragged out of view.
  const clamp = useCallback(
    (scale, x, y) => {
      const s = clampScale(scale);
      const stage = stageRef.current;
      if (s === 1 || !stage) return { scale: s, x: 0, y: 0 };
      const { w, h } = fittedSize();
      const maxX = Math.max(0, (w * s - stage.clientWidth) / 2);
      const maxY = Math.max(0, (h * s - stage.clientHeight) / 2);
      return { scale: s, x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
    },
    [fittedSize],
  );

  // Zooms by a factor around a point (px, py measured from the stage's centre), so the spot under
  // the finger or cursor stays put.
  const zoomBy = useCallback(
    (factor, px = 0, py = 0) => {
      setView((v) => {
        const next = clampScale(v.scale * factor);
        const k = next / v.scale;
        return clamp(next, px - (px - v.x) * k, py - (py - v.y) * k);
      });
    },
    [clamp],
  );
  const reset = useCallback(() => setView({ scale: 1, x: 0, y: 0 }), []);

  // Whether a point is on the picture itself, not on the dark bars around it. The image element
  // fills the whole stage, so its own box can't tell.
  const onPicture = (clientX, clientY) => {
    const { px, py } = fromCentre(clientX, clientY);
    const { w, h } = fittedSize();
    const v = viewRef.current;
    return Math.abs(px - v.x) <= (w * v.scale) / 2 && Math.abs(py - v.y) <= (h * v.scale) / 2;
  };

  const fromCentre = (clientX, clientY) => {
    const rect = stageRef.current.getBoundingClientRect();
    return { px: clientX - rect.left - rect.width / 2, py: clientY - rect.top - rect.height / 2 };
  };

  // Mouse wheel and trackpad pinch. A native listener, because React's wheel handler is passive and
  // can't stop the page behind from scrolling.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      const { px, py } = fromCentre(event.clientX, event.clientY);
      zoomBy(Math.exp(-event.deltaY * 0.0015), px, py);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  // Pointer gestures: one finger pans a zoomed picture, two fingers pinch, a quick second tap zooms.
  const pointers = useRef(new Map());
  const pinch = useRef(null);
  const tap = useRef({ start: null, last: { t: 0, x: 0, y: 0 }, moved: false });

  const onPointerDown = (event) => {
    try {
      stageRef.current.setPointerCapture(event.pointerId);
    } catch {
      // not an active pointer (a synthetic event): gestures still work without capture
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setGesturing(true);
    if (pointers.current.size === 1) {
      tap.current.start = { x: event.clientX, y: event.clientY };
      tap.current.moved = false;
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
      tap.current.moved = true; // a pinch is never a tap
    }
  };

  const onPointerMove = (event) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.current.size === 1) {
      const start = tap.current.start;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP) tap.current.moved = true;
      if (viewRef.current.scale > 1) {
        const dx = event.clientX - previous.x;
        const dy = event.clientY - previous.y;
        setView((v) => clamp(v.scale, v.x + dx, v.y + dy));
      }
    } else if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      if (pinch.current.dist > 0) {
        const { px, py } = fromCentre(midX, midY);
        const factor = dist / pinch.current.dist;
        const dx = midX - pinch.current.midX;
        const dy = midY - pinch.current.midY;
        setView((v) => {
          const next = clampScale(v.scale * factor);
          const k = next / v.scale;
          return clamp(next, px - (px - v.x) * k + dx, py - (py - v.y) * k + dy);
        });
      }
      pinch.current = { dist, midX, midY };
    }
  };

  const endPointer = (event) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size > 0) return;
    setGesturing(false);
    if (event.type !== 'pointerup' || tap.current.moved) return;

    // A tap. Outside the picture closes; a second tap close by zooms in or back out.
    const now = Date.now();
    const inside = onPicture(event.clientX, event.clientY);
    const last = tap.current.last;
    const quick = now - last.t < DOUBLE_TAP_MS && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 30;
    if (quick) {
      tap.current.last = { t: 0, x: 0, y: 0 };
      if (viewRef.current.scale > 1) reset();
      else {
        const { px, py } = fromCentre(event.clientX, event.clientY);
        zoomBy(DOUBLE_TAP_SCALE, px, py);
      }
      return;
    }
    tap.current.last = { t: now, x: event.clientX, y: event.clientY };
    if (!inside) onClose();
  };

  const onKeyDown = (event) => {
    if (event.key === '+' || event.key === '=') zoomBy(BUTTON_STEP);
    else if (event.key === '-') zoomBy(1 / BUTTON_STEP);
    else if (event.key === '0') reset();
  };

  const stop = (event) => event.stopPropagation();
  const percent = Math.round(view.scale * 100);
  const label = number ? `#${String(number).padStart(2, '0')} ${name}` : name;

  return createPortal(
    <div ref={rootRef} className="pv-overlay" role="dialog" aria-modal="true" aria-label={`Photo of ${name}`} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="pv-bar">
        <span className="pv-caption">{label}</span>
        <button type="button" className="pv-btn pv-close" onClick={onClose} aria-label="Close photo" data-autofocus>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <line x1="5" y1="5" x2="19" y2="19" />
            <line x1="19" y1="5" x2="5" y2="19" />
          </svg>
        </button>
      </div>

      <div
        ref={stageRef}
        className={`pv-stage ${view.scale > 1 ? 'is-zoomed' : ''} ${gesturing ? 'is-gesturing' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
      >
        {failed ? (
          <p className="pv-error">The photo could not be loaded.</p>
        ) : (
          <img
            ref={imgRef}
            className="pv-img"
            src={src}
            alt={`Photo of ${name}`}
            draggable={false}
            onError={() => setFailed(true)}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
          />
        )}
      </div>

      {!failed && (
        <div className="pv-controls" onPointerDown={stop} onPointerUp={stop}>
          <button type="button" className="pv-btn" onClick={() => zoomBy(1 / BUTTON_STEP)} disabled={view.scale <= MIN_SCALE} aria-label="Zoom out">
            −
          </button>
          <span className="pv-zoom" role="status" aria-label="Zoom level">
            {percent}%
          </span>
          <button type="button" className="pv-btn" onClick={() => zoomBy(BUTTON_STEP)} disabled={view.scale >= MAX_SCALE} aria-label="Zoom in">
            +
          </button>
          <button type="button" className="pv-btn pv-reset" onClick={reset} disabled={view.scale === 1 && view.x === 0 && view.y === 0}>
            Fit
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
