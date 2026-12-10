import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppShell from '../components/AppShell.jsx';
import { fileApi } from '../services/api';
import {
  ACCEPT, ALLOWED_EXTENSIONS, MAX_UPLOAD_MB, STATUS_LABEL, TYPE_LABEL, extensionOf, formatDate, formatSize,
} from '../utils/format';

function checkFile(file) {
  if (!ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) return 'Only PDF, DOCX, PPTX, and TXT files can be uploaded.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `This file is larger than ${MAX_UPLOAD_MB} MB.`;
  return '';
}

export default function Files() {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [files, setFiles] = useState(null); // null while loading
  const [listError, setListError] = useState('');
  const [chosen, setChosen] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fileApi
      .list()
      .then((d) => !cancelled && setFiles(d.files))
      .catch((err) => {
        if (cancelled) return;
        setFiles([]);
        setListError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function choose(file) {
    setUploadError('');
    if (!file) return;
    const problem = checkFile(file);
    if (problem) {
      setChosen(null);
      setUploadError(problem);
      return;
    }
    setChosen(file);
  }

  async function upload(e) {
    e.preventDefault();
    if (!chosen) return;
    setUploadError('');
    setUploading(true);
    try {
      const data = await fileApi.upload(chosen);
      navigate(`/files/${data.file.id}`, { state: { notice: `Your file was read and split into ${data.sections.length} ${data.sections.length === 1 ? 'section' : 'sections'}.` } });
    } catch (err) {
      setUploadError(err.message);
      setUploading(false);
    }
  }

  async function remove(id) {
    setDeletingId(id);
    try {
      await fileApi.remove(id);
      setFiles((list) => list.filter((f) => f.id !== id));
      setConfirmId(null);
    } catch (err) {
      setListError(err.message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <AppShell>
      <h1>My files</h1>
      <p className="muted">Upload a handout, module, or notes. Everything you review comes only from what is in the file.</p>

      <form className="upload wide-form" onSubmit={upload} noValidate>
        <label
          className={`drop${dragging ? ' is-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            choose(e.dataTransfer.files[0]);
          }}
        >
          <input
            ref={inputRef}
            className="sr-only"
            type="file"
            accept={ACCEPT}
            disabled={uploading}
            onChange={(e) => choose(e.target.files[0])}
          />
          <span className="drop-title">{chosen ? chosen.name : 'Choose a file or drop it here'}</span>
          <span className="hint">
            {chosen
              ? `${TYPE_LABEL[extensionOf(chosen.name)]} · ${formatSize(chosen.size)}`
              : `PDF, DOCX, PPTX or TXT, up to ${MAX_UPLOAD_MB} MB`}
          </span>
        </label>

        {uploadError && <p className="alert" role="alert">{uploadError}</p>}
        <div className="row">
          <button className="btn" disabled={!chosen || uploading}>
            {uploading ? 'Uploading and reading your file…' : 'Upload and read file'}
          </button>
          {chosen && !uploading && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                setChosen(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
            >
              Remove
            </button>
          )}
        </div>
        {uploading && <p className="hint" role="status">Large files can take a few seconds.</p>}
      </form>

      <h2 className="list-title">Your files</h2>
      {listError && <p className="alert" role="alert">{listError}</p>}
      {files === null && <p className="muted" role="status">Loading your files…</p>}
      {files && files.length === 0 && !listError && (
        <section className="empty">
          <h2>You have no files yet</h2>
          <p>Upload your first handout above to turn it into a summary, key points, and flashcards.</p>
        </section>
      )}

      {files && files.length > 0 && (
        <ul className="file-list">
          {files.map((f) => (
            <li key={f.id}>
              <div className="file-main">
                <Link className="file-name" to={`/files/${f.id}`}>{f.originalName}</Link>
                <p className="file-meta">
                  <span className="badge">{TYPE_LABEL[f.fileType]}</span>
                  <span className={`status status-${f.status}`}>{STATUS_LABEL[f.status]}</span>
                  <span>{f.sectionCount} {f.sectionCount === 1 ? 'section' : 'sections'}</span>
                  <span>{formatDate(f.uploadedAt)}</span>
                </p>
              </div>

              {confirmId === f.id ? (
                <div className="confirm" role="alertdialog" aria-label={`Delete ${f.originalName}`}>
                  <p>Delete this file and everything made from it?</p>
                  <div className="row">
                    <button className="btn btn-danger btn-small" onClick={() => remove(f.id)} disabled={deletingId === f.id}>
                      {deletingId === f.id ? 'Deleting…' : 'Yes, delete'}
                    </button>
                    <button className="btn btn-quiet btn-small" onClick={() => setConfirmId(null)} disabled={deletingId === f.id}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="file-actions">
                  {f.status === 'generated' ? (
                    <>
                      <Link className="btn btn-small" to={`/files/${f.id}/reviewer`}>Reviewer</Link>
                      <Link className="btn btn-small" to={`/files/${f.id}/flashcards`}>Flashcards</Link>
                      <Link className="btn btn-quiet btn-small" to={`/files/${f.id}`}>Text</Link>
                    </>
                  ) : (
                    <Link className="btn btn-small" to={`/files/${f.id}`}>Check text and generate</Link>
                  )}
                  <button className="btn btn-danger btn-small" onClick={() => setConfirmId(f.id)}>Delete</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
