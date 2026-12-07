import React, { useRef, useState } from 'react';
import { ImagePlus, Trash2, Upload } from 'lucide-react';
import { Button, cx } from '../ui';

// rasterOnly takes only PNG and JPG (what a PDF can print); surface="paper" previews the image on
// white, as it will look on a printed page.
export function ImageDropzone({ value, onChange, maxBytes, shape = 'square', label = 'Image', hint, onError, onWarning, disabled, rasterOnly = false, surface }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const readFile = (file) => {
    if (!file) return;
    if (rasterOnly) {
      if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
        onError?.(`${label} must be a PNG or JPG file. PDF reports can't print SVG, WebP or other formats.`);
        return;
      }
    } else if (!file.type.startsWith('image/')) {
      onError?.('Choose an image file (PNG, JPG, WebP or SVG).');
      return;
    }
    if (maxBytes && file.size > maxBytes) {
      onError?.(`That image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${Math.round(maxBytes / 1024 / 1024)} MB.`);
      return;
    }
    if (file.type === 'image/svg+xml') {
      onWarning?.('SVG images show in the app but may not appear in PDF reports. Use PNG or JPG if you need them there.');
    }
    const reader = new FileReader();
    reader.onloadend = () => onChange(reader.result);
    reader.readAsDataURL(file);
  };

  return (
    <div
      className={cx('adm-dropzone', `adm-dropzone--${shape}`, surface && `adm-dropzone--${surface}`, dragging && 'is-dragging', disabled && 'is-disabled')}
      onDragOver={(event) => {
        if (disabled) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled) readFile(event.dataTransfer.files?.[0]);
      }}
    >
      <div className="adm-dropzone__preview">
        {value ? <img src={value} alt={`${label} preview`} /> : <ImagePlus size={26} aria-hidden="true" />}
      </div>
      <div className="adm-dropzone__body">
        <p className="adm-dropzone__title">{value ? `${label} selected` : `Drop ${label.toLowerCase()} here`}</p>
        {hint && <p className="adm-dropzone__hint">{hint}</p>}
        <div className="adm-dropzone__actions">
          <Button size="sm" icon={Upload} onClick={() => inputRef.current?.click()} disabled={disabled}>
            {value ? 'Replace' : 'Choose file'}
          </Button>
          {value && (
            <Button
              size="sm"
              variant="danger-ghost"
              icon={Trash2}
              onClick={() => {
                onChange('');
                if (inputRef.current) inputRef.current.value = '';
              }}
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={rasterOnly ? 'image/png,image/jpeg' : 'image/*'}
        className="ui-sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => readFile(event.target.files?.[0])}
      />
    </div>
  );
}
