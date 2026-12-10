import { useEffect, useRef, useState } from 'react';
import { fileApi } from '../services/api';
import { locationText } from '../utils/format';

const MAX_CHARS = 16000; // same limit as PUT /api/sections/:id

/** One extracted section. Collapsed it shows a preview; open it lets the student correct the text. */
export default function SectionEditor({ section, fileType, defaultOpen, onSaved, onDirtyChange }) {
  const [open, setOpen] = useState(defaultOpen);
  const [heading, setHeading] = useState(section.heading || '');
  const [content, setContent] = useState(section.content);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [justSaved, setJustSaved] = useState(false);
  const ref = useRef(null);

  const dirty = heading !== (section.heading || '') || content !== section.content;

  useEffect(() => onDirtyChange(section.id, dirty), [dirty, section.id, onDirtyChange]);
  useEffect(() => {
    if (defaultOpen) ref.current?.scrollIntoView({ block: 'start' });
  }, [defaultOpen]);

  async function save(e) {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setSaving(true);
    try {
      const data = await fileApi.saveSection(section.id, { heading: heading.trim() || null, content });
      setHeading(data.section.heading || '');
      setContent(data.section.content);
      setJustSaved(true);
      onSaved(data.section, data.message);
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.fieldErrors || {});
    } finally {
      setSaving(false);
    }
  }

  const where = locationText(section.pageNumber, fileType);
  const preview = (section.content || '').replace(/\s+/g, ' ').slice(0, 140);

  return (
    <article className="sec" id={`section-${section.id}`} ref={ref}>
      <button
        type="button"
        className="sec-head"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setJustSaved(false);
        }}
      >
        <span className="sec-num">{section.position}</span>
        <span className="sec-title">
          <strong>{section.heading || 'Untitled section'}</strong>
          {where && <span className="sec-where"> · {where}</span>}
          {dirty && <span className="tag tag-warn">Not saved</span>}
          {!open && <span className="sec-preview">{preview}</span>}
        </span>
        <span className="sec-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>

      {open && (
        <form className="sec-body wide-form" onSubmit={save} noValidate>
          {error && <p className="alert" role="alert">{error}</p>}
          <label>
            Heading
            <input
              value={heading}
              maxLength={255}
              onChange={(e) => setHeading(e.target.value)}
              aria-invalid={Boolean(fieldErrors.heading)}
            />
            {fieldErrors.heading && <span className="field-error">{fieldErrors.heading}</span>}
          </label>
          <label>
            Text from your file
            <textarea
              value={content}
              rows={10}
              maxLength={MAX_CHARS}
              onChange={(e) => setContent(e.target.value)}
              aria-invalid={Boolean(fieldErrors.content)}
            />
            {fieldErrors.content && <span className="field-error">{fieldErrors.content}</span>}
          </label>
          <div className="sec-actions">
            <button className="btn btn-small" disabled={!dirty || saving || !content.trim()}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {dirty && (
              <button
                type="button"
                className="btn btn-quiet btn-small"
                onClick={() => {
                  setHeading(section.heading || '');
                  setContent(section.content);
                }}
              >
                Undo changes
              </button>
            )}
            {justSaved && !dirty && <span className="saved" role="status">Saved</span>}
            <span className="hint count">{content.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}</span>
          </div>
        </form>
      )}
    </article>
  );
}
