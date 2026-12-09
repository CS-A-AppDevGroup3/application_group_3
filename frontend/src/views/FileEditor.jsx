import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import AppShell from '../components/AppShell.jsx';
import SectionEditor from '../components/SectionEditor.jsx';
import { fileApi } from '../services/api';
import { STATUS_LABEL, TYPE_LABEL } from '../utils/format';

const PAGE_SIZE = 50;

export default function FileEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const openSectionId = Number(params.get('section')) || null;

  const [data, setData] = useState(null); // { file, sections }
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [actionError, setActionError] = useState('');
  const [dirty, setDirty] = useState({});
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [generating, setGenerating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setLoadError('');
    fileApi
      .get(id)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        // Make sure a section linked from a source label is on screen.
        const at = d.sections.findIndex((s) => s.id === openSectionId);
        if (at >= PAGE_SIZE) setVisible(at + 1);
      })
      .catch((err) => !cancelled && setLoadError(err.message));
    return () => {
      cancelled = true;
    };
  }, [id, openSectionId]);

  const onDirtyChange = useCallback((sectionId, isDirty) => {
    setDirty((d) => (Boolean(d[sectionId]) === isDirty ? d : { ...d, [sectionId]: isDirty }));
  }, []);

  function onSaved(section, message) {
    setData((d) => ({
      file: { ...d.file, status: d.file.status === 'generated' ? 'extracted' : d.file.status },
      sections: d.sections.map((s) => (s.id === section.id ? section : s)),
    }));
    setNotice(message);
  }

  async function generate() {
    setActionError('');
    setGenerating(true);
    try {
      await fileApi.generate(id);
      navigate(`/files/${id}/reviewer`);
    } catch (err) {
      setActionError(err.message);
      setGenerating(false);
    }
  }

  async function remove() {
    setActionError('');
    setDeleting(true);
    try {
      await fileApi.remove(id);
      navigate('/files', { replace: true });
    } catch (err) {
      setActionError(err.message);
      setDeleting(false);
    }
  }

  if (loadError) {
    return (
      <AppShell>
        <Link className="crumb" to="/files">← My files</Link>
        <h1>File not found</h1>
        <p className="alert" role="alert">{loadError}</p>
      </AppShell>
    );
  }
  if (!data) {
    return (
      <AppShell>
        <p className="center-note" role="status">Loading your file…</p>
      </AppShell>
    );
  }

  const { file, sections } = data;
  const unsaved = Object.values(dirty).filter(Boolean).length;
  const generated = file.status === 'generated';

  return (
    <AppShell>
      <Link className="crumb" to="/files">← My files</Link>
      <div className="page-head">
        <div>
          <h1 className="file-title">{file.originalName}</h1>
          <p className="file-meta">
            <span className="badge">{TYPE_LABEL[file.fileType]}</span>
            <span className={`status status-${file.status}`}>{STATUS_LABEL[file.status]}</span>
            <span>{sections.length} {sections.length === 1 ? 'section' : 'sections'}</span>
          </p>
        </div>
      </div>

      {notice && <p className="notice" role="status">{notice}</p>}
      {actionError && <p className="alert" role="alert">{actionError}</p>}

      <section className="next-step">
        {generated ? (
          <>
            <p><strong>Your reviewer is ready.</strong> If you correct any text below, you will need to generate it again.</p>
            <div className="row">
              <Link className="btn" to={`/files/${id}/reviewer`}>Open reviewer</Link>
              <Link className="btn btn-quiet" to={`/files/${id}/flashcards`}>Study flashcards</Link>
            </div>
          </>
        ) : (
          <>
            <p>
              <strong>Check the text below.</strong> Open a section to fix any mistakes from the extraction. The
              reviewer is made only from this text.
            </p>
            <div className="row">
              <button className="btn" onClick={generate} disabled={generating || unsaved > 0}>
                {generating ? 'Generating…' : 'Generate reviewer'}
              </button>
              {unsaved > 0 && (
                <span className="hint">Save your changes first ({unsaved} {unsaved === 1 ? 'section has' : 'sections have'} unsaved edits).</span>
              )}
            </div>
          </>
        )}
      </section>

      <h2 className="list-title">Extracted text</h2>
      <div className="sec-list">
        {sections.slice(0, visible).map((s) => (
          <SectionEditor
            key={s.id}
            section={s}
            fileType={file.fileType}
            defaultOpen={s.id === openSectionId}
            onSaved={onSaved}
            onDirtyChange={onDirtyChange}
          />
        ))}
      </div>
      {visible < sections.length && (
        <button className="btn btn-quiet more" onClick={() => setVisible(visible + PAGE_SIZE)}>
          Show more sections ({sections.length - visible} left)
        </button>
      )}

      <section className="danger-zone">
        <h2>Delete this file</h2>
        <p className="muted">This removes the file, its text, and the reviewer and flashcards made from it.</p>
        {confirmDelete ? (
          <div className="row" role="alertdialog" aria-label="Confirm delete">
            <button className="btn btn-danger" onClick={remove} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Yes, delete this file'}
            </button>
            <button className="btn btn-quiet" onClick={() => setConfirmDelete(false)} disabled={deleting}>Cancel</button>
          </div>
        ) : (
          <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Delete file</button>
        )}
      </section>
    </AppShell>
  );
}
