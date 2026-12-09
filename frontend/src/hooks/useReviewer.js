import { useCallback, useEffect, useState } from 'react';
import { fileApi } from '../services/api';

/**
 * Loads the generated reviewer of a file.
 * status: 'loading' | 'ready' (data) | 'notReady' (file, message) | 'error' (message, notFound)
 */
export default function useReviewer(id) {
  const [state, setState] = useState({ status: 'loading' });
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    (async () => {
      try {
        const data = await fileApi.reviewer(id);
        if (!cancelled) setState({ status: 'ready', data });
      } catch (err) {
        if (cancelled) return;
        if (err.status === 409) {
          // Not generated yet (or the text was corrected after it was generated): find the file's name.
          try {
            const { files } = await fileApi.list();
            const file = files.find((f) => String(f.id) === String(id));
            if (!cancelled) {
              setState(file ? { status: 'notReady', file, message: err.message } : { status: 'error', message: 'File not found', notFound: true });
            }
          } catch (listErr) {
            if (!cancelled) setState({ status: 'error', message: listErr.message });
          }
        } else {
          setState({ status: 'error', message: err.message, notFound: err.status === 404 });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const generate = useCallback(async () => {
    setGenError('');
    setGenerating(true);
    try {
      const data = await fileApi.generate(id);
      setState({ status: 'ready', data });
    } catch (err) {
      setGenError(err.message);
    } finally {
      setGenerating(false);
    }
  }, [id]);

  return { ...state, generate, generating, genError };
}
