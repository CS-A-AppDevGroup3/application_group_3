import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppShell from '../components/AppShell.jsx';
import Highlight from '../components/Highlight.jsx';
import ReviewerGate from '../components/ReviewerGate.jsx';
import SourceLabel from '../components/SourceLabel.jsx';
import useReviewer from '../hooks/useReviewer';
import { fileApi } from '../services/api';
import { locationText } from '../utils/format';

function Search({ fileId, fileType }) {
  const [term, setTerm] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const q = term.trim();
    if (!q) return;
    setError('');
    setBusy(true);
    try {
      setResult(await fileApi.search(fileId, q));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="search" aria-label="Search this file">
      <form className="search-form wide-form" onSubmit={submit} role="search">
        <label className="sr-only" htmlFor="term">Search for a term in this file</label>
        <input
          id="term"
          type="search"
          placeholder="Search for a term in this file"
          value={term}
          maxLength={100}
          onChange={(e) => {
            setTerm(e.target.value);
            if (!e.target.value.trim()) setResult(null);
          }}
        />
        <button className="btn" disabled={busy || !term.trim()}>{busy ? 'Searching…' : 'Search'}</button>
      </form>
      {error && <p className="alert" role="alert">{error}</p>}

      {result && !result.found && (
        <div className="not-found" role="status">
          <strong>Not found in the file</strong>
          <p>
            “{result.query}” does not appear anywhere in this file, so there is nothing to show. The reviewer never
            adds information from outside your file. Check the spelling or try a shorter word.
          </p>
        </div>
      )}

      {result && result.found && (
        <div className="results" role="status">
          <p className="muted">
            Found {result.totalMatches} {result.totalMatches === 1 ? 'time' : 'times'} in {result.sectionCount}{' '}
            {result.sectionCount === 1 ? 'section' : 'sections'}.
            {result.sectionCount > result.matches.length && ` Showing the first ${result.matches.length}.`}
          </p>
          <ul className="match-list">
            {result.matches.map((m) => (
              <li key={m.sectionId}>
                <SourceLabel source={m} fileType={fileType} fileId={fileId} />
                {m.snippets.map((s, i) => (
                  <p className="snippet" key={i}><Highlight text={s} term={result.query} /></p>
                ))}
              </li>
            ))}
          </ul>
          {result.flashcards.length > 0 && (
            <>
              <h3>Flashcards about “{result.query}”</h3>
              <ul className="match-list">
                {result.flashcards.map((c) => (
                  <li key={c.id}>
                    <p className="snippet"><strong>{c.front}</strong> → {c.back}</p>
                    <SourceLabel source={c.source} fileType={fileType} fileId={fileId} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function Reviewer() {
  const { id } = useParams();
  const reviewer = useReviewer(id);
  if (reviewer.status !== 'ready') return <ReviewerGate reviewer={reviewer} id={id} />;

  const { file, sections, flashcards } = reviewer.data;
  return (
    <AppShell>
      <Link className="crumb" to="/files">← My files</Link>
      <div className="page-head">
        <div>
          <h1 className="file-title">{file.originalName}</h1>
          <p className="muted">
            {sections.length} {sections.length === 1 ? 'section' : 'sections'} · {flashcards.length}{' '}
            {flashcards.length === 1 ? 'flashcard' : 'flashcards'}. Every item below names the part of your file it came
            from.
          </p>
        </div>
        <div className="row">
          <Link className="btn" to={`/files/${id}/flashcards`}>Study flashcards</Link>
          <Link className="btn btn-quiet" to={`/files/${id}`}>Edit text</Link>
        </div>
      </div>

      <Search fileId={id} fileType={file.fileType} />

      <div className="rv-list">
        {sections.map((s) => {
          const source = { sectionId: s.id, heading: s.heading, pageNumber: s.pageNumber };
          const where = locationText(s.pageNumber, file.fileType);
          return (
            <article className="rv-section" key={s.id}>
              <h2>
                {s.heading || 'Untitled section'}
                {where && <span className="sec-where"> · {where}</span>}
              </h2>

              {!s.summary && s.keyPoints.length === 0 && (
                <p className="muted">This section is too short to summarize.</p>
              )}

              {s.summary && (
                <>
                  <h3>Summary</h3>
                  <p className="summary">{s.summary}</p>
                  <SourceLabel source={source} fileType={file.fileType} fileId={id} />
                </>
              )}

              {s.keyPoints.length > 0 && (
                <>
                  <h3>Key points</h3>
                  <ul className="kp">
                    {s.keyPoints.map((kp, i) => (
                      <li key={i}>
                        <span>{kp}</span>
                        <SourceLabel source={source} fileType={file.fileType} fileId={id} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </article>
          );
        })}
      </div>
    </AppShell>
  );
}
